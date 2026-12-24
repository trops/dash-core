"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { holdOn, onePerType } = require("./pickedConnections");

const mcp = {
  name: "Public MCP",
  type: "algolia",
  providerClass: "mcp",
};
const api = {
  name: "Read Only",
  type: "algolia",
  providerClass: "mcp",
  isDefaultForType: false,
};
const key = { name: "Key", type: "algolia", providerClass: "credential" };
const names = (list) => list.map((p) => p.name);

describe("onePerType", () => {
  const want = new Set(["algolia"]);
  it("the build's pick, not the first one saved", () => {
    const hold = { picks: { algolia: "Read Only" } };
    assert.deepEqual(names(onePerType([key, mcp, api], want, hold)), [
      "Read Only",
    ]);
  });
  it("with no pick: the default, else the first; never a key", () => {
    assert.deepEqual(names(onePerType([key, mcp, api], want)), ["Public MCP"]);
    assert.deepEqual(
      names(onePerType([mcp, { ...api, isDefaultForType: true }], want)),
      ["Read Only"],
    );
  });
  it("only the types asked for", () => {
    assert.deepEqual(onePerType([mcp], new Set(["slack"])), []);
  });
});

it("letting go clears only its own hold", () => {
  const ctl = {};
  const first = holdOn(ctl, { algolia: "A" });
  const second = holdOn(ctl, { algolia: "B" });
  first();
  assert.deepEqual(ctl._connectionHold.picks, { algolia: "B" });
  second();
  assert.equal(ctl._connectionHold, null);
});
