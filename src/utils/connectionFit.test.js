import {
  appFor,
  connectionOption,
  fitOf,
  toolsOff,
  whatItIs,
} from "./connectionFit";
import { canUseProvider } from "./providerUtils";
import { withNeeds, loadWidgetNeeds } from "./widgetNeeds";

const OC = "@oomol-lab/open-connector/algolia";
const need = { type: "algolia", tools: ["list_indices"], connector: OC };
const api = (more) => ({
  name: "API",
  type: "algolia",
  providerClass: "mcp",
  connector: { id: OC },
  toolNames: ["list_indices", "search"],
  allowedTools: null,
  ...more,
});

describe("fitOf", () => {
  test("has the connector and the tool", () => {
    expect(fitOf(need, api())).toBe("yes");
  });
  test("the same tool on another connector doesn't fit", () => {
    const other = api({ connector: { id: "algolia-mcp" } });
    expect(fitOf(need, other)).toBe("no");
    expect(canUseProvider(need, other)).toBe(false);
  });
  test("turned off: offered, and says which", () => {
    const off = api({ allowedTools: ["search"] });
    expect(fitOf(need, off)).toBe("off");
    expect(toolsOff(need, off)).toEqual(["list_indices"]);
    expect(canUseProvider(need, off)).toBe(true);
    expect(connectionOption(need, off)).toEqual({
      value: "API",
      label: "API",
      description: "A tool this widget needs is turned off",
      muted: true,
    });
  });
  test("a tool it doesn't have, on or off, by exact name", () => {
    const names = ["algolia_list_indices"];
    expect(fitOf(need, api({ toolNames: names }))).toBe("no");
    expect(fitOf(need, api({ toolNames: names, allowedTools: names }))).toBe(
      "no",
    );
  });
  test("what isn't known never rules one out", () => {
    expect(fitOf({ type: "algolia" }, api())).toBe("yes");
    expect(fitOf(need, { type: "algolia" })).toBe("yes");
    expect(fitOf(need, api({ toolNames: null }))).toBe("yes");
  });
});

test("what each connection is shows under its name, the user's own too", () => {
  const is = (connector) => whatItIs({ name: "Mine", connector });
  expect(is({ id: OC })).toBe(OC);
  expect(is({ id: "own", runs: "@x/files" })).toBe("Custom · @x/files");
  expect(is({ id: "own" })).toBe("Custom");
  expect(is({ id: "own", label: "Official", maker: "Algolia" })).toBe(
    "Official · Algolia",
  );
  expect(is(null)).toBeNull();
});

test("the connect window for a connector", () => {
  const how = {
    packageOf: (c) => c.pkg,
    hostOf: (c) => c.host,
    needsSetup: () => false,
  };
  const algolia = { service: "algolia", api: {}, mcp: null };
  const slack = { service: "slack", mcp: { mcpConfig: { pkg: "slack-mcp" } } };
  const apps = [algolia, slack];
  expect(appFor(OC, apps, how)).toEqual({ app: algolia, via: "api" });
  expect(appFor("slack-mcp", apps, how)).toEqual({ app: slack, via: "mcp" });
  expect(appFor("own", apps, how)).toBeNull();
  expect(appFor("other", apps, how)).toBeNull();
});

test("a widget's needs go on its declared providers, and off again", async () => {
  const map = { "me.a.B": { providers: [{ type: "algolia" }] } };
  const { tools, connector } = need;
  window.mainApi = {
    widgets: {
      connectionNeeds: async () => ({
        "me.a.B": { algolia: { tools, connector } },
      }),
    },
  };
  await loadWidgetNeeds(() => map);
  expect(map["me.a.B"].providers).toEqual([need]);
  expect(withNeeds("me.a.B", [{ type: "algolia" }])).toEqual([need]);
  window.mainApi.widgets.connectionNeeds = async () => ({});
  await loadWidgetNeeds(() => map);
  expect(map["me.a.B"].providers).toEqual([{ type: "algolia" }]);
  delete window.mainApi;
});

describe("a connection of the user's own", () => {
  const own = (type, more) => ({
    type,
    providerClass: "mcp",
    connector: { id: "own", ...more },
  });
  const orders = { type: "orders", service: "orders", named: "own/orders" };

  it("is also the one that was published from it", () => {
    const need = { ...orders, connector: "@trops/orders" };
    expect(fitOf(need, own("orders"))).toBe("no");
    expect(fitOf(need, own("orders", { published: "@trops/orders" }))).not.toBe(
      "no",
    );
  });
});
