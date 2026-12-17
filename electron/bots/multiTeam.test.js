/**
 * multiTeam.test.js — a bot on several teams (DASH-347: a bot on a team is a
 * member, not a copy). Membership as a list with `workspaceId` its first
 * team, the migration of bots saved with only `workspaceId`, adding and
 * removing membership, the team a run is for (its settings, session,
 * events), and a team's export carrying the bot.
 */
"use strict";

const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const BotStore = require("./BotStore");
const {
  teamIdsOf,
  isOnTeam,
  asTeamMember,
  runTeamOf,
  teamsAfterPatch,
  teamOf,
  unassignTeam,
  onFirstOf,
  namedTeamsOf,
} = require("./teams");
const { withRunTeam } = require("./runTeam");
const { matchSubscribedBots } = require("./eventMatcher");
const { buildBotEventMessage, causeFromEvent } = require("./botEvents");
const {
  buildTeamManifest,
  validateTeamManifest,
  planTeamInstall,
} = require("./teamManifest");
const { userRunOptions } = require("./userRun");
const botTeamMethods = require("../controller/botTeamMethods");

const roots = [];
function freshStore(initial) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "multiteam-test-"));
  roots.push(root);
  let blob = initial
    ? JSON.parse(JSON.stringify(initial))
    : { bots: {}, runs: {} };
  const persistence = {
    read: () => blob,
    write: (o) => {
      blob = JSON.parse(JSON.stringify(o));
    },
  };
  const store = new BotStore({
    persistence,
    paths: { botsRoot: root },
    clock: { now: () => "2026-12-15T00:00:00.000Z" },
  });
  return { store, blob: () => blob };
}
after(() => {
  for (const r of roots) fs.rmSync(r, { recursive: true, force: true });
});

const coder = { name: "Coder", instructions: "Write the code." };

describe("membership is a list (teams.js)", () => {
  it("reads a bot saved with only workspaceId as on that one team", () => {
    assert.deepEqual(teamIdsOf({ workspaceId: 7 }), ["7"]);
    assert.deepEqual(teamIdsOf({ workspaceId: null }), []);
    assert.deepEqual(teamIdsOf({ teams: ["A", "B"], workspaceId: "A" }), [
      "A",
      "B",
    ]);
    // A workspaceId missing from the list counts, first.
    assert.deepEqual(teamIdsOf({ teams: ["B"], workspaceId: "A" }), ["A", "B"]);
  });

  it("isOnTeam is true on every team in the list; null asks unassigned", () => {
    const bot = { teams: ["A", "B"], workspaceId: "A" };
    assert.equal(isOnTeam(bot, "A"), true);
    assert.equal(isOnTeam(bot, "B"), true);
    assert.equal(isOnTeam(bot, "C"), false);
    assert.equal(isOnTeam(bot, null), false);
    assert.equal(isOnTeam({ teams: [] }, null), true);
  });

  it("asTeamMember: that team's workspaceId and session, setup shared", () => {
    const bot = {
      id: "bot_1",
      instructions: "same",
      teams: ["A", "B"],
      workspaceId: "A",
      session: { engine: "e", state: "a-state" },
      teamSessions: { B: { session: { engine: "e", state: "b-state" } } },
    };
    const onB = asTeamMember(bot, "B");
    assert.equal(onB.workspaceId, "B");
    assert.equal(onB.session.state, "b-state");
    assert.equal(onB.instructions, "same");
    assert.equal(asTeamMember(bot, "A"), bot);
    assert.equal(asTeamMember(bot, "C"), bot); // not on it: as stored
  });

  it("runTeamOf: the first candidate it's on, else its first team", () => {
    const bot = { teams: ["A", "B"], workspaceId: "A" };
    assert.equal(runTeamOf(bot, [null, "B"]), "B");
    assert.equal(runTeamOf(bot, ["C"]), "A");
    assert.equal(runTeamOf({ teams: [] }, ["C"]), null);
  });

  it("teamsAfterPatch: a list wins; a team view saved back changes nothing", () => {
    const bot = { teams: ["A", "B"], workspaceId: "A" };
    assert.deepEqual(teamsAfterPatch(bot, { teams: ["A", "B", "C"] }), {
      teams: ["A", "B", "C"],
      workspaceId: "A",
    });
    // The bot as it is on B, saved whole: still on A and B.
    assert.deepEqual(
      teamsAfterPatch(bot, { ...asTeamMember(bot, "B"), name: "x" }),
      { teams: ["A", "B"], workspaceId: "A" },
    );
    assert.deepEqual(teamsAfterPatch(bot, { workspaceId: "B" }), {
      teams: ["A", "B"],
      workspaceId: "A",
    });
    // Moved (the Team field): the new team replaces its first.
    assert.deepEqual(teamsAfterPatch(bot, { workspaceId: "C" }), {
      teams: ["C", "B"],
      workspaceId: "C",
    });
    assert.deepEqual(teamsAfterPatch(bot, { workspaceId: null }), {
      teams: [],
      workspaceId: null,
    });
    assert.equal(teamsAfterPatch(bot, { name: "x" }), null);
  });

  it("teamOf lists a multi-team bot on each team, as it is there", () => {
    const bots = [
      { id: "a", teams: ["A", "B"], workspaceId: "A" },
      { id: "b", teams: ["B"], workspaceId: "B" },
      { id: "c", teams: [], workspaceId: null },
    ];
    assert.deepEqual(
      teamOf(bots, "B").map((b) => [b.id, b.workspaceId]),
      [
        ["a", "B"],
        ["b", "B"],
      ],
    );
    assert.deepEqual(
      teamOf(bots, "A").map((b) => b.id),
      ["a"],
    );
    assert.deepEqual(
      teamOf(bots, null).map((b) => b.id),
      ["c"],
    );
  });

  it("onFirstOf / namedTeamsOf: listed once, with every team named", () => {
    const bot = { id: "a", teams: ["A", "B"], workspaceId: "A" };
    const ws = [
      { id: "B", name: "Probe" },
      { id: "A", name: "Factory" },
    ];
    assert.equal(onFirstOf(bot, ws).workspaceId, "B");
    assert.equal(onFirstOf(bot, [{ id: "C" }]), null);
    assert.deepEqual(namedTeamsOf(bot, ws), [
      { id: "A", name: "Factory" },
      { id: "B", name: "Probe" },
    ]);
  });

  it("a deleted dashboard: its bot stays on its other team, not paused", () => {
    const list = [
      { id: "a", teams: ["A", "B"], workspaceId: "A" },
      { id: "b", teams: ["A"], workspaceId: "A" },
    ];
    const store = {
      list: () => list,
      update: (id, patch) =>
        Object.assign(
          list.find((b) => b.id === id),
          patch,
        ),
    };
    const paused = [];
    const moved = unassignTeam(
      { store, pause: { pauseBot: (id) => paused.push(id) } },
      "A",
    );
    assert.deepEqual(moved, ["a", "b"]);
    assert.deepEqual(list[0].teams, ["B"]);
    assert.equal(list[0].workspaceId, "B");
    assert.deepEqual(list[1].teams, []);
    assert.deepEqual(paused, ["b"]);
  });
});

