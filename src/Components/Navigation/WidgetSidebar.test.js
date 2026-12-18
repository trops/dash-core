/**
 * WidgetSidebar.test.js
 *
 * Static regression check that every `widget.providers` iterator in
 * WidgetSidebar is routed through `getUserConfigurableProviders`.
 *
 * Background: a sparse providers array (`[{type:"x"}, null, {type:"y"}]`)
 * shipped with the @ai-built/pipeline package and crashed the entire
 * sidebar in production:
 *
 *     TypeError: Cannot read properties of null (reading 'type')
 *
 * The fix funneled every iterator through `getUserConfigurableProviders`
 * (already null-tolerant). A render-based test would require mocking
 * react-dnd, @headlessui, dash-react, ThemeContext, ComponentManager,
 * and the entire DragDropContext just to exercise three lines of
 * `forEach` / `map` / `some`. The actual null-tolerance logic is
 * locked in `utils/providerUtils.test.js`. What's worth pinning HERE
 * is that none of the iterators get refactored back to direct
 * `widget.providers.<iter>(...)` access — that's a textual property,
 * so a textual test is the right tool.
 *
 * If this test fails it means someone added a new direct-iteration
 * call site (or removed a route-through). Re-add the
 * `getUserConfigurableProviders(...)` wrapper before merging.
 */

import fs from "fs";
import path from "path";

const SOURCE = fs.readFileSync(
  path.join(__dirname, "WidgetSidebar.js"),
  "utf8",
);
// The sidebar's filters live in the shared widgetFilters.js (DASH-345):
// their providers iterations are checked there.
const FILTER_SOURCE = fs.readFileSync(
  path.join(__dirname, "widgetFilters.js"),
  "utf8",
);
// Its rows, groups and filter selects live in WidgetLibraryParts.js
// (DASH-331): the row's providers iteration is checked there.
const PARTS_SOURCE = fs.readFileSync(
  path.join(__dirname, "WidgetLibraryParts.js"),
  "utf8",
);

// widgetTitle is pure; stub the module's heavier imports so it loads.
jest.mock("react-dnd", () => ({ useDrag: () => [{}, null] }), {
  virtual: true,
});
jest.mock("../../ComponentManager", () => ({ ComponentManager: {} }));
// The built-in Dash widgets' module, without their render-time imports.
jest.mock("../../Widget", () => ({ Widget: ({ children }) => children }));
jest.mock("../Bots/useTeamBots", () => ({ useTeamBots: () => ({}) }));
jest.mock("../../hooks/useWidgetRegistryVersion", () => ({
  useWidgetRegistryVersion: () => 0,
}));
jest.mock("../../hooks/useRegistrySearch", () => ({
  useRegistrySearch: () => ({}),
}));
jest.mock("../Registry/RegistryAuthModal", () => ({
  RegistryAuthModal: () => null,
}));
jest.mock("../Settings/details/InstallProgressModal", () => ({
  InstallProgressModal: () => null,
}));

describe("WidgetSidebar — row titles (design audit)", () => {
  const { widgetTitle } = require("./WidgetSidebar");

  test("prefers displayName, then the widget's own name", () => {
    expect(widgetTitle("a.b.Foo", { displayName: "Inbox", name: "X" })).toBe(
      "Inbox",
    );
    expect(widgetTitle("a.b.Foo", { name: "Slack Feed" })).toBe("Slack Feed");
  });

  test('never titles a row with the model default "My Workspace"', () => {
    expect(
      widgetTitle("trops.composed.ComposedWidget3", { name: "My Workspace" }),
    ).toBe("Composed Widget 3");
    expect(widgetTitle("MCPServerStatus", {})).toBe("MCP Server Status");
  });

  test("uses theme tokens and dash-react controls, not palette classes", () => {
    expect(SOURCE).toMatch(/<SegmentedControl/);
    expect(SOURCE).not.toMatch(/text-\[\d+px\]/);
    expect(SOURCE).not.toMatch(/bg-white\/\d+/);
    expect(SOURCE).not.toMatch(/(bg|text)-(blue|emerald|amber|red)-\d+/);
  });
});

