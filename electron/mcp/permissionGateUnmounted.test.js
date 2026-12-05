/**
 * DASH-260: a widget's call that arrives after the widget unmounted (a
 * save remounting the dashboard, a remix swapping the copy) is refused as
 * "unmounted" — not as an unverifiable widget. A token that was never
 * registered is still refused as unknown.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const Module = require("node:module");
const { tempDir } = require("../testUtils/tempDir");

// The gates read the grants under userData: a stub electron, as in
// permissionGate.test.js.
const tmpRoot = tempDir("perm-gate-unmounted-");
const STUB = "__stub_electron_perm_gate_unmounted__";
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request === "electron") return STUB;
  return originalResolve.call(this, request, parent, ...rest);
};
require.cache[STUB] = {
  id: STUB,
  filename: STUB,
  loaded: true,
  exports: {
    app: {
      getPath: (key) => path.join(tmpRoot, key),
    },
  },
};

const { gateToolCall } = require("./permissionGate");
const { gateFsCall } = require("../security/fsGate");
const { gateNetworkCall } = require("../security/networkGate");
const {
  register,
  unregister,
  _resetForTests,
} = require("../security/mountTokenRegistry");

const call = (token) => ({
  token,
  serverName: "Test Files",
  toolName: "read_text_file",
  args: { path: "/tmp/x" },
});

test("a call from a widget that just unmounted says so", () => {
  _resetForTests();
  const token = register("ai-built.fsprobe2.FsProbe2", "1:uuid");
  unregister(token);
  const r = gateToolCall(call(token));
  assert.strictEqual(r.allow, false);
  assert.strictEqual(r.code, "unmounted");
  assert.match(r.reason, /the widget was unmounted before its call ran/);
  for (const g of [
    gateFsCall({ token, action: "readFile", args: {} }),
    gateNetworkCall({ token, action: "fetch", args: {} }),
  ]) {
    assert.strictEqual(g.allow, false);
    assert.strictEqual(g.code, "unmounted");
  }
});

test("a token never registered is still unknown", () => {
  _resetForTests();
  const r = gateToolCall(call("not-a-real-token"));
  assert.strictEqual(r.allow, false);
  assert.match(r.reason, /unknown mount token/);
});
