"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

/**
 * Cross-platform JLCEDA Pro (EasyEDA Pro) binary locator.
 * Searches LCEDA_PRO_EXE env var, system PATH, and standard OS installation paths.
 */
function locateLcedaBinary(customPath) {
  if (customPath && fs.existsSync(customPath)) {
    return customPath;
  }
  if (process.env.LCEDA_PRO_EXE && fs.existsSync(process.env.LCEDA_PRO_EXE)) {
    return process.env.LCEDA_PRO_EXE;
  }

  const isWin = process.platform === "win32";
  const binName = isWin ? "lceda-pro.exe" : "lceda-pro";

  // Check system PATH via where / which
  try {
    const probe = spawnSync(isWin ? "where" : "which", [binName], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 3000,
    });
    if (probe.status === 0 && probe.stdout) {
      const firstHit = probe.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find((s) => s && fs.existsSync(s));
      if (firstHit) return firstHit;
    }
  } catch {
    // Fall through to standard directories
  }

  const candidates = [];
  if (isWin) {
    const roots = [
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs"),
      "C:\\Program Files",
      "D:\\Program Files",
      "E:\\Program Files",
    ].filter(Boolean);

    for (const r of roots) {
      candidates.push(path.join(r, "lceda-pro", "lceda-pro.exe"));
      candidates.push(path.join(r, "easyeda-pro", "easyeda-pro.exe"));
    }
  } else if (process.platform === "darwin") {
    candidates.push(
      "/Applications/LCEDA-Pro.app/Contents/MacOS/lceda-pro",
      "/Applications/EasyEDA-Pro.app/Contents/MacOS/easyeda-pro"
    );
  } else {
    candidates.push(
      "/opt/lceda-pro/lceda-pro",
      "/opt/easyeda-pro/easyeda-pro",
      "/usr/local/bin/lceda-pro",
      "/usr/bin/lceda-pro"
    );
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    "Unable to locate JLCEDA Pro executable (lceda-pro). Set LCEDA_PRO_EXE environment variable to the full binary path."
  );
}

function normalizeProjectPath(filePath) {
  if (typeof filePath !== "string" || !filePath.trim()) {
    return filePath;
  }
  return filePath.replace(/\\/g, "/");
}

module.exports = {
  locateLcedaBinary,
  normalizeProjectPath,
};
