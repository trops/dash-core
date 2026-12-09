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
import { usedIn } from "./UsedInPage";

// The Bot settings window's pages (DASH-287).

const bot = { id: "b1", name: "Triage", workspaceId: 7 };
const lead = { id: "l", name: "Lead", role: "lead", workspaceId: 7 };
const role = { id: "r", name: "Planner", system: "dash-team" };

describe("pageGroups", () => {
  it("a bot: Watch and The bot, in the board's order, then More (DASH-313)", () => {
    expect(pageGroups(pageContext(bot, { hasDashboard: true }))).toEqual([
      {
        label: "Watch",
        items: [
          { key: "activity", label: "Activity" },
          { key: "spend", label: "Spending" },
          { key: "used", label: "Used in" },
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
        ],
      },
      {
        label: "More",
        items: [
          { key: "log", label: "Log" },
          { key: "runs", label: "When it runs" },
          { key: "steps", label: "Setup and teardown" },
          { key: "job", label: "Its own settings" },
        ],
      },
    ]);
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
    // A lead's team tasks are on When it runs.
    expect(pageKeys(pageContext(lead, { hasDashboard: true }))).toContain(
      "runs",
    );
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
  it("names the bot, and every page has its what and when", () => {
    expect(pageText("activity", "Triage")[1]).toBe(
      "What Triage did recently, run by run.",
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

  it("usedIn: the workflow it's a step in, by its team's line (DASH-313)", () => {
    const a = { id: "a", name: "A", workspaceId: 7 };
    const b = {
      id: "b",
      name: "B",
      workspaceId: 7,
      subscriptions: [
        { eventType: "bot:local/a[a].completed", action: "handOn" },
      ],
    };
    const ws = [{ id: 7, name: "Kitchen" }];
    expect(usedIn(b, [a, b], ws)).toEqual([
      { key: "7", name: "Kitchen", dash: "Kitchen", step: 2, ws: ws[0] },
    ]);
    // The workflow's own name, from the team's settings.
    expect(usedIn(a, [a, b], ws, { 7: "Fix bugs" })[0]).toMatchObject({
      name: "Fix bugs",
      step: 1,
    });
    expect(usedIn({ id: "z", workspaceId: null }, [], ws)).toEqual([]);
    expect(usedIn({ ...a, role: "lead" }, [a, b], ws)).toEqual([]);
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
