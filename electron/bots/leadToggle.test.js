/**
 * DASH-320 — "Turn off lead" on the Workflow screen deleted Code Factory's
 * Planner. Off now keeps a lead with your own instructions; on gives it
 * its role back.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { setLeadEnabledIn } = require("./leadToggle");

function fakeCtrl(bots) {
  const data = new Map(bots.map((b) => [b.id, { ...b }]));
  const calls = { deleted: [], unregistered: [], ensured: 0 };
  const ctrl = {
    _store: {
      list: () => [...data.values()],
      update: (id, patch) => {
        const merged = JSON.parse(
          JSON.stringify({ ...data.get(id), ...patch }),
        );
        data.set(id, merged);
        return merged;
      },
      delete: (id) => {
        calls.deleted.push(id);
        data.delete(id);
      },
      setTeamSettings: () => {},
    },
    _scheduler: { unregister: (id) => calls.unregistered.push(id) },
    ensureLead: () => {
      calls.ensured += 1;
      return { lead: null, created: true };
    },
  };
  return { ctrl, data, calls };
}

const planner = {
  id: "bot_planner",
  name: "Planner",
  role: "lead",
  workspaceId: "ws1",
  instructions: "Plan the ticket into steps for the Coder.",
};

describe("setLeadEnabledIn (DASH-320)", () => {
  it("off keeps Planner as a team bot, with its instructions", () => {
    const { ctrl, data, calls } = fakeCtrl([planner]);
    setLeadEnabledIn(ctrl, { workspaceId: "ws1", enabled: false });
    assert.deepEqual(calls.deleted, []);
    const kept = data.get("bot_planner");
    assert.equal(kept.role, undefined);
    assert.equal(kept.formerLead, true);
    assert.equal(kept.instructions, planner.instructions);
    assert.equal(kept.workspaceId, "ws1");
  });

  it("on gives Planner its role back instead of making a new lead", () => {
    const { ctrl, data, calls } = fakeCtrl([planner]);
    setLeadEnabledIn(ctrl, { workspaceId: "ws1", enabled: false });
    const r = setLeadEnabledIn(ctrl, { workspaceId: "ws1", enabled: true });
    assert.equal(r.lead.id, "bot_planner");
    assert.equal(data.get("bot_planner").role, "lead");
    assert.equal(data.get("bot_planner").formerLead, undefined);
    assert.equal(calls.ensured, 0);
  });

  it("a lead Dash made with nothing of yours in it is still deleted", () => {
    const auto = { ...planner, id: "bot_auto", instructions: "" };
    const { ctrl, data, calls } = fakeCtrl([auto]);
    const revoked = [];
    setLeadEnabledIn(
      ctrl,
      { workspaceId: "ws1", enabled: false },
      { revokeGrant: (id) => revoked.push(id) },
    );
    assert.deepEqual(revoked, ["bot_auto"]);
    assert.deepEqual(calls.deleted, ["bot_auto"]);
    assert.deepEqual(calls.unregistered, ["bot_auto"]);
    assert.equal(data.size, 0);
  });
});