describe("WidgetSidebar — drafts stay out of the list", () => {
  const { sidebarWidgets } = require("./WidgetSidebar");

  test("lists widgets, not Widget Builder drafts", () => {
    const map = {
      "trops.algolia.AlgoliaRulesList": {
        type: "widget",
        _sourcePackage: "@trops/algolia",
      },
      "ai-built.draft-1782438308083-2ohecu.ComposedWidget6": {
        type: "widget",
        _sourcePackage: "@ai-built/draft-1782438308083-2ohecu",
      },
      "dash.layout.Grid": { type: "workspace" },
    };
    expect(sidebarWidgets(map).map((w) => w.key)).toEqual([
      "trops.algolia.AlgoliaRulesList",
    ]);
  });

  // DASH-319: the new Dash widgets are in the library's "Bots (built in)",
  // beside Bot activity and Bot results.
  test("every built-in Dash widget is listed under Bots (built in)", () => {
    const { registerBotWidgets } = require("../../Widgets/Bots");
    const map = {};
    registerBotWidgets({
      registerWidget: (config, key) => {
        map[key] = config;
      },
    });
    const listed = sidebarWidgets(map);
    expect(listed.map((w) => w.widget.displayName).sort()).toEqual([
      "Bot activity",
      "Bot results",
      "Job run",
      "Start a job",
      "Talk to a bot",
      "Team",
    ]);
    for (const { widget } of listed) {
      expect(widget.package).toBe("Bots (built in)");
    }
  });
});

describe("WidgetSidebar — provider iteration safety", () => {
  test("imports getUserConfigurableProviders", () => {
    expect(PARTS_SOURCE).toMatch(
      /import\s*\{\s*getUserConfigurableProviders\s*\}\s*from\s*["'][^"']*providerUtils["']/,
    );
  });

  test("no direct .forEach / .map / .some on widget.providers", () => {
    // Match any direct iteration on a `.providers` array:
    //   widget.providers.forEach(...)
    //   widget.providers.map(...)
    //   widget.providers.some(...)
    //   (widget.providers || []).forEach(...)   ← still wrong, throws on entry === null
    //
    // The negative cases are also matched and asserted to be zero.
    const directIter =
      /(?:widget\??\.providers|\(\s*widget\??\.providers\s*\|\|\s*\[\]\s*\))\s*\.\s*(?:forEach|map|some|filter|reduce)\s*\(/g;
    const matches =
      (SOURCE + FILTER_SOURCE + PARTS_SOURCE).match(directIter) || [];
    expect(matches).toEqual([]);
  });

  test("every providers iteration goes through getUserConfigurableProviders", () => {
    // Every call site we care about should look like:
    //   getUserConfigurableProviders(widget.providers).<iter>(...)
    //   getUserConfigurableProviders(widget?.providers).<iter>(...)
    // We expect at LEAST 3 such call sites (DraggableWidgetItem
    // chip render here; the Providers choices and the filter predicate in
    // the shared widgetFilters.js, DASH-345).
    const helperIter =
      /getUserConfigurableProviders\s*\(\s*widget\??\.providers\s*\)/g;
    const matches =
      (SOURCE + FILTER_SOURCE + PARTS_SOURCE).match(helperIter) || [];
    expect(matches.length).toBeGreaterThanOrEqual(3);
  });
});

// QA 2026-10-24: each Add list row repeated the widget's internal id.
// DASH-331: the row is the board's ListRow; its second line is the package,
// then what the old badges said (providers, events and handlers).
describe("WidgetSidebar — a row's second line", () => {
  const { widgetRowMeta } = require("./WidgetSidebar");

  test("is the package (@scope/package), not the widget key", () => {
    const meta = widgetRowMeta("trops.composed.ComposedWidget3", {});
    expect(meta).toBe("@trops/composed");
    expect(meta).not.toMatch(/ComposedWidget3/);
  });

  test("adds the providers it needs and its events and handlers", () => {
    expect(
      widgetRowMeta("trops.composed.ComposedWidget3", {
        providers: [{ type: "slack" }, null, { type: "github" }],
        events: ["a", "b"],
        eventHandlers: ["c"],
      }),
    ).toBe("@trops/composed · slack, github · 2 events, 1 handler");
  });
});
