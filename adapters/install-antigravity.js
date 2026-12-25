#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..");

function copyRecursiveSync(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

/**
 * Builds the Antigravity plugin installation plan & config payloads.
 */
function buildAntigravityInstallPlan(options = {}) {
  const homeDir = options.homeDir || os.homedir();
  const pluginName = options.pluginName || "lceda-copilot";
  const targetDir =
    options.targetDir || path.join(homeDir, ".gemini", "config", "plugins", pluginName);

  const bridgeAbsPath = path.join(targetDir, "bridge", "mcp-bridge.js").replace(/\\/g, "/");

  const pluginJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8")
  );
  pluginJson.name = pluginName;

  const mcpConfig = {
    mcpServers: {
      [pluginName]: {
        command: "node",
        args: [bridgeAbsPath],
      },
    },
  };

  return {
    pluginName,
    targetDir,
    pluginJson,
    mcpConfig,
    copyPairs: [
      { src: path.join(REPO_ROOT, "bridge"), dest: path.join(targetDir, "bridge") },
      { src: path.join(REPO_ROOT, "assets"), dest: path.join(targetDir, "assets") },
      {
        src: path.join(REPO_ROOT, "skills", "lceda-pro"),
        dest: path.join(targetDir, "skills", "lceda-pro"),
      },
      {
        src: path.join(REPO_ROOT, "skills", "lceda-pro", "rules", "AGENTS.md"),
        dest: path.join(targetDir, "rules", "AGENTS.md"),
      },
    ],
  };
}

function installToAntigravity(options = {}) {
  const plan = buildAntigravityInstallPlan(options);
  if (options.dryRun) {
    return { installed: false, dryRun: true, plan };
  }

  fs.mkdirSync(plan.targetDir, { recursive: true });
  fs.writeFileSync(
    path.join(plan.targetDir, "plugin.json"),
    JSON.stringify(plan.pluginJson, null, 2) + "\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(plan.targetDir, "mcp_config.json"),
    JSON.stringify(plan.mcpConfig, null, 2) + "\n",
    "utf8"
  );

  for (const pair of plan.copyPairs) {
    copyRecursiveSync(pair.src, pair.dest);
  }

  return { installed: true, dryRun: false, targetDir: plan.targetDir };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const targetIdx = args.indexOf("--target");
  const targetDir = targetIdx >= 0 ? path.resolve(args[targetIdx + 1]) : undefined;

  const result = installToAntigravity({ dryRun, targetDir });
  console.log(JSON.stringify(result, null, 2));
}

module.exports = {
  buildAntigravityInstallPlan,
  installToAntigravity,
};
