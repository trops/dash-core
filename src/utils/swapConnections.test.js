import { connectionFit, swapConnections } from "./swapConnections";

const need = (type, more = {}) => ({
  type,
  providerClass: "mcp",
  required: true,
  ...more,
});
const have = (name, type) => ({ name, type, providerClass: "mcp" });
const appProviders = {
  Wood: have("Wood", "files"),
  Cal: have("Cal", "google-calendar"),
  Work: have("Work", "slack"),
};
const configs = {
  List: { providers: [need("files")] },
  Month: { providers: [need("google-calendar")] },
  Team: { providers: [need("notion")] },
};
const configOf = (it) => configs[it.component];
const list = { id: 1, component: "List", selectedProviders: { files: "Wood" } };
const month = {
  id: 2,
  component: "Month",
  selectedProviders: { "google-calendar": "Cal" },
};
const team = { id: 3, component: "Team" };
const ctx = { configOf, appProviders, providersLoaded: true };

test("the widget's own, and the others' that are set, on every page", () => {
  const workspace = {
    pages: [
      { id: "a", layout: [list] },
      { id: "b", layout: [month, team] },
    ],
  };
  expect(swapConnections({ workspace, item: list, ...ctx })).toEqual({
    same: [{ service: "files", name: "Wood" }],
    dashboard: [{ service: "google-calendar", name: "Cal" }],
  });
  expect(swapConnections({ workspace, item: null, ...ctx }).same).toEqual([]);
});

test("same, then the dashboard's, then the rest; what's missing", () => {
  const on = {
    same: [{ service: "files", name: "Wood" }],
    dashboard: [{ service: "google-calendar", name: "Cal" }],
  };
  const fit = (...needs) => connectionFit(needs, on, appProviders);
  expect(fit(need("files"))).toEqual({
    group: 1,
    uses: ["files"],
    missing: [],
  });
  expect(fit(need("google-calendar")).group).toBe(2);
  expect(fit(need("slack"))).toEqual({
    group: 3,
    uses: ["slack"],
    missing: [],
  });
  expect(fit(need("notion")).missing).toEqual(["notion"]);
  expect(fit(need("notion", { required: false })).missing).toEqual([]);
  expect(fit()).toEqual({ group: 3, uses: [], missing: [] });
});

test("a connection not set yet: the same service", () => {
  const on = { same: [{ service: "notion", name: null }], dashboard: [] };
  expect(connectionFit([need("notion")], on, appProviders).group).toBe(1);
});
