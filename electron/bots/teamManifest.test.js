/**
 * teamManifest.test.js — a dashboard's team as a portable `.team.json`
 * (bot-teams TEAM-006/007, slice 1): members by role, providers by type,
 * wiring between roles; never ids, provider names, grants or secrets.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildTeamManifest,
  validateTeamManifest,
  planTeamInstall,
  wireTeam,
} = require("./teamManifest");

const providers = [
  { name: "Google Calendar", type: "google-calendar" },
  { name: "Gmail 3", type: "gmail" },
  { name: "Filesystem_pipeline", type: "filesystem" },
  { name: "Claude", type: "anthropic", isDefaultForType: true },
];

const lead = {
  id: "bot_lead",
  name: "Daily Brief Lead",
  role: "lead",
  workspaceId: "ws1",
  instructions: "lead",
};
const agenda = {
  id: "bot_a",
  ref: "local/agenda",
  name: "Agenda",
  workspaceId: "ws1",
  instructions: "Read today's calendar.",
  provider: "claude-code",
  model: null,
  engine: null,
  approvalPolicy: "ask",
  mcpServers: ["Google Calendar"],
  toolSelections: { "Google Calendar": ["list-events", "get-current-time"] },
  allowedTools: ["list-events"],
  schedules: [{ cron: "0 7 * * *", prompt: "Morning agenda" }],
  subscriptions: [],
  session: { secret: "s" },
};
const inbox = {
  id: "bot_i",
  ref: "local/inbox",
  name: "Inbox",
  workspaceId: "ws1",
  instructions: "Scan unread mail.",
  provider: "claude-code",
  approvalPolicy: "allow",
  mcpServers: ["Gmail 3"],
  toolSelections: {},
  schedules: [],
  subscriptions: [
    {
      eventType: "bot:local/agenda[bot_a].completed",
      source: {
        kind: "bot",
        ref: "local/agenda",
        instanceId: "bot_a",
        event: "completed",
      },
      label: "Agenda › Completed",
    },
    {
      eventType: "widget:@trops/gmail/Inbox[12].newMail",
      source: {
        kind: "widget",
        ref: "@trops/gmail/Inbox",
        instanceId: "12",
        event: "newMail",
      },
      label: "Inbox widget › newMail",
    },
  ],
};
const writer = {
  id: "bot_w",
  ref: "local/writer",
  name: "Writer",
  workspaceId: "ws1",
  instructions: "Write the brief.",
  provider: null,
  approvalPolicy: "ask",
  mcpServers: ["Filesystem_pipeline", "Mystery"],
  toolSelections: { Filesystem_pipeline: ["write_file"] },
  schedules: [],
  subscriptions: [
    {
      eventType: "bot:local/inbox[bot_i].tool.gmail.search_emails",
      source: {
        kind: "bot",
        ref: "local/inbox",
        instanceId: "bot_i",
        event: "tool.gmail.search_emails",
      },
    },
    {
      eventType: "bot:local/elsewhere[bot_x].completed",
      source: {
        kind: "bot",
        ref: "local/elsewhere",
        instanceId: "bot_x",
        event: "completed",
      },
      label: "Elsewhere › Completed",
    },
  ],
};

const team = [lead, agenda, inbox, writer];

describe("buildTeamManifest", () => {
  const { manifest, notIncluded } = buildTeamManifest({
    name: "Daily Brief",
    description: "Morning brief",
    bots: team,
    providers,
  });

  it("is a v1 bot-team with members by role (no lead)", () => {
    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.type, "bot-team");
    assert.equal(manifest.name, "Daily Brief");
    assert.deepEqual(
      manifest.members.map((m) => m.role),
      ["agenda", "inbox", "writer"],
    );
  });

  it("embeds each member with providers by type and its tool choices", () => {
    const a = manifest.members[0].embedded;
    assert.equal(a.name, "Agenda");
    assert.equal(a.instructions, "Read today's calendar.");
    // No model or where it runs (DASH-348).
    assert.equal("modelSource" in a, false);
    assert.equal("model" in a, false);
    assert.deepEqual(a.providers, [
      { type: "google-calendar", tools: ["list-events", "get-current-time"] },
    ]);
    assert.deepEqual(a.schedules, [
      { cron: "0 7 * * *", prompt: "Morning agenda" },
    ]);
    assert.deepEqual(manifest.members[1].embedded.providers, [
      { type: "gmail", tools: null },
    ]);
  });

  it("wires roles from bot→bot subscriptions, completed and tool events", () => {
    assert.deepEqual(manifest.wiring, [
      { role: "inbox", on: { role: "agenda", event: "completed" } },
      {
        role: "writer",
        on: { role: "inbox", event: "tool.gmail.search_emails" },
      },
    ]);
  });

  it("never carries ids, provider names, grants, sessions or the lead", () => {
    const text = JSON.stringify(manifest);
    for (const banned of [
      "bot_a",
      "bot_i",
      "bot_w",
      "bot_lead",
      "ws1",
      "Gmail 3",
      "Filesystem_pipeline",
      "Google Calendar",
      "allowedTools",
      "session",
      "Daily Brief Lead",
    ]) {
      assert.ok(!text.includes(banned), `manifest contains ${banned}`);
    }
  });

  it("lists what it couldn't carry", () => {
    assert.deepEqual(notIncluded, [
      'Writer: the provider "Mystery" (unknown type)',
      'Inbox: the trigger "Inbox widget › newMail" (a widget on this dashboard)',
      'Writer: the trigger "Elsewhere › Completed" (a bot outside this team)',
    ]);
  });

  it("gives duplicate names unique roles", () => {
    const { manifest: m } = buildTeamManifest({
      name: "T",
      bots: [
        { ...agenda, id: "x1" },
        { ...agenda, id: "x2" },
      ],
      providers,
    });
    assert.deepEqual(
      m.members.map((x) => x.role),
      ["agenda", "agenda-2"],
    );
  });
});

describe("validateTeamManifest", () => {
  const good = () =>
    buildTeamManifest({ name: "Daily Brief", bots: team, providers }).manifest;

  it("accepts an exported manifest and returns a clean copy", () => {
    const r = validateTeamManifest(good());
    assert.equal(r.valid, true, r.errors.join("; "));
    assert.deepEqual(r.manifest, good());
  });

  it("drops fields it doesn't know (ids, grants, anything smuggled in)", () => {
    const m = good();
    m.members[0].embedded.id = "bot_evil";
    m.members[0].embedded.allowedTools = ["send_email"];
    m.members[0].embedded.workspaceId = "ws9";
    m.grants = { all: true };
    const r = validateTeamManifest(m);
    assert.equal(r.valid, true);
    const text = JSON.stringify(r.manifest);
    for (const banned of ["bot_evil", "allowedTools", "ws9", "grants"]) {
      assert.ok(!text.includes(banned), banned);
    }
  });

  it("rejects the wrong type, version, or shape", () => {
    assert.equal(validateTeamManifest(null).valid, false);
    assert.equal(validateTeamManifest({ ...good(), type: "bot" }).valid, false);
    assert.equal(
      validateTeamManifest({ ...good(), schemaVersion: 2 }).valid,
      false,
    );
    assert.equal(validateTeamManifest({ ...good(), members: [] }).valid, false);
  });

  it("rejects duplicate or malformed roles and wiring to unknown roles", () => {
    const dup = good();
    dup.members[1].role = "agenda";
    assert.equal(validateTeamManifest(dup).valid, false);
    const bad = good();
    bad.members[0].role = "Has Spaces";
    assert.equal(validateTeamManifest(bad).valid, false);
    const ghost = good();
    ghost.wiring.push({
      role: "writer",
      on: { role: "ghost", event: "completed" },
    });
    assert.equal(validateTeamManifest(ghost).valid, false);
    const self = good();
    self.wiring.push({
      role: "writer",
      on: { role: "writer", event: "completed" },
    });
    assert.equal(validateTeamManifest(self).valid, false);
    const ev = good();
    ev.wiring[0].on.event = "anything";
    assert.equal(validateTeamManifest(ev).valid, false);
  });

  it("rejects members missing a name or instructions, and oversized text", () => {
    const m = good();
    m.members[0].embedded.instructions = "";
    assert.equal(validateTeamManifest(m).valid, false);
    const big = good();
    big.members[0].embedded.instructions = "x".repeat(50001);
    assert.equal(validateTeamManifest(big).valid, false);
  });
});

describe("a team that hands work on (TEAM-007)", () => {
  const { resolveReviewers, namesRole } = require("./teamCarry");
  const step = (backTo) => ({
    id: "s1",
    kind: "check",
    name: "Tests pass",
    onFail: "retry",
    backTo,
    check: { kind: "command", command: "npm test" },
  });
  const bots = (backTo) => [
    lead,
    { ...agenda, projects: ["{workspace.dir}", "/Users/me/code"] },
    {
      ...inbox,
      projects: ["{workspace.dir}/docs"],
      checks: { steps: [step(backTo)] },
    },
  ];
  const pack = (backTo) =>
    buildTeamManifest({ name: "T", bots: bots(backTo), providers });
  const memberOf = (m, role) => m.members.find((x) => x.role === role);

  it("the job's own folder travels; a folder on this computer doesn't", () => {
    const { manifest, notIncluded } = pack("bot_a");
    const read = validateTeamManifest(manifest);
    assert.deepEqual(read.errors, []);
    assert.deepEqual(memberOf(read.manifest, "agenda").embedded.projects, [
      "{workspace.dir}",
    ]);
    assert.deepEqual(memberOf(read.manifest, "inbox").embedded.projects, [
      "{workspace.dir}/docs",
    ]);
    assert.equal(notIncluded.filter((n) => /folder/.test(n)).length, 1);
  });

  it("failed work goes back to the new team's bot, never this one's", () => {
    const { manifest } = pack("bot_a");
    assert.doesNotMatch(JSON.stringify(manifest), /bot_a/);
    const { manifest: clean } = validateTeamManifest(manifest);
    const plan = planTeamInstall(clean, { workspaceId: "ws2", providers });
    const checks = plan.members.find((m) => m.role === "inbox").definition
      .checks;
    assert.ok(checks.steps.some(namesRole));
    const made = resolveReviewers(checks, { agenda: { id: "new_a" } });
    assert.equal(made.steps[0].backTo, "new_a");
    assert.ok(!made.steps.some(namesRole));
  });

  it("to a bot that isn't there: back to the step's own bot", () => {
    const { manifest } = pack("bot_elsewhere");
    assert.equal(
      memberOf(manifest, "inbox").embedded.checks.steps[0].backTo,
      undefined,
    );
    // An older file, with its maker's bot id.
    memberOf(manifest, "inbox").embedded.checks.steps[0].backTo = "bot_a";
    const { manifest: clean } = validateTeamManifest(manifest);
    assert.equal(
      memberOf(clean, "inbox").embedded.checks.steps[0].backTo,
      undefined,
    );
  });
});

describe("planTeamInstall", () => {
  const manifest = buildTeamManifest({
    name: "Daily Brief",
    bots: team,
    providers,
  }).manifest;

  it("makes a new bot per role on the target dashboard, asking before external actions", () => {
    const plan = planTeamInstall(manifest, { workspaceId: "ws2", providers });
    assert.deepEqual(
      plan.members.map((m) => m.role),
      ["agenda", "inbox", "writer"],
    );
    const inboxDef = plan.members[1].definition;
    assert.equal(inboxDef.workspaceId, "ws2");
    assert.equal(inboxDef.approvalPolicy, "ask");
    assert.equal(plan.members[1].fileApprovalPolicy, "allow");
    assert.equal(inboxDef.id, undefined);
    assert.deepEqual(inboxDef.subscriptions, []);
  });

  it("keeps the services its package needs, an account or not, and exports them again (DASH-335)", () => {
    // Installed where there's no Gmail account: the need stays on the bot.
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers: providers.filter((p) => p.type !== "gmail"),
    });
    const inboxDef = plan.members.find((m) => m.role === "inbox").definition;
    assert.deepEqual(inboxDef.mcpServers, []);
    assert.deepEqual(inboxDef.providers, [{ type: "gmail" }]);
    const again = buildTeamManifest({
      name: "Again",
      bots: [{ ...inboxDef, id: "bot_x" }],
      providers,
    }).manifest;
    assert.deepEqual(
      again.members[0].embedded.providers.map((p) => p.type),
      ["gmail"],
    );
  });

  it("a bot with fewer built-in tools keeps them through export and install (DASH-27)", () => {
    const limited = buildTeamManifest({
      name: "Daily Brief",
      bots: [lead, { ...agenda, builtinTools: "none" }, inbox, writer],
      providers,
    }).manifest;
    const checked = validateTeamManifest(limited);
    assert.ok(checked.manifest, JSON.stringify(checked.errors));
    const plan = planTeamInstall(checked.manifest, {
      workspaceId: "ws2",
      providers,
    });
    assert.equal(plan.members[0].definition.builtinTools, "none");
    assert.equal(plan.members[1].definition.builtinTools, undefined);
  });

  it("strict goes through export and install, and only when set (DASH-116)", () => {
    const out = buildTeamManifest({
      name: "Daily Brief",
      bots: [
        lead,
        { ...agenda, strict: true },
        { ...inbox, strict: false },
        writer,
      ],
      providers,
    }).manifest;
    const checked = validateTeamManifest(out);
    assert.ok(checked.manifest, JSON.stringify(checked.errors));
    const plan = planTeamInstall(checked.manifest, {
      workspaceId: "ws2",
      providers,
    });
    assert.equal(plan.members[0].definition.strict, true);
    assert.equal(plan.members[1].definition.strict, false);
    assert.equal(plan.members[2].definition.strict, undefined);
    // A file that says something else is refused.
    const bad = JSON.parse(JSON.stringify(out));
    const e = bad.members.find((m) => m.embedded && m.embedded.strict === true);
    e.embedded.strict = "yes";
    const refused = validateTeamManifest(bad);
    assert.ok(!refused.manifest);
    assert.ok(
      refused.errors.some((x) => /strict must be true or false/.test(x)),
    );
  });

  it("uses the only provider of a type, with its tool choices", () => {
    const plan = planTeamInstall(manifest, { workspaceId: "ws2", providers });
    const a = plan.members[0];
    assert.deepEqual(a.definition.mcpServers, ["Google Calendar"]);
    assert.deepEqual(a.definition.toolSelections, {
      "Google Calendar": ["list-events", "get-current-time"],
    });
    assert.deepEqual(a.needs, [
      {
        type: "google-calendar",
        options: ["Google Calendar"],
        chosen: "Google Calendar",
      },
    ]);
  });

  it("asks when there are several of a type, and honours the user's choice", () => {
    const two = [...providers, { name: "Gmail Work", type: "gmail" }];
    let plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers: two,
    });
    assert.deepEqual(plan.members[1].needs[0], {
      type: "gmail",
      options: ["Gmail 3", "Gmail Work"],
      chosen: null,
    });
    assert.deepEqual(plan.members[1].definition.mcpServers, []);
    plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers: two,
      choices: { inbox: { gmail: "Gmail Work" } },
    });
    assert.deepEqual(plan.members[1].definition.mcpServers, ["Gmail Work"]);
  });

  it("ignores a choice that isn't a provider of that type", () => {
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers,
      choices: { inbox: { gmail: "Claude" } },
    });
    assert.deepEqual(plan.members[1].definition.mcpServers, ["Gmail 3"]);
  });

  it("installs a member without a provider it can't find, and says so", () => {
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers: providers.filter((p) => p.type !== "filesystem"),
    });
    const w = plan.members[2];
    assert.deepEqual(w.definition.mcpServers, []);
    assert.deepEqual(w.needs, [
      { type: "filesystem", options: [], chosen: null },
    ]);
  });

  it("ignores an older package's model: every bot follows the user's default (DASH-348)", () => {
    const m = JSON.parse(JSON.stringify(manifest));
    m.members[0].embedded.modelSource = "claude-code";
    m.members[1].embedded.modelSource = "openai";
    m.members[2].embedded.modelSource = "anthropic";
    m.members[2].embedded.model = "claude-opus-4-1";
    const plan = planTeamInstall(m, { workspaceId: "ws2", providers });
    for (const member of plan.members) {
      assert.equal(member.definition.provider, null);
      assert.equal(member.definition.model, null);
    }
  });

  it("describes the wiring between roles", () => {
    const plan = planTeamInstall(manifest, { workspaceId: "ws2", providers });
    assert.deepEqual(plan.wiring, [
      { role: "inbox", on: { role: "agenda", event: "completed" } },
      {
        role: "writer",
        on: { role: "inbox", event: "tool.gmail.search_emails" },
      },
    ]);
  });
});

describe("wireTeam", () => {
  it("turns role wiring into the new bots' subscriptions", () => {
    const created = {
      agenda: { id: "bot_n1", ref: "local/agenda", name: "Agenda" },
      inbox: { id: "bot_n2", ref: "local/inbox", name: "Inbox" },
      writer: { id: "bot_n3", ref: "local/writer", name: "Writer" },
    };
    const subs = wireTeam(
      [
        { role: "inbox", on: { role: "agenda", event: "completed" } },
        {
          role: "writer",
          on: { role: "inbox", event: "tool.gmail.search_emails" },
        },
        { role: "writer", on: { role: "missing", event: "completed" } },
      ],
      created,
    );
    assert.deepEqual(subs, {
      inbox: [
        {
          eventType: "bot:local/agenda[bot_n1].completed",
          source: {
            kind: "bot",
            ref: "local/agenda",
            instanceId: "bot_n1",
            event: "completed",
          },
          label: "Agenda › Completed",
        },
      ],
      writer: [
        {
          eventType: "bot:local/inbox[bot_n2].tool.gmail.search_emails",
          source: {
            kind: "bot",
            ref: "local/inbox",
            instanceId: "bot_n2",
            event: "tool.gmail.search_emails",
          },
          label: "Inbox › tool.gmail.search_emails",
        },
      ],
    });
  });
});

describe("planTeamInstall — picking bots (TEAM-007 slice 3b)", () => {
  const manifest = buildTeamManifest({
    name: "Daily Brief",
    bots: team,
    providers,
  }).manifest;
  // Agenda and Writer mention team memory; Inbox doesn't (in this fixture).
  manifest.members[0].embedded.instructions =
    "Save the list to team memory under brief/agenda.";
  manifest.members[2].embedded.instructions =
    "Read brief/inbox from team memory, write the file.";

  it("installs every bot when none are picked out", () => {
    const plan = planTeamInstall(manifest, { workspaceId: "ws2", providers });
    assert.deepEqual(
      plan.members.map((m) => m.role),
      ["agenda", "inbox", "writer"],
    );
    assert.deepEqual(plan.droppedWiring, []);
    assert.deepEqual(plan.sharedMemory, []);
  });

  it("installs only the picked bots, wiring only between them", () => {
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers,
      roles: ["agenda", "writer"],
    });
    assert.deepEqual(
      plan.members.map((m) => m.role),
      ["agenda", "writer"],
    );
    assert.deepEqual(plan.wiring, []);
  });

  it("reports triggers a picked bot loses because its source wasn't picked", () => {
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers,
      roles: ["agenda", "writer"],
    });
    assert.deepEqual(plan.droppedWiring, [
      {
        role: "writer",
        on: { role: "inbox", event: "tool.gmail.search_emails" },
      },
    ]);
  });

  it("flags picked bots that rely on team memory when the team is split", () => {
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers,
      roles: ["writer"],
    });
    assert.deepEqual(plan.sharedMemory, ["writer"]);
  });

  it("ignores roles that aren't in the team", () => {
    const plan = planTeamInstall(manifest, {
      workspaceId: "ws2",
      providers,
      roles: ["inbox", "ghost"],
    });
    assert.deepEqual(
      plan.members.map((m) => m.role),
      ["inbox"],
    );
  });
});

describe("trigger notes travel with the team (TEAM-014)", () => {
  const NOTE = "Read 3 records from the index the planner chose.";
  const planner = {
    id: "bot_p",
    ref: "local/planner",
    name: "Planner",
    workspaceId: "ws1",
    instructions: "Plan the schema.",
    provider: "claude-code",
    mcpServers: [],
    schedules: [],
    subscriptions: [],
  };
  const reader = {
    id: "bot_r",
    ref: "local/reader",
    name: "Reader",
    workspaceId: "ws1",
    instructions: "Read records.",
    provider: "claude-code",
    mcpServers: [],
    schedules: [],
    subscriptions: [
      {
        eventType: "bot:local/planner[bot_p].completed",
        source: {
          kind: "bot",
          ref: "local/planner",
          instanceId: "bot_p",
          event: "completed",
        },
        label: "Planner › Completed",
        note: NOTE,
      },
    ],
  };
  const { manifest } = buildTeamManifest({
    name: "Enrichment",
    bots: [planner, reader],
    providers: [],
  });

  it("export keeps the note on the wiring", () => {
    assert.deepEqual(manifest.wiring, [
      {
        role: "reader",
        on: { role: "planner", event: "completed" },
        note: NOTE,
      },
    ]);
  });

  it("the file check keeps it, and rejects one that's too long", () => {
    const ok = validateTeamManifest(manifest);
    assert.equal(ok.valid, true);
    assert.equal(ok.manifest.wiring[0].note, NOTE);
    const bad = validateTeamManifest({
      ...manifest,
      wiring: [{ ...manifest.wiring[0], note: "x".repeat(2001) }],
    });
    assert.equal(bad.valid, false);
  });

  it("install puts it back on the new bot's trigger", () => {
    const plan = planTeamInstall(validateTeamManifest(manifest).manifest, {
      workspaceId: "ws2",
      providers: [],
    });
    assert.equal(plan.wiring[0].note, NOTE);
    const subs = wireTeam(plan.wiring, {
      planner: { id: "bot_n1", ref: "local/planner", name: "Planner" },
      reader: { id: "bot_n2", ref: "local/reader", name: "Reader" },
    });
    assert.equal(subs.reader[0].note, NOTE);
  });

  it("a trigger without a note stays without one", () => {
    const subs = wireTeam(
      [{ role: "reader", on: { role: "planner", event: "failed" } }],
      {
        planner: { id: "bot_n1", ref: "local/planner", name: "Planner" },
        reader: { id: "bot_n2", ref: "local/reader", name: "Reader" },
      },
    );
    assert.equal("note" in subs.reader[0], false);
  });
});

describe("the standard handoff travels with the team (DASH-129)", () => {
  it("a team that uses it says so, and its install turns it on", () => {
    const { manifest } = buildTeamManifest({
      name: "Daily Brief",
      bots: team,
      providers,
      usesHandoffs: true,
    });
    assert.equal(manifest.usesHandoffs, true);
    const read = validateTeamManifest(JSON.parse(JSON.stringify(manifest)));
    assert.equal(read.valid, true);
    assert.equal(read.manifest.usesHandoffs, true);
    const plan = planTeamInstall(read.manifest, {
      workspaceId: "ws2",
      providers,
    });
    assert.equal(plan.usesHandoffs, true);
  });

  it("a team that doesn't leaves it out, and its install leaves it off", () => {
    const { manifest } = buildTeamManifest({
      name: "Daily Brief",
      bots: team,
      providers,
    });
    assert.equal("usesHandoffs" in manifest, false);
    const read = validateTeamManifest({ ...manifest, usesHandoffs: "yes" });
    assert.equal("usesHandoffs" in read.manifest, false);
    assert.equal(
      planTeamInstall(read.manifest, { workspaceId: "ws2", providers })
        .usesHandoffs,
      false,
    );
  });
});

describe("bot packages carry the bot's effort, never its model (DASH-348)", () => {
  const thorough = {
    ...agenda,
    provider: "anthropic",
    model: "claude-opus-4-1",
    style: "thorough",
  };
  const brief = {
    ...inbox,
    provider: "openai",
    model: "gpt-5",
    style: "brief",
  };

  it("export leaves out the model and where it runs, and keeps the style", () => {
    const { manifest } = buildTeamManifest({
      name: "Daily Brief",
      bots: [thorough, brief],
      providers,
    });
    const [a, i] = manifest.members.map((m) => m.embedded);
    for (const e of [a, i]) {
      assert.equal("modelSource" in e, false);
      assert.equal("model" in e, false);
    }
    assert.equal(a.style, "thorough");
    assert.equal(i.style, "brief");
    assert.equal(JSON.stringify(manifest).includes("claude-opus-4-1"), false);
    assert.equal(JSON.stringify(manifest).includes("gpt-5"), false);
  });

  it("export leaves out a style the bot doesn't have, or one Dash doesn't know", () => {
    const { manifest } = buildTeamManifest({
      name: "T",
      bots: [
        { ...agenda, style: null },
        { ...inbox, style: "verbose" },
      ],
      providers,
    });
    for (const m of manifest.members) {
      assert.equal("style" in m.embedded, false);
    }
  });

  it("carries thinking and answer length, never a provider profile", () => {
    const own = { ...agenda, thinking: "xhigh", answerLength: "short" };
    const { manifest } = buildTeamManifest({
      name: "T",
      bots: [own, { ...inbox, aiProfile: "apr_1" }],
      providers,
    });
    assert.equal(JSON.stringify(manifest).includes("apr_1"), false);
    const read = validateTeamManifest(JSON.parse(JSON.stringify(manifest)));
    const { thinking, answerLength } = read.manifest.members[0].embedded;
    assert.deepEqual([thinking, answerLength], ["xhigh", "short"]);
  });

  it("round-trips: export → validate → install gives the default model and the package's style", () => {
    const { manifest } = buildTeamManifest({
      name: "Daily Brief",
      bots: [thorough, brief],
      providers,
    });
    const read = validateTeamManifest(JSON.parse(JSON.stringify(manifest)));
    assert.equal(read.valid, true, read.errors.join("; "));
    assert.equal(read.manifest.members[0].embedded.style, "thorough");
    const plan = planTeamInstall(read.manifest, {
      workspaceId: "ws2",
      providers,
    });
    const [a, i] = plan.members.map((m) => m.definition);
    assert.equal(a.provider, null);
    assert.equal(a.model, null);
    assert.equal(a.style, "thorough");
    assert.equal(i.provider, null);
    assert.equal(i.model, null);
    assert.equal(i.style, "brief");
  });

  it("an older package with a model installs on the default, keeping its style", () => {
    const old = {
      schemaVersion: 1,
      type: "bot-team",
      name: "Old",
      members: [
        {
          role: "writer",
          embedded: {
            type: "bot",
            name: "Writer",
            instructions: "Write it.",
            modelSource: "anthropic",
            model: "claude-opus-4-1",
            style: "brief",
            providers: [],
            schedules: [],
          },
        },
      ],
    };
    const read = validateTeamManifest(old);
    assert.equal(read.valid, true, read.errors.join("; "));
    const e = read.manifest.members[0].embedded;
    assert.equal("modelSource" in e, false);
    assert.equal("model" in e, false);
    assert.equal(e.style, "brief");
    const plan = planTeamInstall(read.manifest, {
      workspaceId: "ws2",
      providers,
    });
    const d = plan.members[0].definition;
    assert.equal(d.provider, null);
    assert.equal(d.model, null);
    assert.equal(d.style, "brief");
  });

  it("an older package's malformed model doesn't stop the install; an unknown style is dropped", () => {
    const read = validateTeamManifest({
      schemaVersion: 1,
      type: "bot-team",
      name: "Old",
      members: [
        {
          role: "writer",
          embedded: {
            type: "bot",
            name: "Writer",
            instructions: "Write it.",
            modelSource: 42,
            model: { id: "x" },
            style: "verbose",
          },
        },
      ],
    });
    assert.equal(read.valid, true, read.errors.join("; "));
    const e = read.manifest.members[0].embedded;
    assert.equal("style" in e, false);
    const plan = planTeamInstall(read.manifest, {
      workspaceId: "ws2",
      providers,
    });
    assert.equal("style" in plan.members[0].definition, false);
    assert.equal(plan.members[0].definition.model, null);
  });
});
