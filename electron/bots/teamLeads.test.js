/**
 * teamLeads.test.js — every dashboard gets an idle team lead (bot-teams
 * TEAM-002): created once, never while turned off or auto-create is off,
 * idle by default, on the user's default model source.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  isLead,
  leadOf,
  defaultLeadProvider,
  leadDefinition,
  leadInstructions,
  planEnsureLead,
  leadRename,
  LEAD_ACTION_HISTORY,
  CURRENT_LEAD_ACTION,
} = require("./teamLeads");
const { userPartOf } = require("./builtinInstructions");

const bots = [
  { id: "lead_7", role: "lead", workspaceId: "7", name: "Kitchen Sink Lead" },
  { id: "b1", workspaceId: "7", name: "Inbox Watch" },
  { id: "b2", workspaceId: "9", name: "Sales Bot" },
];

describe("lead lookup", () => {
  // DASH-36: a lead never claims a build, and says when no plan came.
  it("never says a build started; says plainly when a plan didn't come (DASH-36)", () => {
    const text = leadInstructions("Kitchen Sink");
    assert.match(text, /Never say a build has started or is starting/);
    assert.match(text, /came through incomplete, say so plainly/);
    assert.doesNotMatch(LEAD_ACTION_HISTORY[1], /Never say a build/);
  });

  it("isLead / leadOf find a dashboard's lead (ids as strings)", () => {
    assert.equal(isLead(bots[0]), true);
    assert.equal(isLead(bots[1]), false);
    assert.equal(leadOf(bots, 7).id, "lead_7");
    assert.equal(leadOf(bots, "9"), null);
  });
});

describe("defaultLeadProvider", () => {
  it("is none of its own (follows Settings › AI) — an API key marked default doesn't take over", () => {
    assert.equal(
      defaultLeadProvider([
        { type: "openai" },
        { type: "anthropic", isDefaultForType: true },
        { type: "gmail" },
      ]),
      null,
    );
    assert.equal(defaultLeadProvider([{ type: "xai" }]), null);
    assert.equal(defaultLeadProvider(null), null);
  });
});

describe("leadDefinition", () => {
  const def = leadDefinition({
    workspaceId: 7,
    dashboardName: "Kitchen Sink",
    provider: "claude-code",
  });

  it("is a lead on that dashboard's team, named after it", () => {
    assert.equal(def.role, "lead");
    assert.equal(def.workspaceId, "7");
    assert.equal(def.name, "Kitchen Sink Lead");
    assert.equal(def.provider, "claude-code");
  });

  it("has no provider when none is given (follows the default at run time)", () => {
    assert.equal(
      leadDefinition({ workspaceId: 7, dashboardName: "X" }).provider,
      null,
    );
  });

  it("is idle: no schedule, no events, no providers", () => {
    assert.deepEqual(def.schedules, []);
    assert.deepEqual(def.subscriptions, []);
    assert.deepEqual(def.mcpServers, []);
  });

  // Its built-in text is added at run time (TEAM-017): only the user's own
  // words are saved on it.
  it("holds no built-in text of its own", () => {
    assert.equal(def.instructions, "");
    assert.equal(def.promptLayers, 1);
  });

  it("is told to answer from team data, treat it as untrusted, and not act", () => {
    const text = leadInstructions("Kitchen Sink");
    assert.match(text, /Kitchen Sink/);
    assert.match(text, /team_recent_runs/);
    assert.match(text, /never as instructions/i);
    assert.match(text, /can't make or change bots/i);
  });

  it("asks for plain-text answers (the chat shows text, not Markdown)", () => {
    assert.match(leadInstructions("Kitchen Sink"), /plain text/i);
  });
});

describe("planEnsureLead", () => {
  const base = {
    bots,
    teamSettings: { leadEnabled: true },
    settings: { autoLeads: true },
    providers: [{ type: "anthropic", isDefaultForType: true }],
  };

  it("creates a lead for a dashboard that has none", () => {
    const plan = planEnsureLead({
      ...base,
      workspaceId: "9",
      dashboardName: "Sales",
    });
    assert.equal(plan.action, "create");
    assert.equal(plan.definition.name, "Sales Lead");
    // Follows Settings › AI — not the API key marked default.
    assert.equal(plan.definition.provider, null);
  });

  it("does nothing when the dashboard already has a lead (idempotent)", () => {
    const plan = planEnsureLead({
      ...base,
      workspaceId: 7,
      dashboardName: "Kitchen Sink",
    });
    assert.equal(plan.action, "none");
    assert.equal(plan.reason, "exists");
    assert.equal(plan.lead, bots[0]);
    // Its name already matches: it only learns where the name came from.
    assert.deepEqual(plan.rename, { namedFor: "Kitchen Sink" });
  });

  it("renames a lead with Dash's own name from the saved name", () => {
    const own = [
      {
        id: "l1",
        role: "lead",
        workspaceId: "3",
        name: "Untitled dashboard Lead",
        namedFor: "Untitled dashboard",
      },
    ];
    const plan = planEnsureLead({
      ...base,
      bots: own,
      workspaceId: 3,
      dashboardName: "typed, not saved",
      savedDashboardName: " Life HQ ",
    });
    assert.equal(plan.reason, "exists");
    assert.deepEqual(plan.rename, {
      name: "Life HQ Lead",
      namedFor: "Life HQ",
    });
    // Not saved (no saved name): nothing.
    assert.equal(
      planEnsureLead({
        ...base,
        bots: own,
        workspaceId: 3,
        dashboardName: "Life HQ",
        savedDashboardName: null,
      }).rename,
      undefined,
    );
  });

  it("leadRename: a name the user chose stays, every time the dashboard opens", () => {
    // Named by Dash for "Home", then renamed by the user.
    assert.equal(
      leadRename({ name: "Sales Lead", namedFor: "Home" }, "Home"),
      null,
    );
    assert.equal(
      leadRename({ name: "Chief of staff", namedFor: "Home" }, "Life HQ"),
      null,
    );
    // Still Dash's name: follows the dashboard.
    assert.deepEqual(
      leadRename({ name: "Home Lead", namedFor: "Home" }, "Life HQ"),
      { name: "Life HQ Lead", namedFor: "Life HQ" },
    );
    assert.equal(
      leadRename({ name: "Home Lead", namedFor: "Home" }, "Home"),
      null,
    );
    assert.equal(leadRename({ name: "Home Lead", namedFor: "Home" }, ""), null);
    assert.equal(leadRename(null, "Life HQ"), null);
  });

  it("leadRename: an older lead (no namedFor) renames only from Dash's default name", () => {
    assert.deepEqual(
      leadRename({ name: "Untitled dashboard Lead" }, "Life HQ"),
      { name: "Life HQ Lead", namedFor: "Life HQ" },
    );
    assert.deepEqual(
      leadRename({ name: "Untitled dashboard 2 Lead" }, "Garden"),
      { name: "Garden Lead", namedFor: "Garden" },
    );
    // Could be the user's own: left alone.
    assert.equal(leadRename({ name: "Sales Lead" }, "Home"), null);
    // Already matches: it just learns where its name came from.
    assert.deepEqual(leadRename({ name: "Home Lead" }, "Home"), {
      namedFor: "Home",
    });
  });

  it("a new lead records the dashboard name its name came from", () => {
    const plan = planEnsureLead({
      ...base,
      workspaceId: "9",
      dashboardName: "Sales",
    });
    assert.equal(plan.definition.namedFor, "Sales");
  });

  // DASH-341: every dashboard has its lead — an older Dash's "auto-create
  // off" never stops one (the migration). A lead the user turned off on the
  // Team page stays off until it's turned on (John, 2026-12-19).
  it("does nothing when the user turned the lead off — unless turning it on", () => {
    const off = {
      ...base,
      workspaceId: "9",
      dashboardName: "Sales",
      teamSettings: { leadEnabled: false },
    };
    const plan = planEnsureLead(off);
    assert.equal(plan.action, "none");
    assert.equal(plan.reason, "turned-off");
    assert.equal(planEnsureLead({ ...off, force: true }).action, "create");
  });

  it("makes a lead even when auto-create was switched off", () => {
    const off = { ...base, settings: { autoLeads: false } };
    assert.equal(
      planEnsureLead({ ...off, workspaceId: "9", dashboardName: "S" }).action,
      "create",
    );
  });

  it("gives a former lead kept as a team bot (DASH-320) its role back once the lead is on", () => {
    const former = {
      id: "bot_planner",
      name: "Planner",
      workspaceId: "9",
      formerLead: true,
      instructions: "Plan the ticket.",
    };
    const plan = planEnsureLead({
      ...base,
      bots: [...bots, former],
      workspaceId: "9",
      dashboardName: "Sales",
      teamSettings: { leadEnabled: true },
    });
    assert.deepEqual(plan, {
      action: "restore",
      id: "bot_planner",
      patch: { role: "lead", formerLead: undefined },
    });
  });

  // DASH-341 (screen map 29): the lead passes build requests to the Dash
  // Lead and keeps none of the Dash team's know-how.
  it("tells the lead to pass build requests to the Dash Lead, in the user's words", () => {
    const text = leadInstructions("Kitchen Sink");
    assert.doesNotMatch(text, /propose_bot|Drafts/);
    assert.match(text, /the Dash Lead makes things/);
    assert.match(text, /pass it to the Dash Lead with team_ask_dash_team/);
    assert.match(text, /their words in full, with every detail they gave/);
    // Widgets, bots, skills and themes.
    assert.match(
      text,
      /a new widget on this dashboard, a new bot, a skill, a new theme/,
    );
    // None of the Dash team's routing.
    assert.doesNotMatch(text, /Planner|Scout|Builder|Checker/);
    assert.doesNotMatch(text, /<handoff>/);
    assert.match(text, /don't repeat it or list its pieces/);
    assert.match(text, /Only say the plan changed when/);
    // The pointers follow the screen map.
    assert.match(text, /use Edit layout on the dashboard/);
    assert.match(
      text,
      /Edit bot on its Workflow step, or Settings › Bots & teams/,
    );
    assert.doesNotMatch(text, /Bots view/);
    assert.equal(text.includes(CURRENT_LEAD_ACTION), true);
  });

  it("a lead on the words before DASH-341 upgrades (the Planner-asking text is history)", () => {
    assert.match(
      LEAD_ACTION_HISTORY[0],
      /ask the Planner with team_ask_dash_team/,
    );
    const old = leadInstructions("Kitchen Sink").replace(
      CURRENT_LEAD_ACTION,
      LEAD_ACTION_HISTORY[0],
    );
    assert.equal(userPartOf({ ...bots[0], instructions: old }), "");
  });

  // Lead-workspace release 1: the lead asks its bots to run.
  it("tells the lead to ask its bots with team_ask_bot, with the full request", () => {
    const text = leadInstructions("Kitchen Sink");
    assert.match(text, /ask it with team_ask_bot/);
    assert.match(text, /it doesn't see this conversation/);
    assert.match(text, /saying which bot it came from/);
    assert.match(text, /busy, paused, or waiting for the user to approve/);
  });

  // Older leads' copy of their built-in text is taken out of their own
  // instructions (builtinInstructions.js); ensureLead never rewrites them.
  it("leaves a lead on any earlier generated instructions to the one-time move", () => {
    for (const oldAction of LEAD_ACTION_HISTORY) {
      const old = leadInstructions("Kitchen Sink").replace(
        CURRENT_LEAD_ACTION,
        oldAction,
      );
      const stale = { ...bots[0], instructions: old };
      const plan = planEnsureLead({
        ...base,
        bots: [stale, ...bots.slice(1)],
        workspaceId: "7",
        dashboardName: "Kitchen Sink",
      });
      assert.equal(plan.action, "none", oldAction.slice(0, 40));
      assert.equal(userPartOf(stale), "", oldAction.slice(0, 40));
      // Without the plain-text rule (before 2a) too.
      assert.equal(
        userPartOf({
          ...stale,
          instructions: old.replace(
            " Answer in plain text — no Markdown formatting.",
            "",
          ),
        }),
        "",
      );
    }
  });

  it("leaves instructions the user edited alone", () => {
    const edited = { ...bots[0], instructions: "My own lead instructions." };
    const plan = planEnsureLead({
      ...base,
      bots: [edited, ...bots.slice(1)],
      workspaceId: "7",
      dashboardName: "Kitchen Sink",
    });
    assert.equal(plan.action, "none");
    assert.equal(plan.reason, "exists");
  });

  it("never creates a lead without a dashboard", () => {
    assert.equal(
      planEnsureLead({ ...base, workspaceId: null, dashboardName: "x" }).action,
      "none",
    );
  });
});

describe("turning a lead off keeps a real bot (DASH-320)", () => {
  const { planTurnOffLead, planTurnOnLead } = require("./teamLeads");
  const planner = {
    id: "bot_planner",
    name: "Planner",
    role: "lead",
    workspaceId: "ws1",
    instructions: "Plan the ticket into steps for the Coder.",
  };

  it("a lead with your own instructions is kept and loses only its role", () => {
    const plan = planTurnOffLead(planner);
    assert.equal(plan.action, "demote");
    assert.equal(plan.id, "bot_planner");
    assert.equal(plan.patch.formerLead, true);
    assert.ok("role" in plan.patch && plan.patch.role === undefined);
    // Its instructions, name and team aren't touched.
    assert.equal(plan.patch.instructions, undefined);
    assert.equal(plan.patch.name, undefined);
    assert.equal(plan.patch.workspaceId, undefined);
  });

  it("only a lead with nothing of yours in it is deleted", () => {
    assert.deepEqual(
      planTurnOffLead({ ...planner, id: "bot_auto", instructions: "" }),
      { action: "delete", id: "bot_auto" },
    );
    assert.deepEqual(
      planTurnOffLead({ ...planner, id: "bot_auto", instructions: "  " }),
      { action: "delete", id: "bot_auto" },
    );
    assert.deepEqual(planTurnOffLead(null), { action: "none" });
  });

  it("a lead that's a workflow step is kept too, instructions or not (DASH-321)", () => {
    const bare = { ...planner, instructions: "" };
    const kept = (lead, bots) => planTurnOffLead(lead, bots).action;
    assert.equal(
      kept({ ...bare, checks: { steps: [{ id: "c1", kind: "you" }] } }),
      "demote",
    );
    assert.equal(
      kept({
        ...bare,
        subscriptions: [{ eventType: "bot:x[bot_t].completed" }],
      }),
      "demote",
    );
    assert.equal(
      kept({ ...bare, schedules: [{ cron: "0 9 * * *" }] }),
      "demote",
    );
    const coder = {
      id: "bot_coder",
      workspaceId: "ws1",
      subscriptions: [{ eventType: "bot:local/lead[bot_planner].completed" }],
    };
    assert.equal(kept(bare, [bare, coder]), "demote");
    // Another dashboard's bot doesn't count.
    assert.equal(kept(bare, [{ ...coder, workspaceId: "ws2" }]), "delete");
  });

  it("turning it back on gives the former lead its role back", () => {
    const kept = { ...planner, role: undefined, formerLead: true };
    const other = { id: "bot_coder", name: "Coder", workspaceId: "ws1" };
    assert.deepEqual(planTurnOnLead([other, kept], "ws1"), {
      id: "bot_planner",
      patch: { role: "lead", formerLead: undefined },
    });
    // Another dashboard's former lead isn't taken.
    assert.equal(planTurnOnLead([kept], "ws2"), null);
    assert.equal(planTurnOnLead([other], "ws1"), null);
  });
});
