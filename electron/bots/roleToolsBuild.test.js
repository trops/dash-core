/**
 * roleToolsBuild.test.js — the Builder's and Checker's widget tools
 * (create-entry CRE-011, slice 3b-1), with fake host hooks.
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  roleToolsFor,
  serverForTool,
  handleRoleTool,
  ROLE_SERVER,
  ROLE_BUILD_SERVER,
} = require("./roleTools");
const { compareConfigs } = require("./configDiff");

const as = (role) => ({ botId: `b_${role}`, role });
const CONFIG = `export default { type: "widget", userConfig: { title: { type: "text", defaultValue: "Hi" } }, events: ["picked"] };`;

function deps(over = {}) {
  return {
    installedWidgets: () => [],
    searchRegistry: async () => [],
    readWidget: async () => ({ success: false }),
    providerTools: () => [],
    askRole: async () => ({ text: "", isError: false }),
    widgetGuide: async ({ providers }) => ({
      rules: "# Rules\nUse dash-react.",
      tools: Object.fromEntries(
        providers.map((p) => [
          p,
          p === "gmail"
            ? [
                {
                  name: "search_messages",
                  args: ["query"],
                  description: "Search",
                },
              ]
            : [],
        ]),
      ),
    }),
    buildWidget: async (req) =>
      req.componentCode.includes("Modal")
        ? {
            success: false,
            error:
              "The code didn't pass the widget checks; fix these and build again.",
            problems: ["line 3: <Modal> isn't allowed in a widget"],
          }
        : {
            success: true,
            widgetName: `draft:${req.name}`,
            package: `@ai-built/${req.name.toLowerCase()}`,
          },
    checkWidget: async ({ name }) => ({
      success: true,
      widgetName: name,
      componentName: "Hello",
      compile: { ok: true },
      problems: [],
      scorecard: { failed: [], passed: 9, notCheckable: 7 },
      configCode: CONFIG,
      previousConfigCode: null,
    }),
    compareConfigs,
    ...over,
  };
}

describe("tools and servers", () => {
  it("the Builder builds, the Checker checks; only build/place need approval", () => {
    assert.deepEqual(
      roleToolsFor("builder").map((t) => t.name),
      [
        "widget_guide",
        "build_widget",
        "place_widget",
        "read_widget",
        "list_providers",
        "list_dashboards",
        "bot_answers",
        "bot_results",
        "see_marked_spots",
      ],
    );
    assert.deepEqual(
      roleToolsFor("checker").map((t) => t.name),
      [
        "check_widget",
        "read_widget",
        "list_providers",
        "bot_answers",
        "bot_results",
      ],
    );
    assert.equal(serverForTool("build_widget"), ROLE_BUILD_SERVER);
    assert.equal(serverForTool("place_widget"), ROLE_BUILD_SERVER);
    for (const t of ["widget_guide", "check_widget", "read_widget"]) {
      assert.equal(serverForTool(t), ROLE_SERVER);
    }
  });

  it("other roles can't build or check", async () => {
    const r = await handleRoleTool(deps(), as("planner"), "build_widget", {});
    assert.equal(r.isError, true);
    const c = await handleRoleTool(deps(), as("builder"), "check_widget", {
      name: "x",
    });
    assert.equal(c.isError, true);
  });

  it("without the host's hooks, the tools say building isn't available", async () => {
    const d = deps({
      widgetGuide: undefined,
      buildWidget: undefined,
      checkWidget: undefined,
    });
    for (const [role, tool] of [
      ["builder", "widget_guide"],
      ["builder", "build_widget"],
      ["checker", "check_widget"],
    ]) {
      const r = await handleRoleTool(d, as(role), tool, { name: "X" });
      assert.match(r.text, /isn't available here/);
    }
  });
});

describe("widget_guide", () => {
  it("gives the rules and each provider's tool names", async () => {
    const r = await handleRoleTool(deps(), as("builder"), "widget_guide", {
      providers: ["gmail", "notion"],
    });
    assert.match(r.text, /# Rules/);
    assert.match(
      r.text,
      /Tools for gmail:\n- search_messages\(query\) — Search/,
    );
    assert.match(r.text, /Tools for notion: none known/);
  });

  it("live tools from the user's provider: exactly what each call takes, and its folders", async () => {
    const r = await handleRoleTool(
      deps({
        widgetGuide: async () => ({
          rules: "# Rules",
          tools: { filesystem: [{ name: "read_file", args: ["path"] }] },
          live: {
            filesystem: {
              provider: "My Files",
              tools: [
                {
                  name: "read_text_file",
                  description: "Read a file as text.\nMore.",
                  inputSchema: {
                    properties: { path: { type: "string" } },
                    required: ["path"],
                  },
                },
              ],
              notes: ["Folders My Files can use: /Users/me/Documents"],
            },
          },
        }),
      }),
      as("builder"),
      "widget_guide",
      { providers: ["filesystem"] },
    );
    assert.match(
      r.text,
      /Tools for filesystem \(live from the user's My Files[^\n]*\n- read_text_file\(path: string\) — Read a file as text\.\n/,
    );
    assert.match(r.text, /Folders My Files can use: \/Users\/me\/Documents/);
    assert.doesNotMatch(r.text, /read_file\(path\)/);
  });
});

describe("widget_guide — components and the caller (DASH-201)", () => {
  it("passes the components asked for and the caller's bot", async () => {
    let seen = null;
    await handleRoleTool(
      deps({
        widgetGuide: async (req) => {
          seen = req;
          return { rules: "# Rules", tools: {} };
        },
      }),
      as("builder"),
      "widget_guide",
      { providers: ["jira"], components: ["Tag", "AlertBanner"] },
    );
    assert.deepEqual(seen, {
      providers: ["jira"],
      components: ["Tag", "AlertBanner"],
      botId: "b_builder",
    });
  });

  it("offers components in its schema", () => {
    const tool = roleToolsFor("builder").find((t) => t.name === "widget_guide");
    assert.equal(tool.inputSchema.properties.components.type, "array");
    assert.match(tool.description, /build_widget refuses until this run has/);
  });

  it("build_widget passes the caller's bot, and hands back a refusal", async () => {
    let seen = null;
    const r = await handleRoleTool(
      deps({
        buildWidget: async (req) => {
          seen = req;
          return {
            success: false,
            needsGuide: true,
            error: "Read widget_guide first — this build hasn't yet.",
          };
        },
      }),
      as("builder"),
      "build_widget",
      { name: "Hello", componentCode: "c", configCode: "k" },
    );
    assert.equal(seen.botId, "b_builder");
    assert.equal(r.isError, true);
    assert.match(r.text, /Read widget_guide first/);
  });
});

describe("widget_guide — no rules", () => {
  it("refuses to let the Builder go on without the rules", async () => {
    const r = await handleRoleTool(
      deps({ widgetGuide: async () => ({ rules: null, tools: {} }) }),
      as("builder"),
      "widget_guide",
      {},
    );
    assert.equal(r.isError, true);
    assert.match(r.text, /don't build/);
  });
});

describe("build_widget", () => {
  // Phase 1b: build_widget writes a draft — nothing is installed until
  // the Checker passes it.
  it("writes a draft, installs nothing, and points to the Checker", async () => {
    const r = await handleRoleTool(deps(), as("builder"), "build_widget", {
      name: "Hello",
      componentCode: "export default function Hello() {}",
      configCode: CONFIG,
    });
    assert.equal(r.isError, false);
    assert.match(r.text, /Wrote draft:Hello — not installed/);
    assert.match(r.text, /check draft:Hello/);
    assert.match(r.text, /@ai-built\/hello/);
    assert.doesNotMatch(r.text, /Built and installed/);
  });

  it("hands back the problems to fix", async () => {
    const r = await handleRoleTool(deps(), as("builder"), "build_widget", {
      name: "Hello",
      componentCode: "<Modal/>",
      configCode: CONFIG,
    });
    assert.equal(r.isError, true);
    assert.match(r.text, /- line 3: <Modal> isn't allowed/);
  });

  it("tells the Builder what doesn't match the user's choices yet (held to your choices)", async () => {
    let seen = null;
    const r = await handleRoleTool(
      deps({
        buildWidget: async (req) => {
          seen = req;
          return {
            success: true,
            widgetName: "draft:Hello",
            choiceProblems: [
              {
                main: "It calls ha_delete_event, which changes things",
                chose: "only reads — it never changes anything",
              },
            ],
          };
        },
      }),
      as("builder"),
      "build_widget",
      { name: "Hello", componentCode: "c", configCode: "k" },
    );
    assert.equal(seen.role, "builder");
    assert.equal(r.isError, false);
    assert.match(
      r.text,
      /doesn't match what the user chose yet — change exactly these[\s\S]*- It calls ha_delete_event, which changes things — they chose: only reads/,
    );
  });

  it("passes update and provider through", async () => {
    let seen = null;
    await handleRoleTool(
      deps({
        buildWidget: async (req) => {
          seen = req;
          return { success: true, widgetName: "@ai-built/hello" };
        },
      }),
      as("builder"),
      "build_widget",
      {
        name: "Hello",
        componentCode: "c",
        configCode: "k",
        provider: "gmail",
        update: true,
      },
    );
    assert.equal(seen.update, true);
    assert.equal(seen.provider, "gmail");
  });
});

describe("check_widget", () => {
  it("all passing → VERDICT: PASSED", async () => {
    const r = await handleRoleTool(deps(), as("checker"), "check_widget", {
      name: "@ai-built/hello",
    });
    assert.match(r.text, /PASS compiles/);
    assert.match(r.text, /PASS code checks/);
    assert.match(
      r.text,
      /PASS acceptance checklist \(9 passed, 7 not checkable\)/,
    );
    assert.match(r.text, /VERDICT: PASSED/);
  });

  it("a compile error or a failed code check fails; scorecard misses are notes", async () => {
    const r = await handleRoleTool(
      deps({
        checkWidget: async ({ name }) => ({
          success: true,
          widgetName: name,
          compile: { ok: false, error: "Unexpected token" },
          problems: ["line 2: Bogus isn't a dash-react component"],
          scorecard: { failed: [{ item: "Has an empty state" }], passed: 5 },
          configCode: CONFIG,
          previousConfigCode: null,
        }),
      }),
      as("checker"),
      "check_widget",
      { name: "@ai-built/hello" },
    );
    assert.match(r.text, /FAIL doesn't compile: Unexpected token/);
    assert.match(r.text, /FAIL code checks:\n {2}- line 2: Bogus/);
    assert.match(
      r.text,
      /NOTE acceptance checklist: 5 passed, 1 to improve:\n {2}- Has an empty state/,
    );
    assert.match(r.text, /VERDICT: FAILED/);
  });

  it("a missed must-fix checklist item fails; the rest stay notes (Create build fixes 3)", async () => {
    const r = await handleRoleTool(
      deps({
        checkWidget: async ({ name }) => ({
          success: true,
          widgetName: name,
          compile: { ok: true },
          problems: [],
          scorecard: {
            failed: [
              {
                item: "Error state rendered when the provider call fails",
                mustFix: true,
              },
              { item: "Title uses SubHeading2", mustFix: false },
            ],
            passed: 7,
          },
          configCode: CONFIG,
          previousConfigCode: null,
        }),
      }),
      as("checker"),
      "check_widget",
      { name: "@ai-built/hello" },
    );
    assert.match(
      r.text,
      /FAIL acceptance checklist — must fix:\n {2}- Error state rendered/,
    );
    assert.match(
      r.text,
      /NOTE acceptance checklist: 7 passed, 1 to improve:\n {2}- Title uses SubHeading2/,
    );
    assert.doesNotMatch(r.text, /to improve:[\s\S]*Error state/);
    assert.match(r.text, /VERDICT: FAILED/);
  });

  it("a draft (the Widget Builder's unsaved code) comes with its code, so the Checker can judge it", async () => {
    const r = await handleRoleTool(
      deps({
        checkWidget: async ({ name }) => ({
          success: true,
          widgetName: name,
          componentName: "Hello",
          compile: { ok: true },
          problems: [],
          scorecard: { failed: [], passed: 9 },
          componentCode: "export default function Hello() { return null; }",
          configCode: CONFIG,
          previousConfigCode: null,
        }),
      }),
      as("checker"),
      "check_widget",
      { name: "draft:Hello" },
    );
    assert.match(r.text, /Code \(not installed yet\):/);
    assert.match(r.text, /export default function Hello\(\)/);
    // The code comes before the verdict line.
    assert.ok(
      r.text.indexOf("export default function Hello") <
        r.text.indexOf("VERDICT: PASSED"),
    );
  });

  it("an update that drops a setting or an event fails", async () => {
    const r = await handleRoleTool(
      deps({
        checkWidget: async ({ name }) => ({
          success: true,
          widgetName: name,
          compile: { ok: true },
          problems: [],
          scorecard: { failed: [], passed: 9 },
          configCode: `export default { type: "widget", userConfig: {}, events: [] };`,
          previousConfigCode: CONFIG,
        }),
      }),
      as("checker"),
      "check_widget",
      { name: "@ai-built/hello" },
    );
    assert.match(r.text, /FAIL config update would break:/);
    assert.match(r.text, /setting "title" was removed/);
    assert.match(r.text, /event "picked" is no longer published/);
    assert.match(r.text, /VERDICT: FAILED/);
  });
});

// Phase 1b: a draft is placed only once the Checker passed it — it's
// installed then, exactly as checked.
describe("place_widget with a draft", () => {
  const placeArgs = { dashboard: "Brief", widget: "draft:Hello" };
  it("a draft the Checker passed is installed, then placed", async () => {
    const seen = [];
    const r = await handleRoleTool(
      deps({
        installDraft: async ({ name }) => {
          seen.push(["install", name]);
          return { success: true, widgetName: "@ai-built/hello" };
        },
        placeWidget: async (req) => {
          seen.push(["place", req.widget]);
          return { component: "ai-built.hello.Hello", dashboardName: "Brief" };
        },
      }),
      as("builder"),
      "place_widget",
      placeArgs,
    );
    assert.equal(r.isError, false);
    assert.deepEqual(seen, [
      ["install", "draft:Hello"],
      ["place", "@ai-built/hello"],
    ]);
  });
  it("a draft that hasn't passed is refused, and nothing is placed", async () => {
    let placed = false;
    const r = await handleRoleTool(
      deps({
        installDraft: async () => ({
          success: false,
          error:
            "draft:Hello hasn't passed the Checker yet — ask the Checker to check draft:Hello.",
        }),
        placeWidget: async () => {
          placed = true;
          return {};
        },
      }),
      as("builder"),
      "place_widget",
      placeArgs,
    );
    assert.equal(r.isError, true);
    assert.match(r.text, /hasn't passed the Checker/);
    assert.equal(placed, false);
  });
  it("the tools say so", () => {
    const src = require("fs").readFileSync(
      require("path").join(__dirname, "roleTools.js"),
      "utf8",
    );
    assert.match(src, /build_widget[\s\S]{0,600}draft/);
    assert.match(src, /check_widget[\s\S]{0,400}draft:/);
    assert.match(src, /place_widget[\s\S]{0,800}draft:/);
  });
});
