#!/usr/bin/env node
"use strict";

/**
 * LCEDA-Copilot MCP Stdio Bridge (JLCEDA Pro V4.1.140+)
 *
 * Bridges `lceda-pro --mcp stdio` to standard MCP hosts (Antigravity, OpenAI/Codex, Cursor, Claude Code):
 * 1. Strips leading blank / non-JSON lines emitted by Electron GUI wrappers on Windows.
 * 2. Normalizes dotted tool names ("lceda-pro.call" -> "call") to satisfy strict ^[a-zA-Z0-9_-]+$ schemas
 *    required by OpenAI (ChatGPT), DeepSeek, Anthropic, and Google Gemini tool validators.
 * 3. Integrates SessionGuard to prevent accidental destruction of `origin: "user"` GUI sessions and
 *    automatically normalizes Windows file paths to forward slashes.
 */

const { spawn } = require("node:child_process");
const readline = require("node:readline");
const { locateLcedaBinary } = require("./binary-locator");
const { SessionGuard } = require("./session-guard");

function normalizeToolName(rawName) {
  return String(rawName)
    .replace(/^(lceda[-_\s]?pro|easyeda[-_\s]?pro|jlceda[-_\s]?pro|mcli)\./i, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_");
}

function createBridgeServer(options = {}) {
  const binaryPath = locateLcedaBinary(options.binaryPath);
  const guard = new SessionGuard();

  const exposedToBackend = new Map([
    ["help", "lceda-pro.help"],
    ["discover", "lceda-pro.discover"],
    ["call", "lceda-pro.call"],
  ]);

  /** Track pending `session.list` request IDs so we can populate SessionGuard */
  const pendingSessionListIds = new Set();

  const child = spawn(binaryPath, ["--mcp", "stdio"], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
  });

  function sendToClient(obj) {
    process.stdout.write(JSON.stringify(obj) + "\n");
  }

  const childRl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });

  childRl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith("{")) {
      return;
    }
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }

    // Rewrite tools/list response with clean [a-zA-Z0-9_-]+ names
    if (msg?.result && Array.isArray(msg.result.tools)) {
      for (const tool of msg.result.tools) {
        if (tool && typeof tool.name === "string") {
          const clean = normalizeToolName(tool.name);
          exposedToBackend.set(clean, tool.name);
          tool.name = clean;
          if (typeof tool.description === "string") {
            tool.description = tool.description
              .replace(/\b(mcli|lceda-pro)\.help\b/g, "help")
              .replace(/\b(mcli|lceda-pro)\.discover\b/g, "discover")
              .replace(/\b(mcli|lceda-pro)\.call\b/g, "call");
          }
        }
      }
    }

    // Observe `session.list` responses to cache user vs cli session ownership
    if (msg?.id !== undefined && pendingSessionListIds.has(msg.id)) {
      pendingSessionListIds.delete(msg.id);
      try {
        const textBlock = msg?.result?.content?.find((c) => c && c.type === "text")?.text;
        if (textBlock) {
          const parsed = JSON.parse(textBlock);
          guard.recordSessionList(parsed?.data ?? parsed?.value ?? parsed);
        }
      } catch {
        // Ignore non-JSON text blocks
      }
    }

    sendToClient(msg);
  });

  const stdinRl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  stdinRl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      if (!child.killed && child.stdin.writable) {
        child.stdin.write(trimmed + "\n");
      }
      return;
    }

    if (req?.method === "ping" && req.id !== undefined) {
      sendToClient({ jsonrpc: "2.0", id: req.id, result: {} });
      return;
    }

    if (req?.method === "tools/call" && req.params && typeof req.params.name === "string") {
      const cleanName = normalizeToolName(req.params.name);
      if (cleanName === "call" && req.params.arguments) {
        const check = guard.inspectCallArguments(req.params.arguments);
        if (!check.allowed) {
          sendToClient({
            jsonrpc: "2.0",
            id: req.id,
            result: {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    ok: false,
                    error: { code: "SESSION_GUARD_BLOCKED", message: check.reason },
                  }),
                },
              ],
            },
          });
          return;
        }
        req.params.arguments = check.sanitizedArguments;
        if (req.params.arguments?.path === "session.list" && req.id !== undefined) {
          pendingSessionListIds.add(req.id);
        }
      }

      const mapped = exposedToBackend.get(req.params.name) || exposedToBackend.get(cleanName);
      if (mapped) {
        req.params.name = mapped;
      }
    }

    if (!child.killed && child.stdin.writable) {
      child.stdin.write(JSON.stringify(req) + "\n");
    }
  });

  function cleanup() {
    try {
      if (child.stdin && child.stdin.writable) {
        child.stdin.end();
      }
    } catch {}
    setTimeout(() => {
      try {
        if (!child.killed) child.kill();
      } catch {}
    }, 500).unref();
  }

  stdinRl.on("close", cleanup);
  process.on("SIGINT", () => {
    cleanup();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    cleanup();
    process.exit(0);
  });
  child.on("exit", (code) => {
    process.exit(code ?? 0);
  });

  return { child, guard };
}

if (require.main === module) {
  createBridgeServer();
}

module.exports = {
  normalizeToolName,
  createBridgeServer,
};
