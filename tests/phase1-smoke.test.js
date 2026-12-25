"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeProjectPath } = require("../bridge/binary-locator");
const { SessionGuard } = require("../bridge/session-guard");
const { normalizeToolName } = require("../bridge/mcp-bridge");

test("normalizeToolName strips vendor prefixes and enforces strict MCP identifier regex", () => {
  assert.equal(normalizeToolName("lceda-pro.call"), "call");
  assert.equal(normalizeToolName("lceda-pro.help"), "help");
  assert.equal(normalizeToolName("lceda-pro.discover"), "discover");
  assert.equal(normalizeToolName("mcli.call"), "call");
  assert.match(normalizeToolName("easyeda-pro.doc.api"), /^[a-zA-Z0-9_-]+$/);
});

test("normalizeProjectPath converts Windows backslashes to forward slashes", () => {
  assert.equal(
    normalizeProjectPath("E:\\0(E)LCEDA-Pro\\projects\\demo.eprj2"),
    "E:/0(E)LCEDA-Pro/projects/demo.eprj2"
  );
});

test("SessionGuard blocks accidental closure of user-owned GUI windows but allows CLI sessions", () => {
  const guard = new SessionGuard();
  guard.recordSessionList([
    { sessionId: "user-win-01", origin: "user", title: "Main Project - V4.1.140" },
    { sessionId: "cli-win-02", origin: "cli", title: "Headless Worker" },
  ]);

  const blocked = guard.inspectCallArguments({
    path: "session.close",
    input: { session: "user-win-01", destroy: true },
  });
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason, /Refused to close user-owned JLCEDA Pro window/);

  const allowedCli = guard.inspectCallArguments({
    path: "session.close",
    input: { session: "cli-win-02", destroy: true },
  });
  assert.equal(allowedCli.allowed, true);

  const sanitizedOpen = guard.inspectCallArguments({
    path: "open",
    input: { path: "E:\\boards\\robot.eprj2", headless: false },
  });
  assert.equal(sanitizedOpen.allowed, true);
  assert.equal(sanitizedOpen.sanitizedArguments.input.path, "E:/boards/robot.eprj2");
});
