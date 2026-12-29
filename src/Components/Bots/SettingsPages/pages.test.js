import {
  changedCount,
  changesText,
  initialPage,
  pageContext,
  pageGroups,
  pageKeys,
  pageText,
  tabOfPage,
} from "./pages";
import { skillRows, skillTokens } from "./SkillsPage";
import { turnsState } from "./ModelPage";
import { commandLines } from "./CommandsPage";
import {
  botReads,
  botTeamIds,
  inAnyWorkflow,
  savingNote,
  sharedFolderNote,
  teamAdds,
  teamShared,
  teamsLine,
  usedIn,
  workflowNames,
} from "./UsedInPage";

// The Bot settings window's pages (DASH-287).

const bot = { id: "b1", name: "Triage", workspaceId: 7 };
const lead = { id: "l", name: "Lead", role: "lead", workspaceId: 7 };
const role = { id: "r", name: "Planner", system: "dash-team" };

describe("pageGroups", () => {
  it("the board's two groups, no When it runs for any bot (DASH-338, John 2026-12-17)", () => {
    expect(pageGroups(pageContext(bot, { hasDashboard: true }))).toEqual([
      {
        label: "Watch",
        items: [
          { key: "activity", label: "Activity" },
          { key: "spend", label: "Spending" },
          { key: "used", label: "Used in" },
          { key: "log", label: "Log" },
        ],
      },
      {
        label: "The bot",
        items: [
          { key: "soul", label: "SOUL.md" },
          { key: "skills", label: "Skills" },
          { key: "tools", label: "Tools and permissions" },
          { key: "cmds", label: "Commands" },
          { key: "model", label: "Model" },
          { key: "results", label: "Results it reports" },
          { key: "steps", label: "Setup and teardown" },
          { key: "job", label: "Its own settings" },
        ],
      },
    ]);
  });

  it("no When it runs for any bot, a lead's too; Results it reports is its own page (John 2026-12-17)", () => {
    for (const b of [bot, lead, role]) {
      const keys = pageKeys(pageContext(b, { hasDashboard: true }));
      expect(keys).not.toContain("runs");
      expect(
        pageGroups(pageContext(b, { hasDashboard: true })).map((g) => g.label),
      ).toEqual(["Watch", "The bot"]);
    }
    expect(pageKeys(pageContext(role))).not.toContain("results");
  });

  it("the board's two groups come first; the kept pages are under them (the menu fits)", () => {
    for (const b of [bot, lead, role, { ...bot, step: { use: "x" } }]) {
      const groups = pageGroups(pageContext(b, { hasDashboard: true }));
      expect(groups.map((g) => g.label).slice(0, 2)).toEqual([
        "Watch",
        "The bot",
      ]);
      expect(groups.length).toBe(2);
      // 12 pages at most: they fit the window without a scroll.
      expect(groups.flatMap((g) => g.items).length).toBeLessThanOrEqual(12);
    }
  });

  it("only the pages that apply: a program has no Skills, a role no Commands", () => {
    expect(pageKeys(pageContext({ ...bot, step: { use: "x" } }))).not.toContain(
      "skills",
    );
    const keys = pageKeys(pageContext(role));
    expect(keys).not.toContain("cmds");
    expect(keys).not.toContain("runs");
    expect(keys).not.toContain("job");
    // A lead's job is built in (TEAM-002 AC12): no pages for doing work.
    expect(pageKeys(pageContext(lead))).toEqual([
      "activity",
      "spend",
      "used",
      "log",
      "soul",
      "skills",
      "model",
    ]);
    // Something about its tools opens SOUL.md, which says what it does.
    expect(initialPage("settings", "providers", pageContext(lead))).toBe(
      "soul",
    );
  });

  it("a search matches a page's label or its words", () => {
    const ctx = pageContext(bot);
    const only = (q) =>
      pageGroups(ctx, q).flatMap((g) => g.items.map((p) => p.key));
    expect(only("shell")).toEqual(["cmds"]);
    expect(only("SCHEDULE")).toEqual([]);
    expect(only("publishes")).toEqual(["results"]);
    expect(only("model")).toEqual(["model"]);
    expect(only("zzz")).toEqual([]);
  });
});

