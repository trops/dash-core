import {
  followReplacedSince,
  itemAt,
  pickFor,
  pickOptions,
  swapFit,
  swapWidget,
  undoSwap,
  widgetLinks,
} from "./widgetSwap";
import { pruneDeadListenerReferences } from "./listenerResolution";

const CONFIGS = {
  "me.wood.Properties": {
    events: ["designChanged", "versionSaved"],
    eventHandlers: ["onProject", "onPart", "onDesign"],
  },
  "you.easy.Sizes": {
    events: ["designChanged", "versionSaved", "sizePicked"],
    eventHandlers: ["onProject", "onPart", "onDesign"],
  },
  "you.pick.Wood": {
    events: ["designChanged", "woodPicked"],
    eventHandlers: ["onProject", "onPart"],
  },
  "me.wood.Preview": { events: ["partSelected"], eventHandlers: ["onDesign"] },
  "me.wood.Lead": {
    events: ["designChanged", "versionSaved"],
    eventHandlers: ["onSaved"],
  },
  "me.wood.Projects": { events: ["opened"], eventHandlers: ["onSaved"] },
};
const configOf = (i) => (i && CONFIGS[i.component]) || null;
const w = (id, component, listeners = {}, more = {}) => ({
  id,
  component,
  componentName: component,
  uuid: `7-${component}-${id}`,
  type: "widget",
  parent: 1,
  listeners,
  ...more,
});
const PROPS = "me.wood.Properties[5]";
const dashboard = () => ({
  id: 7,
  pages: [
    {
      id: "p1",
      layout: [
        { id: 1, component: "LayoutGridContainer", grid: {}, parent: 0 },
        w(2, "me.wood.Projects", {
          onSaved: [`${PROPS}.versionSaved`, "me.wood.Lead[4].versionSaved"],
        }),
        w(3, "me.wood.Preview", { onDesign: [`${PROPS}.designChanged`] }),
        w(4, "me.wood.Lead", { onGone: [`${PROPS}.designChanged`] }),
        w(5, "me.wood.Properties", {
          onProject: ["me.wood.Projects[2].opened"],
          onPart: ["me.wood.Preview[3].partSelected"],
          onDesign: ["me.wood.Lead[4].designChanged"],
        }),
      ],
    },
    {
      id: "p2",
      layout: [
        w(9, "me.wood.Preview", { onDesign: [`${PROPS}.designChanged`] }),
      ],
    },
  ],
  sidebarLayout: [
    w(1, "me.wood.Projects", { onSaved: [`${PROPS}.versionSaved`] }),
  ],
});
const linksOf = (ws, bots) =>
  widgetLinks(ws, { place: "p1", item: itemAt(ws, "p1", 5), configOf, bots });
const swap = (ws, component, links = linksOf(ws)) =>
  swapWidget(ws, {
    place: "p1",
    id: 5,
    component,
    config: CONFIGS[component],
    links,
  });
const heard = (ws, place, id) => itemAt(ws, place, id).listeners;

describe("widgetLinks and swapFit", () => {
  test("one connection per event sent or listened for", () => {
    const links = linksOf(dashboard());
    expect(links.sends.map((s) => [s.event, s.to.length])).toEqual([
      ["versionSaved", 2],
      // Preview on both pages; the lead has no onGone, so that's not one.
      ["designChanged", 2],
    ]);
    expect(links.hears.map((h) => h.handler)).toEqual([
      "onProject",
      "onPart",
      "onDesign",
    ]);
    expect(links.total).toBe(5);
    expect(swapFit(links, CONFIGS["you.easy.Sizes"])).toEqual({
      kept: 5,
      total: 5,
      known: true,
    });
    expect(swapFit(links, CONFIGS["you.pick.Wood"]).kept).toBe(3);
    expect(swapFit(links, { providers: [] }).known).toBe(false);
  });

  test("a bot that starts on its event is a connection", () => {
    const bot = {
      name: "Triage",
      subscriptions: [{ eventType: `${PROPS}.versionSaved` }],
    };
    const links = linksOf(dashboard(), [bot]);
    expect(links.total).toBe(5);
    expect(links.sends[0].bots).toEqual([bot]);
  });
});

