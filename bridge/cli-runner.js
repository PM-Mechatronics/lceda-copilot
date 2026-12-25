"use strict";

const { spawn } = require("node:child_process");
const { locateLcedaBinary, normalizeProjectPath } = require("./binary-locator");
const { SessionGuard } = require("./session-guard");

/**
 * Programmatic CLI Runner for JLCEDA Pro (`lceda-pro.exe`).
 *
 * Captures stdout via Node pipes (solving the Windows Electron GUI console suppression issue without
 * needing PowerShell `| Out-String`) and enforces SessionGuard rules for multi-model evaluation scripts
 * (OpenAI ChatGPT, DeepSeek, Google Gemini).
 */
class LcedaCliRunner {
  constructor(options = {}) {
    this.binaryPath = locateLcedaBinary(options.binaryPath);
    this.defaultTimeoutMs = options.timeoutMs || 120000;
    this.guard = options.guard || new SessionGuard();
  }

  /**
   * Executes raw CLI arguments against `lceda-pro` and parses JSON output.
   * @param {string[]} args
   * @param {{ timeoutMs?: number }} [opts]
   */
  execJson(args, opts = {}) {
    const timeoutMs = opts.timeoutMs || this.defaultTimeoutMs;

    return new Promise((resolve, reject) => {
      const child = spawn(this.binaryPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });

      let stdout = "";
      let stderr = "";
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill();
        } catch {}
      }, timeoutMs);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });

      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });

      child.on("close", (code) => {
        clearTimeout(timer);
        if (timedOut) {
          return reject(new Error(`lceda-pro CLI timed out after ${timeoutMs}ms: ${args.join(" ")}`));
        }

        const trimmed = stdout.trim();
        const jsonStart = trimmed.indexOf("{");
        const candidate = jsonStart >= 0 ? trimmed.slice(jsonStart) : trimmed;

        try {
          const parsed = JSON.parse(candidate);
          resolve(parsed);
        } catch {
          if (code !== 0) {
            return reject(
              new Error(`lceda-pro exited with code ${code}: ${stderr.trim() || trimmed}`)
            );
          }
          resolve({ ok: true, raw: trimmed, stderr: stderr.trim() });
        }
      });
    });
  }

  async doctor() {
    return this.execJson(["doctor"]);
  }

  async listSessions() {
    const res = await this.execJson(["session", "list"]);
    this.guard.recordSessionList(res?.value ?? res?.data ?? res);
    return res;
  }

  async queryApiDoc({ search, className, methodName } = {}) {
    const args = ["doc", "api"];
    if (search) {
      args.push("--search", String(search));
    } else {
      if (className) args.push("--class-name", String(className));
      if (methodName) args.push("--method-name", String(methodName));
    }
    return this.execJson(args);
  }

  async invokeCode(sessionId, code, argsObj) {
    if (!sessionId) throw new Error("sessionId is required for invokeCode");
    const cliArgs = ["invoke", "--session", String(sessionId), "--code", String(code)];
    if (argsObj !== undefined) {
      cliArgs.push("--args", JSON.stringify(argsObj));
    }
    return this.execJson(cliArgs);
  }

  async invokeFile(sessionId, codeFile, argsObj) {
    if (!sessionId) throw new Error("sessionId is required for invokeFile");
    const cleanFile = normalizeProjectPath(codeFile);
    const cliArgs = ["invoke", "--session", String(sessionId), "--code-file", cleanFile];
    if (argsObj !== undefined) {
      cliArgs.push("--args", JSON.stringify(argsObj));
    }
    return this.execJson(cliArgs);
  }

  async closeSession(sessionId, { destroy = true, allowCloseUserSession = false } = {}) {
    const check = this.guard.inspectCallArguments({
      path: "session.close",
      input: { session: sessionId, destroy, allowCloseUserSession },
    });
    if (!check.allowed) {
      return {
        ok: false,
        error: { code: "SESSION_GUARD_BLOCKED", message: check.reason },
      };
    }
    const args = ["session", "close", "--session", String(sessionId)];
    if (destroy) args.push("--destroy");
    return this.execJson(args);
  }
}

module.exports = {
  LcedaCliRunner,
};
