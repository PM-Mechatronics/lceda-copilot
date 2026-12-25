"use strict";

const { normalizeProjectPath } = require("./binary-locator");

/**
 * Safety guard for JLCEDA Pro sessions and file operations.
 *
 * Enforces three engineering safety invariants across all AI models (Gemini, ChatGPT, DeepSeek, Claude):
 * 1. Tracks active user-owned GUI windows (`origin: "user"`) vs CLI-spawned windows (`origin: "cli"`).
 * 2. Blocks `session.close` requests targeting `origin: "user"` windows unless `allowCloseUserSession: true`
 *    is explicitly supplied.
 * 3. Normalizes Windows backslashes in `open` / `invoke` file paths to forward slashes (`E:/...`).
 */
class SessionGuard {
  constructor() {
    /** @type {Map<string, { sessionId: string, origin: string, title?: string }>} */
    this.sessions = new Map();
  }

  /**
   * Updates the internal session registry from a `session.list` response payload.
   */
  recordSessionList(data) {
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.value)
      ? data.value
      : Array.isArray(data?.data)
      ? data.data
      : null;
    if (!list) return;

    for (const item of list) {
      if (item && typeof item.sessionId === "string") {
        this.sessions.set(item.sessionId, {
          sessionId: item.sessionId,
          origin: item.origin || "unknown",
          title: item.title || "",
        });
      }
    }
  }

  /**
   * Validates and sanitizes an incoming `call` tool payload (`{ path, input }`).
   * Returns `{ allowed: true, sanitizedArguments }` or `{ allowed: false, reason }`.
   */
  inspectCallArguments(args) {
    if (!args || typeof args !== "object") {
      return { allowed: true, sanitizedArguments: args };
    }

    const cmdPath = String(args.path || "").trim();
    const cloned = {
      ...args,
      input: args.input && typeof args.input === "object" ? { ...args.input } : args.input,
    };

    // Normalize file paths to forward slashes on `open` and `extension.install`
    if ((cmdPath === "open" || cmdPath === "extension.install") && cloned.input?.path) {
      cloned.input.path = normalizeProjectPath(cloned.input.path);
    }
    if (cmdPath === "invoke" && cloned.input?.codeFile) {
      cloned.input.codeFile = normalizeProjectPath(cloned.input.codeFile);
    }

    // Protect user-opened JLCEDA Pro GUI windows from accidental closure/destruction
    if (cmdPath === "session.close" && cloned.input?.session) {
      const targetId = String(cloned.input.session);
      const known = this.sessions.get(targetId);
      if (known && known.origin === "user" && cloned.input.allowCloseUserSession !== true) {
        return {
          allowed: false,
          reason:
            `Refused to close user-owned JLCEDA Pro window (session="${targetId}", title="${known.title}"). ` +
            `Only CLI-created sessions (origin="cli") may be closed automatically.`,
        };
      }
    }

    return { allowed: true, sanitizedArguments: cloned };
  }
}

module.exports = {
  SessionGuard,
};