describe("swapWidget", () => {
  test("a full fit keeps every connection, on every page", () => {
    const ws = dashboard();
    const { workspace: next, record } = swap(ws, "you.easy.Sizes");
    const now = itemAt(next, "p1", 5);
    expect(now.component).toBe("you.easy.Sizes");
    expect(now.componentName).toBe("you.easy.Sizes");
    expect(now.listeners).toEqual(itemAt(ws, "p1", 5).listeners);
    expect(heard(next, "p1", 2).onSaved).toEqual([
      "you.easy.Sizes[5].versionSaved",
      "me.wood.Lead[4].versionSaved",
    ]);
    expect(heard(next, "p2", 9).onDesign).toEqual([
      "you.easy.Sizes[5].designChanged",
    ]);
    expect(heard(next, "sidebar", 1).onSaved).toEqual([
      "you.easy.Sizes[5].versionSaved",
    ]);
    expect(record).toMatchObject({ kept: 5, total: 5 });
    expect(record.lost).toEqual({ sends: [], hears: [] });
    // Loading it again drops nothing.
    expect(pruneDeadListenerReferences(JSON.parse(JSON.stringify(next)))).toBe(
      0,
    );
    // The one passed in is untouched.
    expect(ws).toEqual(dashboard());
  });

  test("what doesn't fit is dropped and listed", () => {
    const { workspace: next, record } = swap(dashboard(), "you.pick.Wood");
    expect(record.kept).toBe(3);
    expect(record.lost.sends.map((s) => s.event)).toEqual(["versionSaved"]);
    expect(record.lost.hears.map((h) => h.handler)).toEqual(["onDesign"]);
    expect(heard(next, "p1", 2).onSaved).toEqual([
      "me.wood.Lead[4].versionSaved",
    ]);
    expect(heard(next, "sidebar", 1)).toEqual({});
    expect(Object.keys(heard(next, "p1", 5))).toEqual(["onProject", "onPart"]);
  });

  test("the same widget with the same id on another page keeps its own", () => {
    const ws = dashboard();
    ws.pages[1].layout.push(w(5, "me.wood.Properties"));
    const { workspace: next } = swap(ws, "you.easy.Sizes");
    expect(heard(next, "p1", 3).onDesign).toEqual([
      "you.easy.Sizes[5].designChanged",
    ]);
    expect(heard(next, "p2", 9).onDesign).toEqual([`${PROPS}.designChanged`]);
  });

  test("settings the user set come along; the old widget's defaults don't", () => {
    const ws = dashboard();
    Object.assign(itemAt(ws, "p1", 5), {
      userPrefs: { title: "Properties", unit: "in" },
      userPrefsDefaults: { title: "Properties", unit: "mm" },
      userPrefsSet: ["unit"],
    });
    const { workspace: next } = swap(ws, "you.easy.Sizes");
    expect(itemAt(next, "p1", 5).userPrefs).toEqual({ unit: "in" });
  });

  test("with pages, the first page's old copy in layout is kept in step", () => {
    const ws = dashboard();
    ws.layout = ws.pages[0].layout;
    const { workspace: next } = swap(ws, "you.easy.Sizes");
    expect(next.layout).toEqual(next.pages[0].layout);
  });
});

test("the new widget has its own uuid (data file), and the cell's connections", () => {
  const ws = {
    ...dashboard(),
    selectedProviders: { "7-me.wood.Properties-5": { algolia: "Mine" } },
  };
  const { workspace, record } = swap(ws, "you.easy.Sizes");
  expect(itemAt(workspace, "p1", 5).uuid).toBe("7-you.easy.Sizes-5");
  expect(workspace.selectedProviders["7-you.easy.Sizes-5"]).toEqual({
    algolia: "Mine",
  });
  const back = undoSwap(workspace, record);
  expect(itemAt(back, "p1", 5).uuid).toBe("7-me.wood.Properties-5");
  expect(back.selectedProviders).toEqual(ws.selectedProviders);
});