describe("initialPage / tabOfPage", () => {
  const ctx = pageContext(bot);
  it("old tab names, page keys and focus targets", () => {
    expect(initialPage("activity", null, ctx)).toBe("activity");
    expect(initialPage("conversation", null, ctx)).toBe("activity");
    expect(initialPage("spending", null, ctx)).toBe("spend");
    expect(initialPage("settings", null, ctx)).toBe("soul");
    expect(initialPage("model", null, ctx)).toBe("model");
    expect(initialPage("settings", "commands", ctx)).toBe("cmds");
    expect(initialPage("settings", "providers", ctx)).toBe("tools");
    expect(initialPage("nonsense", null, ctx)).toBe("activity");
    // No When it runs (DASH-338): an old Results request opens Results it
    // reports, an old Team request Activity.
    expect(initialPage("results", null, ctx)).toBe("results");
    expect(initialPage("team", null, ctx)).toBe("activity");
  });
  it("a page the bot doesn't have opens Activity", () => {
    expect(initialPage("settings", "commands", pageContext(role))).toBe(
      "activity",
    );
  });
  it("hosts hear the old tab name", () => {
    expect(tabOfPage("activity")).toBe("activity");
    expect(tabOfPage("log")).toBe("log");
    expect(tabOfPage("spend")).toBe("spending");
    expect(tabOfPage("skills")).toBe("settings");
  });
});

describe("pageText", () => {
  it("every page has the board's what and a when", () => {
    expect(pageText("activity", "Triage")[1]).toBe(
      "What it did recently, run by run.",
    );
    for (const k of pageKeys(pageContext(lead, { hasDashboard: true }))) {
      const [title, what, when] = pageText(k, "X");
      expect(title && what && when).toBeTruthy();
    }
  });
});

describe("changedCount / changesText", () => {
  it("counts the fields that differ", () => {
    const a = JSON.stringify({ name: "a", tools: ["x"], n: 1 });
    expect(changedCount(a, a)).toBe(0);
    expect(
      changedCount(JSON.stringify({ name: "b", tools: ["x", "y"], n: 1 }), a),
    ).toBe(2);
  });
  it("words", () => {
    expect(changesText(0)).toBe("No unsaved changes");
    expect(changesText(1)).toBe("1 unsaved change");
    expect(changesText(3)).toBe("3 unsaved changes");
  });
});

