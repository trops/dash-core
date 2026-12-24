import {
  KIND_CARDS,
  createTitle,
  createWays,
  doneText,
  doneTitle,
  themeSwatches,
  dashboardPackageSections,
  botPackageSections,
  dashboardCopySections,
  botCopySections,
  packageLine,
  registryPageUrl,
} from "./createModel";
import { MAKE_KINDS } from "../LeadWorkspace/workspaceStart";

describe("createModel (the Create window, release 8)", () => {
  test("six kinds in the board's order, Check last (marks 64, 93); A change is gone from MAKE_KINDS", () => {
    expect(KIND_CARDS.map((k) => k.title)).toEqual([
      "Dashboard",
      "Bot",
      "Widget",
      "Theme",
      "Skill",
      "Check",
    ]);
    expect(KIND_CARDS[5]).toMatchObject({
      kind: "check",
      hint: "Makes sure a step's work is right before the job goes on",
      icon: "circle-check",
    });
    expect(MAKE_KINDS.map((k) => k.kind)).not.toContain("change");
  });

  test("the title: Create, then Making a/an <kind>", () => {
    expect(createTitle(null)).toBe("Create");
    expect(createTitle("bot")).toBe("Making a bot");
    expect(createTitle("skill")).toBe("Making a skill");
  });

  test("a check's ways: Describe it, then five more (DASH-350, mark 98)", () => {
    const w = createWays("check");
    expect(w.title).toBe("How do you want to make the check?");
    expect(w.ai.title).toBe("Describe it");
    expect(w.orLabel).toBe("Or make it");
    expect(w.from.map((x) => x.title)).toEqual([
      "Run a command",
      "A bot's verdict",
      "Write it yourself",
      "A check from the registry",
      "Copy one you have",
    ]);
    expect(w.from.every((x) => !x.none)).toBe(true);
    expect(createTitle("check")).toBe("Making a check");
  });

  test("every kind has Ask AI and four ways; the ones Dash doesn't have are marked (mark 69)", () => {
    const none = (k) =>
      createWays(k)
        .from.filter((w) => w.none)
        .map((w) => w.way);
    expect(none("dashboard")).toEqual([]);
    expect(none("bot")).toEqual([]);
    expect(none("widget")).toEqual(["copy"]);
    expect(none("theme")).toEqual(["file"]);
    expect(none("skill")).toEqual(["registry", "copy"]);
    for (const k of ["dashboard", "bot", "widget", "theme", "skill"]) {
      expect(createWays(k).ai.title).toBe("Ask AI");
      expect(createWays(k).from.map((w) => w.way)).toEqual([
        "registry",
        "copy",
        "blank",
        "file",
      ]);
    }
  });

  test("the made screen's words", () => {
    expect(doneTitle("Weather", true)).toBe("Weather is installed");
    expect(doneTitle("Autumn")).toBe("Autumn is made");
    expect(doneText("bot", { bots: 2 })).toBe(
      "Added 2 paused bots. Turn them on when you're ready.",
    );
    expect(doneText("skill")).toMatch(/Settings › Skills/);
  });

  test("swatches are named as in the app; a missing color is left out", () => {
    expect(
      themeSwatches({
        primary: "#111111",
        secondary: "#222222",
        tertiary: "#333333",
        neutral: "#444444",
      }),
    ).toEqual([
      ["Main", "#111111"],
      ["Second", "#222222"],
      ["Highlight", "#333333"],
      ["Greys", "#444444"],
    ]);
    expect(
      themeSwatches({
        colors: {
          primary: "#111111",
          secondary: "#222222",
          tertiary: "#333333",
        },
      }),
    ).toHaveLength(3);
  });

  test("a registry dashboard's sections: theme, widgets with Installed / Will install, providers, tools, wiring, bots", () => {
    const s = dashboardPackageSections(
      {
        theme: { name: "Night" },
        widgets: [{ id: "a.b.Lights", name: "Lights" }],
        team: { members: [{ name: "Night watch" }] },
        permissions: { fs: { tools: ["read"] } },
      },
      {
        compatibility: { widgets: { "a.b.Lights": "installed" } },
        providers: [{ type: "home-assistant" }],
        wiring: [{ from: "Camera", to: "Lights", event: "motion" }],
      },
    );
    expect(s.map((x) => x[0])).toEqual([
      "Includes theme",
      "Required widgets",
      "Required connections",
      "Required tools",
      "Event wiring",
      "Bots (1)",
    ]);
    expect(s[1][1]).toEqual([["Lights", "Installed"]]);
    expect(s[4][1]).toEqual(["Camera → Lights (motion)"]);
  });

  test("a bot package: the model is your default for new bots; its effort when it has one (DASH-348)", () => {
    const s = botPackageSections({ effort: "Thorough", providerTypes: [] });
    expect(s).toContainEqual(["Model", [["Your default for new bots", ""]]]);
    expect(
      botPackageSections({}, { defaultModel: "Claude Sonnet 5.5" }),
    ).toContainEqual([
      "Model",
      [["Claude Sonnet 5.5", "Your default for new bots"]],
    ]);
    expect(s).toContainEqual(["Effort", [["Thorough", "From the package"]]]);
    expect(botPackageSections({}).map((x) => x[0])).not.toContain("Effort");
  });

  test("a dashboard copy holds its theme, widgets, every bot with its role, its workflow and providers (mark 72)", () => {
    const ws = {
      id: "w1",
      name: "Code Factory",
      themeKey: "blue",
      workflow: { first: "b" },
      pages: [{ layout: [{ id: 1, type: "widget", component: "a.Job" }] }],
    };
    const s = dashboardCopySections(ws, {
      themes: { blue: { name: "Blue" } },
      bots: [
        {
          id: "b",
          name: "Coder",
          workspaceId: "w1",
          schedules: [{ cron: "0 9 * * 1-5" }],
        },
        { id: "l", name: "Lead", workspaceId: "w1", role: "lead" },
      ],
      workflowName: "Fix DASH bugs",
    });
    expect(s[0]).toEqual(["Theme", ["Blue"]]);
    expect(s[1]).toEqual(["Widgets (1)", ["Job"]]);
    expect(s[2]).toEqual([
      "Bots (2)",
      [
        ["Coder", "Step 1"],
        ["Lead", "Lead"],
      ],
    ]);
    expect(s[3][0]).toBe("Workflows");
    expect(s[3][1][0]).toMatch(/^Fix DASH bugs — 1 step, Weekdays at 09:00$/);
  });

  test("a bot copy's detail: skills, tools, model, spending cap, where it works now", () => {
    const s = botCopySections(
      {
        id: "b",
        skills: ["open-pr"],
        mcpServers: { github: {} },
        model: "opus",
        runLimits: { maxCost: 2 },
        workspaceId: "w1",
      },
      { dashboards: [{ id: "w1", name: "Code Factory" }] },
    );
    expect(s).toEqual([
      ["Skills", ["open-pr"]],
      ["Tools and permissions", ["github"]],
      ["Model", [["opus", "Copied from this bot"]]],
      ["Spending cap", ["$2 a run"]],
      ["Works on now", [["Code Factory", "On its team"]]],
    ]);
  });

  test("the package line and its registry page", () => {
    expect(
      packageLine({
        author: "trops",
        version: "1.3.0",
        name: "smart",
        scope: "trops",
      }),
    ).toBe("by trops · v1.3.0 · @trops/smart");
    expect(registryPageUrl({ name: "smart", scope: "@trops" })).toMatch(
      /\/package\/trops\/smart$/,
    );
    expect(registryPageUrl({ name: "x" })).toBeNull();
  });
});
