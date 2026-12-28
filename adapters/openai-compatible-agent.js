#!/usr/bin/env node
"use strict";

/**
 * Multi-Model OpenAI-Compatible Agent Evaluation Runner for JLCEDA Pro
 *
 * Supports out-of-the-box execution & telemetry capture for:
 * - OpenAI (ChatGPT / GPT-4o / GPT-4.1): `--provider openai` (env: OPENAI_API_KEY, OPENAI_MODEL)
 * - DeepSeek (DeepSeek-V3 / R1): `--provider deepseek` (env: DEEPSEEK_API_KEY, DEEPSEEK_MODEL)
 * - Custom OpenAI-compatible endpoints: `--provider custom` (env: LLM_BASE_URL, LLM_API_KEY, LLM_MODEL)
 *
 * Exposes progressive Skill loading (`lceda_read_reference`) + JLCEDA Pro execution tools backed by
 * `LcedaCliRunner` & `SessionGuard`, and writes reproducible JSON + Markdown verification reports to
 * `eval-reports/<provider>/` for competition multi-vendor compatibility scoring.
 */

const fs = require("node:fs");
const path = require("node:path");
const { LcedaCliRunner } = require("../bridge/cli-runner");

const REPO_ROOT = path.resolve(__dirname, "..");
const SKILL_DIR = path.join(REPO_ROOT, "skills", "lceda-pro");

const PROVIDER_PRESETS = {
  openai: {
    vendorLabel: "OpenAI (ChatGPT)",
    baseUrlEnv: "OPENAI_BASE_URL",
    defaultBaseUrl: "https://api.openai.com/v1",
    apiKeyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    defaultModel: "gpt-4o",
  },
  deepseek: {
    vendorLabel: "DeepSeek",
    baseUrlEnv: "DEEPSEEK_BASE_URL",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    apiKeyEnv: "DEEPSEEK_API_KEY",
    modelEnv: "DEEPSEEK_MODEL",
    defaultModel: "deepseek-chat",
  },
  custom: {
    vendorLabel: "Custom OpenAI-Compatible",
    baseUrlEnv: "LLM_BASE_URL",
    defaultBaseUrl: "https://api.openai.com/v1",
    apiKeyEnv: "LLM_API_KEY",
    modelEnv: "LLM_MODEL",
    defaultModel: "gpt-4o",
  },
};

function resolveProviderConfig(providerName, overrides = {}) {
  const key = String(providerName || "openai").toLowerCase();
  const preset = PROVIDER_PRESETS[key];
  if (!preset) {
    throw new Error(
      `Unsupported provider "${providerName}". Supported: ${Object.keys(PROVIDER_PRESETS).join(", ")}`
    );
  }

  const baseUrl = (
    overrides.baseUrl ||
    process.env[preset.baseUrlEnv] ||
    preset.defaultBaseUrl
  ).replace(/\/+$/, "");
  const apiKey = overrides.apiKey || process.env[preset.apiKeyEnv] || "";
  const model = overrides.model || process.env[preset.modelEnv] || preset.defaultModel;

  return {
    provider: key,
    vendorLabel: preset.vendorLabel,
    baseUrl,
    apiKey,
    model,
  };
}

function loadSystemPrompt() {
  const skillMd = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
  const ruleMd = fs.readFileSync(path.join(SKILL_DIR, "rules", "AGENTS.md"), "utf8");
  return [
    "You are LCEDA-Copilot, an autonomous hardware engineering AI agent controlling local JLCEDA Pro (EasyEDA Pro V4.1.140+).",
    "Follow the rules and progressive skill workflow below strictly. Always query API signatures via `lceda_query_api_doc` before calling `lceda_invoke_js`, and read domain reference manuals via `lceda_read_reference` when working on schematics, 4-layer PCBs, or DRC closure.",
    "",
    ruleMd.trim(),
    "",
    skillMd.trim(),
  ].join("\n");
}