describe("the pages' helpers", () => {
  it("skillRows: attached on top (its own, then its team's), the rest below", () => {
    const library = [
      { name: "a", body: "x" },
      { name: "b", body: "x" },
      { name: "c", body: "x" },
    ];
    const { attached, rest } = skillRows({
      library,
      mine: ["b", "gone"],
      team: ["c"],
    });
    expect(attached.map((r) => [r.name, !!r.team, !!r.skill])).toEqual([
      ["b", false, true],
      ["gone", false, false],
      ["c", true, true],
    ]);
    expect(rest.map((r) => r.name)).toEqual(["a"]);
    expect(
      skillRows({ library, mine: ["b"], query: "A" }).rest.map((r) => r.name),
    ).toEqual(["a"]);
    expect(skillTokens({ body: "x".repeat(4000) })).toBe(1000);
  });

  it("turnsState: an empty Steps limit follows the default", () => {
    expect(turnsState("", 40)).toEqual({
      value: 40,
      isDefault: true,
      defaultValue: 40,
    });
    expect(turnsState("15", 40)).toEqual({
      value: 15,
      isDefault: false,
      defaultValue: 40,
    });
    expect(turnsState("", null).value).toBe(40);
  });

  it("commandLines", () => {
    expect(commandLines(" git \n\nnpm test\n")).toEqual(["git", "npm test"]);
  });

  it("usedIn: every team it's on, with its place there (DASH-338)", () => {
    const a = { id: "a", name: "A", workspaceId: 7 };
    const b = {
      id: "b",
      name: "B",
      workspaceId: 7,
      subscriptions: [
        { eventType: "bot:local/a[a].completed", action: "handOn" },
      ],
    };
    const off = { id: "c", name: "C", workspaceId: 7 };
    const ld = { id: "l", name: "Kitchen lead", role: "lead", workspaceId: 7 };
    const ws = [{ id: 7, name: "Kitchen" }];
    expect(usedIn(b, [a, b], ws)).toEqual([
      {
        key: "7",
        team: "Kitchen",
        workflow: "Kitchen",
        step: 2,
        lead: false,
        place: "step 2 of Kitchen",
        ws: ws[0],
      },
    ]);
    // The workflow's own name, from the team's settings.
    expect(usedIn(a, [a, b], ws, { 7: "Fix bugs" })[0]).toMatchObject({
      team: "Kitchen",
      place: "step 1 of Fix bugs",
      step: 1,
    });
    // On the team, off its line; its lead.
    expect(usedIn(off, [a, b, off], ws)[0]).toMatchObject({
      step: null,
      place: "not in the workflow",
    });
    expect(usedIn(ld, [a, b, ld], ws)[0]).toMatchObject({
      lead: true,
      step: null,
      place: "its lead",
    });
    expect(usedIn({ id: "z", workspaceId: null }, [], ws)).toEqual([]);
    // Its dashboard isn't in the list: still its team.
    expect(usedIn({ id: "y", workspaceId: 9 }, [], ws)[0].team).toBe(
      "Its dashboard",
    );
    // On two teams (DASH-347, bot.teams): a row for each, in join order.
    const two = [ws[0], { id: 8, name: "Probe" }];
    expect(
      usedIn({ id: "m", workspaceId: 7, teams: ["7", "8"] }, [], two).map(
        (r) => r.team,
      ),
    ).toEqual(["Kitchen", "Probe"]);
    expect(inAnyWorkflow(usedIn(b, [a, b], ws))).toBe(true);
    expect(inAnyWorkflow(usedIn(off, [a, b, off], ws))).toBe(false);
    // Only bots are numbered, as on the Workflow: A with a check and a
    // stop, then B is step 2.
    const ac = {
      ...a,
      checks: { steps: [{ kind: "command", name: "Lint" }, { kind: "you" }] },
    };
    expect(usedIn(b, [ac, b], ws)[0]).toMatchObject({
      step: 2,
      place: "step 2 of Kitchen",
    });
  });

  it("botTeamIds: today one team, its workspaceId (DASH-347 makes it a list)", () => {
    expect(botTeamIds({ workspaceId: 7 })).toEqual(["7"]);
    expect(botTeamIds({ workspaceId: null })).toEqual([]);
    expect(botTeamIds(null)).toEqual([]);
  });

  it("what a team adds: its repos and work folder, in the board's words (24)", () => {
    const shared = teamShared({
      declared: [
        { name: "workFolder", type: "folder" },
        {
          name: "repos",
          type: "table",
          columns: [{ name: "url", type: "url" }],
        },
      ],
      values: {
        workFolder: "~/Code/dash/",
        repos: [
          { key: "core", url: "https://github.com/trops/dash-core" },
          { key: "el", url: "git@github.com:trops/dash-electron.git" },
          { key: "x", url: "not a repo" },
        ],
      },
    });
    expect(shared).toEqual({
      folder: "~/Code/dash",
      repos: ["dash-core", "dash-electron"],
      values: [],
    });
    expect(teamAdds({ step: 5 }, shared)).toBe(
      "Works in dash-core, dash-electron · ~/Code/dash",
    );
    expect(teamAdds({ step: null }, shared)).toBe(
      "Run by the lead · ~/Code/dash",
    );
    expect(teamAdds({ lead: true }, shared)).toBe("Talks to you for this team");
    expect(teamAdds({ step: 1 }, { folder: null, repos: [] })).toBeNull();
    expect(teamShared(null)).toEqual({ folder: null, repos: [], values: [] });
  });

  it("each shared value the bot reads, as <label>: <value> (24)", () => {
    const shared = teamShared({
      declared: [
        { name: "index", label: "Index", type: "text" },
        { name: "tickets", label: "Tickets", type: "tracker" },
        { name: "unused", label: "Unused", type: "text" },
        { name: "dryRun", label: "Dry run", type: "boolean" },
      ],
      values: {
        index: "products-prod",
        tickets: { source: "jira", project: "DASH", assignee: "anyone" },
        unused: "x",
        dryRun: true,
      },
    });
    expect(shared.values).toEqual([
      { name: "index", text: "Index: products-prod" },
      { name: "tickets", text: "Jira project: DASH" },
      { name: "unused", text: "Unused: x" },
    ]);
    const bot = {
      instructions: "Check {index} and the tickets in {tickets.project}.",
    };
    expect(botReads(bot)).toEqual(new Set(["index", "tickets"]));
    expect(teamAdds({ step: 2 }, shared, bot)).toBe(
      "Index: products-prod · Jira project: DASH",
    );
    expect(teamAdds({ step: 2 }, shared, { instructions: "" })).toBeNull();
  });

  it("a bot in no workflow is run by the lead, whatever triggers it keeps (John 2026-12-17)", () => {
    const shared = { folder: "~/Code/dash", repos: [], values: [] };
    for (const b of [
      {},
      { schedules: [{ cron: "0 9 * * 1-5" }] },
      { subscriptions: [{ eventType: "widget:x.saved", action: "run" }] },
    ])
      expect(teamAdds({ step: null }, shared, b)).toBe(
        "Run by the lead · ~/Code/dash",
      );
  });

  it("a Dash team role is on the Dash team, its Open greyed", () => {
    const rows = usedIn({ id: "p", role: "planner", system: "dash-team" });
    expect(rows).toEqual([
      expect.objectContaining({
        team: "Dash team",
        place: "plans",
        dashTeam: true,
        ws: null,
      }),
    ]);
    expect(teamAdds(rows[0], {}, {})).toBe("Built into Dash");
  });

  it("W2: two of its teams in one work folder is a warning", () => {
    expect(
      sharedFolderNote([
        { team: "Code Factory", folder: "~/Code/dash" },
        { team: "Probe", folder: "~/Code/dash/" },
      ]),
    ).toBe(
      "Code Factory and Probe both use ~/Code/dash. If both teams run a job at the same time, they can overwrite each other's changes.",
    );
    expect(
      sharedFolderNote([
        { team: "Code Factory", folder: "~/Code/dash" },
        { team: "Probe", folder: "~/Code/probe" },
      ]),
    ).toBeNull();
    expect(sharedFolderNote([{ team: "A", folder: null }])).toBeNull();
  });

  it("25: the title and the footer say when it's on two or more teams", () => {
    expect(teamsLine(["Code Factory", "Probe"])).toBe(
      "On 2 teams: Code Factory, Probe",
    );
    expect(teamsLine(["Code Factory"])).toBeNull();
    expect(savingNote("Coder", ["Code Factory", "Probe"])).toBe(
      "Saving changes Coder on 2 teams: Code Factory, Probe",
    );
    expect(savingNote("Coder", ["Code Factory"])).toBeNull();
    expect(
      workflowNames({ 7: { workflowName: "Fix bugs" }, 8: { shared: {} } }),
    ).toEqual({ 7: "Fix bugs" });
  });
});