describe("BotStore: migration, add and remove (DASH-347)", () => {
  it("migrates a bot saved with only workspaceId to teams on load, once", () => {
    const { store, blob } = freshStore({
      bots: {
        bot_old: {
          id: "bot_old",
          name: "Old",
          ref: "local/old",
          workspaceId: 7,
        },
        bot_none: { id: "bot_none", name: "None", ref: "local/none" },
      },
      runs: {},
    });
    const old = store.get("bot_old");
    assert.deepEqual(old.teams, ["7"]);
    assert.equal(old.workspaceId, "7");
    assert.deepEqual(store.get("bot_none").teams, []);
    assert.equal(store.get("bot_none").workspaceId, null);
    // Written back, so it's done once.
    assert.deepEqual(blob().bots.bot_old.teams, ["7"]);
  });

  it("create keeps the list and workspaceId as its first", () => {
    const { store } = freshStore();
    const a = store.create({ ...coder, workspaceId: "A" });
    assert.deepEqual(a.teams, ["A"]);
    const b = store.create({ ...coder, teams: ["B", "C"] });
    assert.deepEqual(b.teams, ["B", "C"]);
    assert.equal(b.workspaceId, "B");
  });

  it("addToTeam adds membership — the same bot, no copy", () => {
    const { store } = freshStore();
    const bot = store.create({ ...coder, workspaceId: "A" });
    store.addToTeam(bot.id, "B");
    assert.equal(store.list().length, 1);
    const after = store.get(bot.id);
    assert.deepEqual(after.teams, ["A", "B"]);
    assert.equal(after.workspaceId, "A");
    // Its own setup is the one record, so an edit shows on both teams.
    store.update(bot.id, { instructions: "New words." });
    for (const ws of ["A", "B"]) {
      assert.equal(
        teamOf(store.list(), ws)[0].instructions,
        "New words.",
        `on ${ws}`,
      );
    }
  });

  it("a lead can't join another team", () => {
    const { store } = freshStore();
    const lead = store.create({
      name: "Lead",
      instructions: "",
      role: "lead",
      workspaceId: "A",
    });
    assert.throws(() => store.addToTeam(lead.id, "B"), /leads one team/);
  });

  it("removeFromTeam takes it off one team; on none it's unassigned, not deleted", () => {
    const { store } = freshStore();
    const bot = store.create({ ...coder, teams: ["A", "B"] });
    store.removeFromTeam(bot.id, "A");
    assert.deepEqual(store.get(bot.id).teams, ["B"]);
    assert.equal(store.get(bot.id).workspaceId, "B");
    store.removeFromTeam(bot.id, "B");
    assert.deepEqual(store.get(bot.id).teams, []);
    assert.equal(store.get(bot.id).workspaceId, null);
    assert.ok(store.get(bot.id), "never deleted");
  });

  it("a team view saved back through update doesn't move the bot", () => {
    const { store } = freshStore();
    const bot = store.create({ ...coder, teams: ["A", "B"] });
    const onB = asTeamMember(store.get(bot.id), "B");
    store.update(bot.id, { ...onB, instructions: "Edited on B." });
    const after = store.get(bot.id);
    assert.deepEqual(after.teams, ["A", "B"]);
    assert.equal(after.workspaceId, "A");
    assert.equal(after.instructions, "Edited on B.");
  });

  it("keeps a session per team; leaving its first team drops that one", () => {
    const { store } = freshStore();
    const bot = store.create({ ...coder, teams: ["A", "B"] });
    store.saveSession(bot.id, "eng", "on-A", "job", "A");
    store.saveSession(bot.id, "eng", "on-B", "job", "B");
    store.saveSession(bot.id, "eng", "chat-B", "chat", "B");
    const saved = store.get(bot.id);
    assert.equal(saved.session.state, "on-A");
    assert.equal(asTeamMember(saved, "B").session.state, "on-B");
    assert.equal(asTeamMember(saved, "B").chatSession.state, "chat-B");
    store.removeFromTeam(bot.id, "A");
    const left = store.get(bot.id);
    assert.equal(left.session.state, "on-B");
    assert.equal(left.chatSession.state, "chat-B");
    assert.deepEqual(left.teamSessions, {});
    // A session isn't something a save can overwrite.
    store.update(bot.id, { teamSessions: { X: {} } });
    assert.deepEqual(store.get(bot.id).teamSessions, {});
  });
});