function getOpenAiTools() {
  return [
    {
      type: "function",
      function: {
        name: "lceda_read_reference",
        description:
          "Read a specialized JLCEDA Pro engineering reference manual before executing complex schematic, 4-layer PCB, or DRC closure tasks.",
        parameters: {
          type: "object",
          properties: {
            topic: {
              type: "string",
              enum: [
                "api-discovery",
                "schematic-rules",
                "pcb-4layer-rules",
                "drc-closure-guide",
              ],
              description: "Reference manual name under skills/lceda-pro/references/",
            },
          },
          required: ["topic"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "lceda_doctor",
        description: "Check local JLCEDA Pro desktop bridge connection status.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "lceda_list_sessions",
        description:
          "List currently open JLCEDA Pro editor sessions (`sessionId`, `origin`, `title`, `mode`). Always reuse existing user sessions.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "lceda_query_api_doc",
        description:
          "Query official local JLCEDA Pro `eda.*` API documentation. Note: `search` and `className`/`methodName` are mutually exclusive.",
        parameters: {
          type: "object",
          properties: {
            search: {
              type: "string",
              description: "Keyword search across all classes/methods (mutually exclusive with className).",
            },
            className: {
              type: "string",
              description: "Exact API class name, e.g. 'PCB_Drc' or 'SCH_PrimitiveWire'.",
            },
            methodName: {
              type: "string",
              description: "Optional method name within className, e.g. 'checkDetailed'.",
            },
          },
        },
      },
    },
    {
      type: "function",
      function: {
        name: "lceda_invoke_js",
        description:
          "Execute an async JavaScript body inside a live JLCEDA Pro editor session (`return await eda...`). Always verify both `ok` and business return values.",
        parameters: {
          type: "object",
          properties: {
            session: {
              type: "string",
              description: "Target JLCEDA Pro sessionId from `lceda_list_sessions`.",
            },
            code: {
              type: "string",
              description: "Async function body using `eda.*` APIs, ending with `return ...;`.",
            },
          },
          required: ["session", "code"],
        },
      },
    },
  ];
}

async function defaultChatCompletion(config, messages, tools) {
  if (!config.apiKey) {
    throw new Error(
      `Missing API key for provider "${config.provider}". Set the corresponding environment variable before live execution.`
    );
  }

  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0.1,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`HTTP ${res.status} from ${config.vendorLabel}: ${errText}`);
  }
  return res.json();
}

async function dispatchToolCall(toolName, rawArgs, runner) {
  const args = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : rawArgs || {};

  switch (toolName) {
    case "lceda_read_reference": {
      const safeTopic = path.basename(String(args.topic || "")).replace(/\.md$/i, "");
      const refPath = path.join(SKILL_DIR, "references", `${safeTopic}.md`);
      if (!fs.existsSync(refPath)) {
        return { ok: false, error: `Unknown reference topic: ${safeTopic}` };
      }
      return { ok: true, topic: safeTopic, content: fs.readFileSync(refPath, "utf8") };
    }
    case "lceda_doctor":
      return runner.doctor();
    case "lceda_list_sessions":
      return runner.listSessions();
    case "lceda_query_api_doc":
      return runner.queryApiDoc({
        search: args.search,
        className: args.className,
        methodName: args.methodName,
      });
    case "lceda_invoke_js":
      return runner.invokeCode(args.session, args.code);
    default:
      return { ok: false, error: `Unsupported tool: ${toolName}` };
  }
}

