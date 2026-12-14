/**
 * handoffLine.test.js — bots on a hand-off team are told the format up
 * front; leads and other teams aren't.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { handoffLine } = require("./handoffLine");
const { HANDOFF_BLOCK, STATUSES } = require("./botHandoff");

const store = (teams) => ({ getTeamSettings: (ws) => teams[ws] || null });

describe("handoffLine", () => {
  it("a bot on a hand-off team gets the format and every status", () => {
    const line = handoffLine(store({ w: { usesHandoffs: true } }), {
      workspaceId: "w",
    });
    assert.equal(line, HANDOFF_BLOCK);
    for (const s of STATUSES) assert.match(line, new RegExp(`"${s}"`));
  });

  it("not for a lead, a team without hand-offs, or a bot on no team", () => {
    const s = store({ w: { usesHandoffs: true }, v: {} });
    assert.equal(handoffLine(s, { workspaceId: "w", role: "lead" }), null);
    assert.equal(handoffLine(s, { workspaceId: "v" }), null);
    assert.equal(handoffLine(s, {}), null);
  });
});