describe("a run is for one team (DASH-347)", () => {
  it("its team's settings fill in; its own setup is shared", () => {
    const settings = {
      A: {
        declared: [{ name: "repoUrl", type: "url" }],
        values: { repoUrl: "https://a" },
      },
      B: {
        declared: [{ name: "repoUrl", type: "url" }],
        values: { repoUrl: "https://b" },
      },
    };
    const store = { getTeamSettings: (ws) => settings[ws] || {} };
    const bot = {
      id: "bot_1",
      name: "Coder",
      instructions: "Work on {repoUrl}.",
      teams: ["A", "B"],
      workspaceId: "A",
    };
    const onB = withRunTeam(store, bot, { workspaceId: "B" });
    assert.equal(onB.bot.workspaceId, "B");
    assert.equal(onB.bot.instructions, "Work on https://b.");
    const first = withRunTeam(store, bot, {});
    assert.equal(first.bot.instructions, "Work on https://a.");
  });

  it("an event from one of its teams starts it there, as it is on that team", () => {
    const bot = {
      id: "bot_2",
      name: "Reviewer",
      teams: ["A", "B"],
      workspaceId: "A",
      subscriptions: [{ eventType: "bot:local/coder[bot_1].completed" }],
    };
    const event = {
      eventType: "bot:local/coder[bot_1].completed",
      workspaceId: "B",
    };
    const matched = matchSubscribedBots([bot], event);
    assert.equal(matched.length, 1);
    assert.equal(matched[0].workspaceId, "B");
    assert.equal(
      matchSubscribedBots([bot], { ...event, workspaceId: "C" }).length,
      0,
    );
    assert.equal(causeFromEvent(event).workspaceId, "B");
  });

  it("its events carry the team it ran for", () => {
    const bot = {
      id: "bot_1",
      name: "Coder",
      teams: ["A", "B"],
      workspaceId: "A",
    };
    const cause = { chain: [], depth: 0, workspaceId: "B" };
    assert.equal(
      buildBotEventMessage(bot, "completed", {}, cause).workspaceId,
      "B",
    );
    assert.equal(
      buildBotEventMessage(bot, "completed", {}, { chain: [], depth: 0 })
        .workspaceId,
      "A",
    );
  });

  it("the controller runs it for its job's team", () => {
    const { runTeamOfRun, settleRunTeam, runningTeam } = botTeamMethods.helpers;
    const bot = {
      id: "bot_1",
      name: "Coder",
      teams: ["A", "B"],
      workspaceId: "A",
    };
    const ctl = {
      _store: { get: () => bot },
      _jobs: { get: (id) => ({ j1: { workspaceId: "B" } })[id] || null },
    };
    const cause = { chain: [], depth: 0 };
    const run = runTeamOfRun(ctl, "bot_1", { jobId: "j1" }, cause);
    assert.equal(run.team, "B");
    assert.equal(run.bot.workspaceId, "B");
    // No job asked: its first team, until its job is known.
    const later = runTeamOfRun(ctl, "bot_1", {}, cause);
    assert.equal(later.team, "A");
    settleRunTeam(ctl, later, {
      botId: "bot_1",
      jobId: "j1",
      cause,
      willStart: true,
    });
    assert.equal(later.team, "B");
    assert.equal(cause.workspaceId, "B");
    assert.equal(runningTeam(ctl, "bot_1", bot), "B");
  });

  it("a run the user starts from one of its teams is for that team", () => {
    const { runTeamOfRun } = botTeamMethods.helpers;
    const bot = { id: "bot_1", teams: ["A", "B"], workspaceId: "A" };
    const ctl = { _store: { get: () => bot }, _jobs: { get: () => null } };
    const opts = userRunOptions(bot, { prompt: "go", workspaceId: "B" });
    assert.equal(opts.workspaceId, "B");
    const run = runTeamOfRun(ctl, "bot_1", opts, { chain: [], depth: 0 });
    assert.equal(run.team, "B");
    assert.equal(run.bot.workspaceId, "B");
    // A team it isn't on: its first team.
    const off = runTeamOfRun(ctl, "bot_1", { workspaceId: "Z" }, {});
    assert.equal(off.team, "A");
    // No team given: nothing added to the run's options.
    assert.equal(userRunOptions(bot, { prompt: "go" }).workspaceId, undefined);
  });

  it("a save can't put a lead on two teams", () => {
    const { saveMembership } = botTeamMethods.helpers;
    const lead = {
      id: "l",
      name: "Lead",
      role: "lead",
      teams: ["A"],
      workspaceId: "A",
    };
    const r = saveMembership(lead, { teams: ["A", "B"] }, lead, false);
    assert.match(r.errors[0], /leads one team/);
    const member = { ...lead, role: undefined, name: "Coder" };
    assert.deepEqual(
      saveMembership(member, { teams: ["A", "B"] }, member, false).errors,
      [],
    );
  });

  it("addBotToTeam / removeBotFromTeam save the list, never a copy", () => {
    const saves = [];
    const bot = { id: "bot_1", teams: ["A"], workspaceId: "A" };
    const ctl = {
      _store: { get: () => bot },
      save: (def, opts) => {
        saves.push([def, opts]);
        return def;
      },
      ...botTeamMethods,
    };
    ctl.addBotToTeam("bot_1", "B");
    ctl.removeBotFromTeam("bot_1", "A");
    ctl.removeBotFromTeam("bot_1", "C"); // not on it: nothing
    assert.deepEqual(saves, [
      [{ id: "bot_1", teams: ["A", "B"] }, undefined],
      [{ id: "bot_1", teams: [] }, { notAChange: true }],
    ]);
    assert.equal("helpers" in { ...botTeamMethods }, false);
  });
});

describe("a team's export carries a bot that's on several teams", () => {
  it("exports it from its second team and installs it as a new team's member", () => {
    const { store } = freshStore();
    const shared = store.create({ ...coder, role: "coder", teams: ["A", "B"] });
    store.create({ name: "Other", instructions: "x", workspaceId: "A" });
    const team = teamOf(store.list(), "B");
    assert.deepEqual(
      team.map((b) => b.id),
      [shared.id],
    );
    const { manifest } = buildTeamManifest({
      name: "B team",
      bots: team,
      providers: [],
    });
    assert.equal(manifest.members.length, 1);
    assert.equal(manifest.members[0].embedded.name, "Coder");
    // No team ids travel.
    assert.ok(!JSON.stringify(manifest).includes('"teams"'));
    const v = validateTeamManifest(manifest);
    assert.equal(v.valid, true, v.errors.join("; "));
    const plan = planTeamInstall(v.manifest, {
      workspaceId: "C",
      providers: [],
    });
    const made = store.create(plan.members[0].definition);
    assert.deepEqual(made.teams, ["C"]);
  });
});