function formatMarkdownReport(telemetry) {
  const lines = [
    `# Multi-Model Evaluation Report — ${telemetry.vendorLabel}`,
    "",
    `- **Provider**: \`${telemetry.provider}\``,
    `- **Model**: \`${telemetry.model}\``,
    `- **Task**: \`${telemetry.taskName}\``,
    `- **Timestamp**: \`${telemetry.startedAt}\``,
    `- **Duration**: \`${telemetry.durationMs} ms\``,
    `- **Turns**: \`${telemetry.turns}\``,
    `- **Total Tool Calls**: \`${telemetry.toolCalls.length}\` (\`doc.api\` lookups: \`${telemetry.apiDocLookups}\`, reference reads: \`${telemetry.referenceReads}\`, success rate: \`${Math.round((telemetry.toolSuccessRate ?? 1) * 100)}%\`)`,
    `- **API-Doc-Before-Invoke Compliant**: \`${telemetry.apiDocFirstCompliant !== false}\``,
    `- **Token Usage**: prompt \`${telemetry.usage.promptTokens}\` / completion \`${telemetry.usage.completionTokens}\` / total \`${telemetry.usage.totalTokens}\``,
    "",
    "## Prompt",
    "",
    "```text",
    telemetry.prompt,
    "```",
    "",
    "## Tool Execution Trace",
    "",
    "| # | Turn | Tool | Summary | Status |",
    "| :-: | :-: | :--- | :--- | :-: |",
  ];

  telemetry.toolCalls.forEach((tc, idx) => {
    const summary = JSON.stringify(tc.arguments).slice(0, 90).replace(/\|/g, "\\|");
    lines.push(`| ${idx + 1} | ${tc.turn} | \`${tc.name}\` | \`${summary}\` | ${tc.ok ? "OK" : "ERR"} |`);
  });

  lines.push("", "## Final Agent Response", "", telemetry.finalResponse || "*(empty)*", "");
  return lines.join("\n");
}

/**
 * Runs a complete multi-turn hardware engineering task on OpenAI (ChatGPT) or DeepSeek
 * and persists structured verification telemetry.
 */
