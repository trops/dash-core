/** The recents the home screen's order comes from (first-screen PRD AC9). */
const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

const saved = {};
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name === "electron-store")
    return class {
      get(k, d) {
        return k in saved ? saved[k] : d;
      }
      set(k, v) {
        saved[k] = v;
      }
    };
  if (name === "../profile/activeProfile")
    return { getActiveProfileId: () => "default" };
  return load.call(this, name, ...rest);
};
const { registerRecentHandlers } = require("./sessionController");

test("an opened dashboard comes back first, once; a message without one adds nothing", () => {
  const on = {};
  registerRecentHandlers((channel, fn) => (on[channel] = fn));
  const add = on["session:add-recent"];
  add(null, { workspaceId: 1, name: "A" });
  saved.recents[0].openedAt = "2027-01-01T00:00:00.000Z";
  add(null, { workspaceId: 2, name: "B" });
  add(null, {});
  add(null);
  const ids = () => on["session:get-recents"]().map((r) => r.workspaceId);
  assert.deepEqual(ids(), [2, 1]);
  saved.recents.forEach((r) => (r.openedAt = "2027-01-01T00:00:00.000Z"));
  add(null, { workspaceId: 1, name: "A" });
  assert.deepEqual(ids(), [1, 2]);
});