describe("the board's new parts (DASH-313)", () => {
  const { weekLine, capHint } = require("./SpendPage");
  const { signInText } = require("./ToolsPage");
  const now = Date.parse("2026-12-09T12:00:00Z");
  const at = (days) => new Date(now - days * 86400000).toISOString();

  it("Spending: the last 7 days in the board's words", () => {
    expect(weekLine([], now)).toBe("No runs in the last 7 days.");
    expect(
      weekLine(
        [
          { startedAt: at(1), cost: { usd: 0.02 } },
          { startedAt: at(2), cost: { usd: 0.04 } },
          { startedAt: at(9), cost: { usd: 5 } },
        ],
        now,
      ),
    ).toBe("About 3¢ a run · 2 runs · $0.06 in all");
    expect(
      weekLine([{ startedAt: at(1), cost: { includedInPlan: true } }], now),
    ).toBe("1 run · covered by your Claude plan");
  });

  it("Spending: what the cap means", () => {
    expect(capHint("Triage", null)).toBe("Triage can spend without a limit.");
    expect(capHint("Triage", { budget: 5, usd: 1 })).toBe(
      "At the cap, Triage pauses and its jobs wait in your Inbox. About 20% used this month.",
    );
  });

  it("Tools: how an app with no connection yet signs in", () => {
    const mcp = (mcpConfig, credentialSchema) => ({
      mcp: { mcpConfig, credentialSchema },
    });
    expect(signInText(mcp({ auth: "oauth" }))).toBe("In your browser");
    expect(signInText(mcp({}))).toBe("None");
    expect(signInText(mcp({}, { key: { secret: true, required: true } }))).toBe(
      "Needs a key",
    );
  });
});

// TEAM-018 AC35: a helper's jobs, first under The bot.
it("What it does is a helper's page, and opens before the bot has loaded", () => {
  const helper = pageContext({ jobs: [] });
  expect(pageGroups(helper)[1].items[0].label).toBe("What it does");
  expect(initialPage("does", null, pageContext(null))).toBe("does");
  expect(initialPage("does", null, pageContext({}))).toBe("activity");
});