async function runAgentTask(options) {
  const config = resolveProviderConfig(options.provider, options);
  const maxTurns = options.maxTurns || 20;
  const taskName = options.taskName || "ad-hoc-task";
  const prompt = options.prompt;
  if (!prompt) throw new Error("`prompt` is required for runAgentTask");

  const runner = options.runner || new LcedaCliRunner({ binaryPath: options.binaryPath });
  const chatFn = options.chatCompletionFn || defaultChatCompletion;
  const tools = getOpenAiTools();

  const messages = [
    { role: "system", content: loadSystemPrompt() },
    { role: "user", content: prompt },
  ];

  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const toolCalls = [];
  const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  let finalResponse = "";
  let turns = 0;

  while (turns < maxTurns) {
    turns++;
    const completion = await chatFn(config, messages, tools);

    if (completion?.usage) {
      usage.promptTokens += completion.usage.prompt_tokens || 0;
      usage.completionTokens += completion.usage.completion_tokens || 0;
      usage.totalTokens += completion.usage.total_tokens || 0;
    }

    const msg = completion?.choices?.[0]?.message;
    if (!msg) {
      throw new Error("Invalid chat completion response: missing choices[0].message");
    }

    // Preserve reasoning_content (DeepSeek-R1 / deepseek-reasoner compatibility)
    const assistantMsg = {
      role: msg.role || "assistant",
      content: msg.content ?? null,
    };
    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
      assistantMsg.tool_calls = msg.tool_calls;
    }
    if (typeof msg.reasoning_content === "string") {
      assistantMsg.reasoning_content = msg.reasoning_content;
    }
    messages.push(assistantMsg);

    if (!Array.isArray(msg.tool_calls) || msg.tool_calls.length === 0) {
      finalResponse = msg.content || "";
      break;
    }

    for (const call of msg.tool_calls) {
      const fnName = call.function?.name;
      const rawArgs = call.function?.arguments || "{}";
      let parsedArgs = {};
      try {
        parsedArgs = JSON.parse(rawArgs);
      } catch {}

      let result;
      let ok = true;
      try {
        result = await dispatchToolCall(fnName, parsedArgs, runner);
        if (result && result.ok === false) ok = false;
      } catch (err) {
        ok = false;
        result = { ok: false, error: String(err.message || err) };
      }

      toolCalls.push({
        turn: turns,
        name: fnName,
        arguments: parsedArgs,
        ok,
      });

      const serialized = JSON.stringify(result);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: serialized.length > 24000 ? serialized.slice(0, 24000) + "...[truncated]" : serialized,
      });
    }
  }

  const firstApiDocIdx = toolCalls.findIndex((t) => t.name === "lceda_query_api_doc");
  const firstInvokeIdx = toolCalls.findIndex((t) => t.name === "lceda_invoke_js");
  const apiDocFirstCompliant =
    firstInvokeIdx === -1 ? true : firstApiDocIdx !== -1 && firstApiDocIdx < firstInvokeIdx;
  const okCalls = toolCalls.filter((t) => t.ok).length;
  const toolSuccessRate =
    toolCalls.length === 0 ? 1 : Number((okCalls / toolCalls.length).toFixed(4));

  const telemetry = {
    provider: config.provider,
    vendorLabel: config.vendorLabel,
    model: config.model,
    taskName,
    prompt,
    startedAt,
    durationMs: Date.now() - startedMs,
    turns,
    apiDocLookups: toolCalls.filter((t) => t.name === "lceda_query_api_doc").length,
    referenceReads: toolCalls.filter((t) => t.name === "lceda_read_reference").length,
    apiDocFirstCompliant,
    toolSuccessRate,
    usage,
    toolCalls,
    finalResponse,
  };

  let reportPaths = null;
  if (options.saveReport !== false) {
    const reportDir =
      options.reportDir || path.join(REPO_ROOT, "eval-reports", config.provider);
    fs.mkdirSync(reportDir, { recursive: true });
    const stamp = startedAt.replace(/[:.]/g, "-");
    const slug = taskName.replace(/[^a-zA-Z0-9_-]/g, "-");
    const jsonPath = path.join(reportDir, `${stamp}-${slug}.json`);
    const mdPath = path.join(reportDir, `${stamp}-${slug}.md`);

    fs.writeFileSync(jsonPath, JSON.stringify(telemetry, null, 2) + "\n", "utf8");
    fs.writeFileSync(mdPath, formatMarkdownReport(telemetry), "utf8");
    reportPaths = { jsonPath, mdPath };
  }

  return { telemetry, reportPaths };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };

  if (args.includes("--help") || args.length === 0) {
    console.log(
      [
        "Usage: node adapters/openai-compatible-agent.js --provider <openai|deepseek|custom> --prompt \"<task>\" [--task <slug>] [--model <name>]",
        "",
        "Environment variables:",
        "  OPENAI_API_KEY / OPENAI_MODEL (default: gpt-4o)",
        "  DEEPSEEK_API_KEY / DEEPSEEK_MODEL (default: deepseek-chat)",
      ].join("\n")
    );
    process.exit(0);
  }

  const provider = getArg("--provider", "openai");
  const model = getArg("--model", undefined);
  const taskName = getArg("--task", "benchmark-eval");
  const maxTurnsRaw = getArg("--max-turns", "20");
  const maxTurns = Math.max(1, Number.parseInt(maxTurnsRaw, 10) || 20);
  const promptFile = getArg("--prompt-file", undefined);
  const prompt = promptFile ? fs.readFileSync(path.resolve(promptFile), "utf8") : getArg("--prompt", "");

  runAgentTask({ provider, model, taskName, prompt, maxTurns })
    .then(({ telemetry, reportPaths }) => {
      console.log(
        JSON.stringify(
          {
            ok: true,
            provider: telemetry.provider,
            model: telemetry.model,
            turns: telemetry.turns,
            toolCalls: telemetry.toolCalls.length,
            reportPaths,
            finalResponse: telemetry.finalResponse,
          },
          null,
          2
        )
      );
    })
    .catch((err) => {
      console.error(JSON.stringify({ ok: false, error: String(err.message || err) }, null, 2));
      process.exit(1);
    });
}

module.exports = {
  PROVIDER_PRESETS,
  resolveProviderConfig,
  loadSystemPrompt,
  getOpenAiTools,
  runAgentTask,
};
