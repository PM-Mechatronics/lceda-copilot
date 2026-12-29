"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { runAgentTask } = require("../adapters/openai-compatible-agent");
const {
  scanEvalReports,
  generateSummaryMatrix,
} = require("../adapters/eval-matrix-generator");
const { verifyExportedDfmFiles } = require("../engine/export/dfm-exporter");

const REPO_ROOT = path.resolve(__dirname, "..");

test("openai-compatible-agent preserves DeepSeek-R1 reasoning_content and audits apiDocFirstCompliant", async () => {
  const seenAssistantMsgs = [];
  let callIndex = 0;

  const mockChat = async (_cfg, messages) => {
    callIndex++;
    // On turn 2+, verify reasoning_content from turn 1 was preserved verbatim in history
    if (callIndex === 2) {
      const prevAssistant = messages.find((m) => m.role === "assistant");
      seenAssistantMsgs.push(prevAssistant);
    }

    if (callIndex === 1) {
      return {
        usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 },
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              reasoning_content: "Must query PCB_Drc.checkDetailed signature before invoking JS.",
              tool_calls: [
                {
                  id: "tc_1",
                  type: "function",
                  function: {
                    name: "lceda_query_api_doc",
                    arguments: JSON.stringify({ className: "PCB_Drc", methodName: "checkDetailed" }),
                  },
                },
              ],
            },
          },
        ],
      };
    }

    if (callIndex === 2) {
      return {
        usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240 },
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "tc_2",
                  type: "function",
                  function: {
                    name: "lceda_invoke_js",
                    arguments: JSON.stringify({ session: "sess-1", code: "return { violations: [] };" }),
                  },
                },
              ],
            },
          },
        ],
      };
    }

    return {
      usage: { prompt_tokens: 260, completion_tokens: 30, total_tokens: 290 },
      choices: [
        {
          message: {
            role: "assistant",
            content: "DRC audit complete: 0 violations.",
          },
        },
      ],
    };
  };

  const mockRunner = {
    queryApiDoc: async () => ({ ok: true, value: { signature: "checkDetailed(opts)" } }),
    invokeCode: async () => ({ ok: true, value: { violations: [] } }),
  };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lceda-phase6-r1-"));
  const { telemetry } = await runAgentTask({
    provider: "deepseek",
    model: "deepseek-reasoner",
    taskName: "r1-compliance-test",
    prompt: "Audit PCB DRC",
    maxTurns: 5,
    runner: mockRunner,
    chatCompletionFn: mockChat,
    reportDir: tmpDir,
  });

  assert.equal(seenAssistantMsgs.length, 1);
  assert.equal(
    seenAssistantMsgs[0].reasoning_content,
    "Must query PCB_Drc.checkDetailed signature before invoking JS."
  );
  assert.equal(telemetry.apiDocFirstCompliant, true);
  assert.equal(telemetry.toolSuccessRate, 1);
  assert.equal(telemetry.usage.totalTokens, 695);
});

