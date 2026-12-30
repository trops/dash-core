/** aiProviderUse.test.js — what runs on a provider, and what doesn't. */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { aiProviderUse } = require("./aiProviderUse");
const { SYSTEM } = require("../bots/dashTeam");

const planner = {
  id: "p",
  name: "Planner",
  role: "planner",
  system: SYSTEM,
  provider: "aip_1",
};
const bots = [
  { id: "a", name: "On it", provider: "aip_1" },
  { id: "b", name: "Follows the default" },
  { id: "c", name: "Other", provider: "aip_2" },
  { id: "l", name: "Lead", role: "lead", provider: "aip_1" },
  { id: "s", name: "Program", provider: "aip_1", step: { use: "run" } },
  { id: "h", name: "Helper", provider: "aip_1", jobs: [] },
  { id: "j", name: "Helper's job", provider: "aip_1", doesJob: {} },
  planner,
];

describe("aiProviderUse", () => {
  it("lists bots, leads and Create jobs, not program bots", () => {
    assert.deepEqual(aiProviderUse("aip_1", { bots, settings: {} }), [
      { kind: "bot", id: "a", name: "On it" },
      { kind: "lead", id: "l", name: "Lead" },
      { kind: "job", id: "p", name: "Create · Planner" },
    ]);
  });

  it("counts the default and the bots that follow it", () => {
    assert.deepEqual(aiProviderUse("claude-code", { bots, settings: {} }), [
      { kind: "default", id: null, name: "Default" },
      { kind: "bot", id: "b", name: "Follows the default" },
    ]);
    const settings = { ai: { backend: "api" } };
    assert.deepEqual(aiProviderUse("claude-code", { bots, settings }), []);
  });
});
