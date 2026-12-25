#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..");

/**
 * Generates workspace MCP & Rule configurations compatible with:
 * - Cursor (`.cursor/mcp.json` + `.cursor/rules/lceda-pro.mdc`)
 * - OpenAI Codex CLI / Claude Code / Cline (`.mcp.json` + `AGENTS.md`)
 */
function buildWorkspaceInstallPlan(options = {}) {
  const workspaceDir = path.resolve(options.workspaceDir || process.cwd());
  const bridgeScript = path.join(REPO_ROOT, "bridge", "mcp-bridge.js").replace(/\\/g, "/");
  const skillFile = path
    .join(REPO_ROOT, "skills", "lceda-pro", "SKILL.md")
    .replace(/\\/g, "/");

  const mcpJson = {
    mcpServers: {
      "lceda-pro": {
        command: "node",
        args: [bridgeScript],
      },
    },
  };

  const skillBody = fs.readFileSync(
    path.join(REPO_ROOT, "skills", "lceda-pro", "SKILL.md"),
    "utf8"
  );
  const agentsRuleBody = fs.readFileSync(
    path.join(REPO_ROOT, "skills", "lceda-pro", "rules", "AGENTS.md"),
    "utf8"
  );

  const cursorRuleMdc = [
    "---",
    "description: JLCEDA Pro (EasyEDA Pro) AI hardware design workflow and safety rules",
    "globs: *.eprj, *.eprj2, *.epro2, *.eprj3, **/*.esch2, **/*.epcb2",
    "alwaysApply: true",
    "---",
    "",
    `> Full Skill Reference: \`${skillFile}\``,
    "",
    agentsRuleBody.trim(),
    "",
    "---",
    "",
    skillBody.replace(/^---[\s\S]*?---\s*/, "").trim(),
    "",
  ].join("\n");

  return {
    workspaceDir,
    files: [
      {
        path: path.join(workspaceDir, ".cursor", "mcp.json"),
        content: JSON.stringify(mcpJson, null, 2) + "\n",
      },
      {
        path: path.join(workspaceDir, ".cursor", "rules", "lceda-pro.mdc"),
        content: cursorRuleMdc,
      },
      {
        path: path.join(workspaceDir, ".mcp.json"),
        content: JSON.stringify(mcpJson, null, 2) + "\n",
      },
      {
        path: path.join(workspaceDir, "AGENTS.md"),
        content: agentsRuleBody.trim() + `\n\n- 完整技能手册路径：\`${skillFile}\`\n`,
      },
    ],
  };
}

function installToWorkspace(options = {}) {
  const plan = buildWorkspaceInstallPlan(options);
  if (options.dryRun) {
    return { installed: false, dryRun: true, plan };
  }

  const written = [];
  for (const f of plan.files) {
    if (!options.overwrite && fs.existsSync(f.path)) {
      continue;
    }
    fs.mkdirSync(path.dirname(f.path), { recursive: true });
    fs.writeFileSync(f.path, f.content, "utf8");
    written.push(f.path);
  }

  return { installed: true, dryRun: false, workspaceDir: plan.workspaceDir, written };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const overwrite = args.includes("--overwrite");
  const wsIdx = args.indexOf("--workspace");
  const workspaceDir = wsIdx >= 0 ? path.resolve(args[wsIdx + 1]) : process.cwd();

  const result = installToWorkspace({ workspaceDir, dryRun, overwrite });
  console.log(JSON.stringify(result, null, 2));
}

module.exports = {
  buildWorkspaceInstallPlan,
  installToWorkspace,
};
