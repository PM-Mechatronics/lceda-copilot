"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { buildAntigravityInstallPlan } = require("../adapters/install-antigravity");
const { buildWorkspaceInstallPlan } = require("../adapters/install-cursor-codex");
const {
  resolveProviderConfig,
  getOpenAiTools,
  loadSystemPrompt,
  runAgentTask,
} = require("../adapters/openai-compatible-agent");

const REPO_ROOT = path.resolve(__dirname, "..");

test("Progressive Skill manual and all 4 reference manuals exist with valid content", () => {
  const skillPath = path.join(REPO_ROOT, "skills", "lceda-pro", "SKILL.md");
  assert.ok(fs.existsSync(skillPath), "SKILL.md must exist");
  const skillText = fs.readFileSync(skillPath, "utf8");
  assert.match(skillText, /^---\s*\r?\nname:\s*lceda-pro/);

  const expectedRefs = [
    "api-discovery.md",
    "schematic-rules.md",
    "pcb-4layer-rules.md",
    "drc-closure-guide.md",
  ];
  for (const ref of expectedRefs) {
    const refPath = path.join(REPO_ROOT, "skills", "lceda-pro", "references", ref);
    assert.ok(fs.existsSync(refPath), `Reference ${ref} must exist`);
    assert.ok(fs.readFileSync(refPath, "utf8").length > 400, `${ref} must be non-trivial`);
  }
});

test("Multi-host installers generate valid Antigravity and Cursor/Codex MCP plans", () => {
  const agyPlan = buildAntigravityInstallPlan({
    homeDir: "/mock/home",
    pluginName: "lceda-copilot",
  });
  assert.ok(agyPlan.mcpConfig.mcpServers["lceda-copilot"]);
  assert.match(agyPlan.mcpConfig.mcpServers["lceda-copilot"].args[0], /bridge\/mcp-bridge\.js$/);

  const wsPlan = buildWorkspaceInstallPlan({ workspaceDir: "/mock/hardware-project" });
  assert.equal(wsPlan.files.length, 4);
  const cursorRule = wsPlan.files.find((f) => f.path.endsWith("lceda-pro.mdc"));
  assert.ok(cursorRule);
  assert.match(cursorRule.content, /alwaysApply: true/);
});

test("OpenAI (ChatGPT) and DeepSeek presets and tool schemas satisfy strict validation", () => {
  const openaiCfg = resolveProviderConfig("openai", { apiKey: "sk-test-openai" });
  assert.equal(openaiCfg.baseUrl, "https://api.openai.com/v1");
  assert.equal(openaiCfg.model, "gpt-4o");

  const deepseekCfg = resolveProviderConfig("deepseek", { apiKey: "sk-test-ds" });
  assert.equal(deepseekCfg.baseUrl, "https://api.deepseek.com/v1");
  assert.equal(deepseekCfg.model, "deepseek-chat");

  const sysPrompt = loadSystemPrompt();
  assert.match(sysPrompt, /LCEDA-Copilot/);

  const tools = getOpenAiTools();
  assert.equal(tools.length, 5);
  for (const t of tools) {
    assert.equal(t.type, "function");
    assert.match(t.function.name, /^[a-zA-Z0-9_-]+$/);
  }
});

test("runAgentTask executes multi-turn progressive reference read -> doc.api -> invoke loop and writes report", async () => {
  const tmpReportDir = fs.mkdtempSync(path.join(os.tmpdir(), "lceda-eval-test-"));

  const mockRunner = {
    doctor: async () => ({ ok: true, value: { connected: true, version: "4.1.140" } }),
    listSessions: async () => ({
      ok: true,
      data: [{ sessionId: "sess-01", origin: "user", title: "DemoBoard" }],
    }),
    queryApiDoc: async ({ className, methodName }) => ({
      ok: true,
      data: { className, methodName, isAsync: true },
    }),
    invokeCode: async (session, code) => ({
      ok: true,
      data: { session, executed: code.includes("checkDetailed"), violations: 0 },
    }),
  };

  let callStep = 0;
  const mockChatFn = async () => {
    callStep++;
    if (callStep === 1) {
      return {
        usage: { prompt_tokens: 500, completion_tokens: 60, total_tokens: 560 },
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "tc_1",
                  type: "function",
                  function: {
                    name: "lceda_read_reference",
                    arguments: JSON.stringify({ topic: "api-discovery" }),
                  },
                },
                {
                  id: "tc_2",
                  type: "function",
                  function: {
                    name: "lceda_list_sessions",
                    arguments: "{}",
                  },
                },
              ],
            },
          },
        ],
      };
    }
    if (callStep === 2) {
      return {
        usage: { prompt_tokens: 900, completion_tokens: 70, total_tokens: 970 },
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "tc_3",
                  type: "function",
                  function: {
                    name: "lceda_query_api_doc",
                    arguments: JSON.stringify({
                      className: "PCB_Drc",
                      methodName: "checkDetailed",
                    }),
                  },
                },
                {
                  id: "tc_4",
                  type: "function",
                  function: {
                    name: "lceda_invoke_js",
                    arguments: JSON.stringify({
                      session: "sess-01",
                      code: "return await eda.pcb_Drc.checkDetailed({ includeGroups: false });",
                    }),
                  },
                },
              ],
            },
          },
        ],
      };
    }
    return {
      usage: { prompt_tokens: 1100, completion_tokens: 40, total_tokens: 1140 },
      choices: [
        {
          message: {
            role: "assistant",
            content: "DRC check completed cleanly with 0 violations.",
          },
        },
      ],
    };
  };

  try {
    const { telemetry, reportPaths } = await runAgentTask({
      provider: "deepseek",
      apiKey: "mock-key",
      taskName: "drc-verify-smoke",
      prompt: "Check live PCB DRC violations on the currently open board.",
      runner: mockRunner,
      chatCompletionFn: mockChatFn,
      reportDir: tmpReportDir,
    });

    assert.equal(telemetry.turns, 3);
    assert.equal(telemetry.referenceReads, 1);
    assert.equal(telemetry.apiDocLookups, 1);
    assert.equal(telemetry.toolCalls.length, 4);
    assert.equal(telemetry.usage.totalTokens, 2670);
    assert.ok(fs.existsSync(reportPaths.jsonPath));
    assert.ok(fs.existsSync(reportPaths.mdPath));
  } finally {
    fs.rmSync(tmpReportDir, { recursive: true, force: true });
  }
});