describe("undoSwap", () => {
  test.each(["you.easy.Sizes", "you.pick.Wood"])("puts %s back", (to) => {
    const ws = dashboard();
    const { workspace, record } = swap(ws, to);
    const back = undoSwap(workspace, record);
    const sorted = (x) =>
      JSON.parse(
        JSON.stringify(x, (k, v) =>
          k === "onSaved" || k === "onDesign" ? [...v].sort() : v,
        ),
      );
    expect(sorted(back)).toEqual(sorted(ws));
  });

  test("leaves other edits, and takes off what was picked", () => {
    const start = swap(dashboard(), "you.pick.Wood");
    const lost = { send: start.record.lost.sends[0] };
    const option = pickOptions(
      start.workspace,
      start.record,
      lost,
      configOf,
    ).find((o) => o.event === "woodPicked");
    const { workspace, record } = pickFor(
      start.workspace,
      start.record,
      "send:versionSaved",
      option,
    );
    itemAt(workspace, "p1", 3).userPrefs = { title: "3D" };
    const back = undoSwap(workspace, record);
    expect(itemAt(back, "p1", 3).userPrefs).toEqual({ title: "3D" });
    expect(JSON.stringify(back)).not.toContain("you.pick.Wood");
    expect([...heard(back, "p1", 2).onSaved].sort()).toEqual([
      "me.wood.Lead[4].versionSaved",
      `${PROPS}.versionSaved`,
    ]);
  });

  test("nothing to undo once it's another widget", () => {
    const { workspace, record } = swap(dashboard(), "you.easy.Sizes");
    itemAt(workspace, "p1", 5).component = "x.y.Z";
    expect(undoSwap(workspace, record)).toBeNull();
  });
});

describe("picking something else", () => {
  test("an event: the new widget's own, or another widget that sends it", () => {
    const { workspace, record } = swap(dashboard(), "you.pick.Wood");
    const send = record.lost.sends[0];
    const options = pickOptions(workspace, record, { send }, configOf);
    expect(options.map((o) => o.value)).toEqual([
      "you.pick.Wood[5].designChanged",
      "you.pick.Wood[5].woodPicked",
      "me.wood.Lead[4].versionSaved",
    ]);
    const lead = pickFor(workspace, record, "k", options[2]);
    expect(heard(lead.workspace, "sidebar", 1).onSaved).toEqual([
      "me.wood.Lead[4].versionSaved",
    ]);
    // Projects listened to the lead already: Leave off keeps that.
    const off = pickFor(lead.workspace, lead.record, "k", null);
    expect(heard(off.workspace, "p1", 2).onSaved).toEqual([
      "me.wood.Lead[4].versionSaved",
    ]);
    expect(heard(off.workspace, "sidebar", 1)).toEqual({});
  });

  test("not one every listener has already", () => {
    const ws = dashboard();
    itemAt(ws, "sidebar", 1).listeners.onSaved.push(
      "me.wood.Lead[4].versionSaved",
    );
    const { workspace, record } = swap(ws, "you.pick.Wood");
    const send = record.lost.sends[0];
    expect(
      pickOptions(workspace, record, { send }, configOf).map((o) => o.value),
    ).toEqual([
      "you.pick.Wood[5].designChanged",
      "you.pick.Wood[5].woodPicked",
    ]);
  });

  test("a listener: one of the new widget's handlers, and changing it", () => {
    const { workspace, record } = swap(dashboard(), "you.pick.Wood");
    const hear = record.lost.hears[0];
    const options = pickOptions(workspace, record, { hear }, configOf);
    expect(options.map((o) => o.handler)).toEqual(["onProject", "onPart"]);
    const one = pickFor(workspace, record, "k", options[0]);
    expect(heard(one.workspace, "p1", 5).onProject).toEqual([
      "me.wood.Projects[2].opened",
      "me.wood.Lead[4].designChanged",
    ]);
    const two = pickFor(one.workspace, one.record, "k", options[1]);
    expect(heard(two.workspace, "p1", 5).onProject).toEqual([
      "me.wood.Projects[2].opened",
    ]);
    expect(two.record.chosen.k).toBe("handler:onPart");
  });
});

describe("followReplacedSince (Change, saved as a new widget)", () => {
  test("listeners on every page follow the widget in its cell", () => {
    const before = dashboard();
    const after = dashboard();
    Object.assign(itemAt(after, "p1", 5), { component: "you.pick.Wood" });
    const next = followReplacedSince(before, after);
    expect(heard(next, "p1", 3).onDesign).toEqual([
      "you.pick.Wood[5].designChanged",
    ]);
    expect(heard(next, "p2", 9).onDesign).toEqual([
      "you.pick.Wood[5].designChanged",
    ]);
    // It doesn't send this one: it stays, as a broken link to see.
    expect(heard(next, "sidebar", 1).onSaved).toEqual([
      "you.pick.Wood[5].versionSaved",
    ]);
  });

  test("the same object when nothing was replaced", () => {
    const ws = dashboard();
    const moved = { ...ws, pages: ws.pages.map((p) => ({ ...p })) };
    expect(followReplacedSince(ws, moved)).toBe(moved);
  });
});