test("eval-matrix-generator aggregates real and synthetic multi-vendor reports without fabricating missing vendors", () => {
  // 1) Verify real repo eval-reports has ALL 3 global vendors (Google Gemini, OpenAI Codex, DeepSeek) verified live
  const realRecords = scanEvalReports(path.join(REPO_ROOT, "eval-reports"));
  assert.ok(realRecords.length >= 3);
  assert.ok(realRecords.some((r) => r.provider === "google-gemini"));

  const dsRec = realRecords.find((r) => r.provider === "deepseek");
  assert.ok(dsRec, "DeepSeek verified live report must be discovered");
  assert.equal(dsRec.model, "DeepSeek-V4.1-Flash 1214");
  assert.equal(dsRec.dualZeroDrc, true);

  const openaiRec = realRecords.find((r) => r.provider === "openai");
  assert.ok(openaiRec, "OpenAI Codex verified live report must be discovered");
  assert.equal(openaiRec.model, "GPT-6.3 Astra (High)");
  assert.equal(openaiRec.dualZeroDrc, true);

  // Verify DeepSeek & OpenAI Stage-2 exported DFM artifacts on disk
  const dsDfmDir = path.join(REPO_ROOT, "eval-reports", "deepseek", "l1-dfm-check");
  const dsDfm = verifyExportedDfmFiles({
    gerberZip: path.join(dsDfmDir, "L1_USB_UART_DBG_Gerber.zip"),
    bomCsv: path.join(dsDfmDir, "L1_USB_UART_DBG_BOM.csv"),
    cplCsv: path.join(dsDfmDir, "L1_USB_UART_DBG_CPL.csv"),
  });
  assert.equal(dsDfm.allPassed, true);

  const oaiDfmDir = path.join(REPO_ROOT, "eval-reports", "openai", "l1-dfm-check");
  const oaiDfm = verifyExportedDfmFiles({
    gerberZip: path.join(oaiDfmDir, "L1_USB_UART_DBG_PCB1_Gerber.zip"),
    bomCsv: path.join(oaiDfmDir, "L1_USB_UART_DBG_PCB1_BOM.csv"),
    cplCsv: path.join(oaiDfmDir, "L1_USB_UART_DBG_PCB1_PickAndPlace_mm.csv"),
  });
  assert.equal(oaiDfm.allPassed, true);

  // 2) Synthetic 3-vendor aggregation in temp directory
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "lceda-phase6-matrix-"));
  fs.mkdirSync(path.join(tmpRoot, "deepseek"), { recursive: true });
  fs.mkdirSync(path.join(tmpRoot, "openai"), { recursive: true });

  fs.writeFileSync(
    path.join(tmpRoot, "deepseek", "2026-12-28-audit.json"),
    JSON.stringify({
      provider: "deepseek",
      vendorLabel: "DeepSeek",
      model: "deepseek-chat",
      taskName: "l1-dual-drc-audit",
      durationMs: 4200,
      turns: 4,
      apiDocLookups: 2,
      referenceReads: 2,
      apiDocFirstCompliant: true,
      toolSuccessRate: 1,
      usage: { totalTokens: 3200 },
      toolCalls: [{ name: "lceda_query_api_doc", ok: true }],
    })
  );

  const outMd = path.join(tmpRoot, "summary-matrix.md");
  const result = generateSummaryMatrix({ evalReportsDir: tmpRoot, outputPath: outMd });

  assert.equal(result.recordCount, 1);
  assert.deepEqual(result.providersVerified, ["deepseek"]);
  assert.match(result.markdown, /deepseek-chat/);
  assert.match(result.markdown, /待配置 API Key 实测/);
});

test("Phase 6 delivery package (eval prompts, bilingual README, logo SVG, storyboard, summary matrix) is complete and IP-clean", () => {
  const requiredFiles = [
    "benchmarks/eval-prompts/01-dual-drc-audit.txt",
    "benchmarks/eval-prompts/02-edge-and-dfm-export.txt",
    "benchmarks/eval-prompts/03-l1-end-to-end-build.txt",
    "eval-reports/summary-matrix.md",
    "README_EN.md",
    "docs/demo-video-storyboard.md",
    "assets/logo.svg",
  ];

  const forbiddenMarkers = ["创源启明", "CHUANG YUAN QI MING", "CY601"];

  for (const rel of requiredFiles) {
    const abs = path.join(REPO_ROOT, rel);
    assert.equal(fs.existsSync(abs), true, `${rel} must exist`);
    const content = fs.readFileSync(abs, "utf8");
    assert.ok(content.trim().length > 100, `${rel} must be non-empty`);
    for (const m of forbiddenMarkers) {
      assert.equal(
        content.toUpperCase().includes(m.toUpperCase()),
        false,
        `${rel} must not contain third-party marker ${m}`
      );
    }
  }

  // Verify all 9 cross-vendor live demo screenshots exist and are valid JPEGs (FF D8)
  const expectedScreenshots = [
    "google-gemini-l1-sch-0drc.jpg",
    "google-gemini-l1-pcb-0drc.jpg",
    "google-gemini-l1-3d.jpg",
    "openai-codex-l1-sch-0drc.jpg",
    "openai-codex-l1-pcb-0drc.jpg",
    "openai-codex-l1-3d.jpg",
    "deepseek-l1-sch-0drc.jpg",
    "deepseek-l1-pcb-0drc.jpg",
    "deepseek-l1-3d.jpg",
  ];

  for (const name of expectedScreenshots) {
    const abs = path.join(REPO_ROOT, "assets", "demo-screenshots", name);
    assert.equal(fs.existsSync(abs), true, `Screenshot must exist: ${name}`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.length > 50000, `Screenshot must be non-trivial size: ${name}`);
    assert.equal(buf[0], 0xff, `Screenshot must have JPEG SOI byte 0: ${name}`);
    assert.equal(buf[1], 0xd8, `Screenshot must have JPEG SOI byte 1: ${name}`);
  }
});
