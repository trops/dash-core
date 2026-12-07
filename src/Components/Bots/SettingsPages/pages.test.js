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
import { visibleRows } from "./parts";
import { skillRows, skillTokens } from "./SkillsPage";
import { turnsState } from "./ModelPage";
import { commandLines } from "./CommandsPage";
import { usedIn } from "./UsedInPage";

// The Bot settings window's pages (DASH-287).

const bot = { id: "b1", name: "Triage", workspaceId: 7 };
const lead = { id: "l", name: "Lead", role: "lead", workspaceId: 7 };
const role = { id: "r", name: "Planner", system: "dash-team" };

describe("pageGroups", () => {
  it("a bot: Watch and The bot, in the mockup's order", () => {
    expect(pageGroups(pageContext(bot, { hasDashboard: true }))).toEqual([
      {
        label: "Watch",
        items: [
          { key: "activity", label: "Activity" },
          { key: "log", label: "Log" },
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
          { key: "runs", label: "When it runs" },
          { key: "steps", label: "Setup and teardown" },
          { key: "job", label: "Its own settings" },
        ],
      },
    ]);
  });

  it("there's no How it runs group, for any bot (the menu fits)", () => {
    for (const b of [bot, lead, role, { ...bot, step: { use: "x" } }]) {
      const groups = pageGroups(pageContext(b, { hasDashboard: true }));
      expect(groups.map((g) => g.label)).not.toContain("How it runs");
      expect(groups.length).toBeLessThanOrEqual(2);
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
  it("visibleRows: the first N, then Show N more", () => {
    const sections = [
      { label: "A", items: [{ key: 1 }, { key: 2 }] },
      { label: "B", items: [{ key: 3 }, { key: 4 }] },
      { label: "C", items: [] },
    ];
    const { parts, hidden } = visibleRows(sections, 3);
    expect(parts.map((p) => p.rows.length)).toEqual([2, 1]);
    expect(hidden).toBe(1);
    expect(visibleRows(sections, 3, true).hidden).toBe(0);
  });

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

  it("usedIn: its dashboard, what it runs after and what runs after it", () => {
    const a = { id: "a", name: "A", workspaceId: 7 };
    const b = {
      id: "b",
      name: "B",
      workspaceId: 7,
      subscriptions: [{ eventType: "bot:local/a[a].completed" }],
    };
    const ws = [{ id: 7, name: "Kitchen" }];
    expect(usedIn(a, [a, b], ws).ws.name).toBe("Kitchen");
    // B runs on A's Completed: a hand-on, listed once, under sends.
    expect(usedIn(a, [a, b], ws).sends.map((x) => x.name)).toEqual(["B"]);
    expect(usedIn(a, [a, b], ws).then).toEqual([]);
    expect(usedIn(b, [a, b], ws).after.map((x) => x.name)).toEqual(["A"]);
    expect(usedIn({ id: "z", workspaceId: null }, [], ws).ws).toBeNull();
  });
});
