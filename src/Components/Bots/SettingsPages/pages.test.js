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
  ownStart,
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
  it("a workflow step: the board's two groups, no When it runs (DASH-338)", () => {
    expect(
      pageGroups(pageContext(bot, { hasDashboard: true, inWorkflow: true })),
    ).toEqual([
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
          { key: "steps", label: "Setup and teardown" },
          { key: "job", label: "Its own settings" },
        ],
      },
    ]);
  });

  it("a bot in no workflow keeps When it runs under More (conflict C3, open)", () => {
    const groups = pageGroups(pageContext(bot, { hasDashboard: true }));
    expect(groups.map((g) => g.label)).toEqual(["Watch", "The bot", "More"]);
    expect(groups[2].items).toEqual([{ key: "runs", label: "When it runs" }]);
  });

  it("the board's two groups come first; the kept pages are under them (the menu fits)", () => {
    for (const b of [bot, lead, role, { ...bot, step: { use: "x" } }]) {
      const groups = pageGroups(pageContext(b, { hasDashboard: true }));
      expect(groups.map((g) => g.label).slice(0, 2)).toEqual([
        "Watch",
        "The bot",
      ]);
      expect(groups.length).toBeLessThanOrEqual(3);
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
    // A lead's team tasks are on When it runs (a lead is no workflow step).
    expect(pageKeys(pageContext(lead, { hasDashboard: true }))).toContain(
      "runs",
    );
    expect(
      pageKeys(pageContext(bot, { hasDashboard: true, inWorkflow: true })),
    ).not.toContain("runs");
    expect(pageKeys(pageContext(lead))).not.toContain("steps");
  });

  it("a search matches a page's label or its words", () => {
    const ctx = pageContext(bot);
    const only = (q) =>
      pageGroups(ctx, q).flatMap((g) => g.items.map((p) => p.key));
    expect(only("shell")).toEqual(["cmds"]);
    expect(only("SCHEDULE")).toEqual(["runs"]);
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
    // Folded into When it runs.
    expect(initialPage("results", null, ctx)).toBe("runs");
    expect(initialPage("team", null, ctx)).toBe("runs");
    // A workflow step has no When it runs (DASH-338): Activity.
    expect(
      initialPage("results", null, pageContext(bot, { inWorkflow: true })),
    ).toBe("activity");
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
    expect(inAnyWorkflow(usedIn(b, [a, b], ws))).toBe(true);
    expect(inAnyWorkflow(usedIn(off, [a, b, off], ws))).toBe(false);
    // Checks and stops count, as the Workflow numbers its rows: A, its
    // check, its stop, then B is step 4.
    const ac = {
      ...a,
      checks: { steps: [{ kind: "command", name: "Lint" }, { kind: "you" }] },
    };
    expect(usedIn(b, [ac, b], ws)[0]).toMatchObject({
      step: 4,
      place: "step 4 of Kitchen",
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

  it("a bot in no workflow: run by the lead, or on its own schedule / events (24)", () => {
    const shared = { folder: "~/Code/dash", repos: [], values: [] };
    expect(ownStart({})).toBeNull();
    expect(teamAdds({ step: null }, shared, {})).toBe(
      "Run by the lead · ~/Code/dash",
    );
    const timed = { schedules: [{ cron: "0 9 * * 1-5" }] };
    expect(ownStart(timed)).toBe("schedule");
    expect(teamAdds({ step: null }, shared, timed)).toBe(
      "Runs on its own schedule · ~/Code/dash",
    );
    const heard = {
      subscriptions: [{ eventType: "widget:x.saved", action: "run" }],
    };
    expect(ownStart(heard)).toBe("events");
    expect(teamAdds({ step: null }, shared, heard)).toBe(
      "Runs on its own events · ~/Code/dash",
    );
    // A hand-on isn't its own start: the lead (or the line) runs it.
    expect(
      ownStart({ subscriptions: [{ eventType: "bot:x", action: "handOn" }] }),
    ).toBeNull();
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
  const { soulNames, soulNote } = require("./SoulPage");
  const { notInDash, signInText } = require("./ToolsPage");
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

  it("SOUL.md: lines that name a ticket, folder or repo", () => {
    expect(soulNames("# Triage\n\nSort new work.")).toEqual([]);
    expect(soulNote("Sort new work.")).toMatch(/^Looks general\./);
    expect(
      soulNames(
        "Fix DASH-12 first.\nWork in ~/code/app.\nClone github.com/trops/dash-core",
      ).map((h) => [h.line, h.what]),
    ).toEqual([
      [1, "a ticket key"],
      [2, "a folder"],
      [3, "a repo"],
    ]);
    expect(soulNote("Fix DASH-12 first.")).toMatch(
      /^Not general: line 1 names a ticket key\./,
    );
  });

  it("Tools: the catalog's providers this Dash doesn't have yet", () => {
    const catalog = [
      {
        id: "github",
        name: "GitHub",
        credentialSchema: { token: { displayName: "Token" } },
      },
      { id: "slack", name: "Slack" },
    ];
    expect(
      notInDash(catalog, { "My GitHub": { type: "github" } }).map((c) => c.id),
    ).toEqual(["slack"]);
    expect(notInDash(catalog, {}, "git").map((c) => c.id)).toEqual(["github"]);
    expect(signInText(catalog[0])).toBe("Token");
    expect(signInText(catalog[1])).toBe("None");
  });
});
