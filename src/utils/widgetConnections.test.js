import {
  connectionName,
  declaredProviders,
  needFor,
  serviceOfConnection,
} from "./widgetConnections";
import { canUseProvider, neededKind } from "./providerUtils";
import {
  getAllProviderBindings,
  resolveProviderName,
} from "./providerResolution";

const SLACK = "slack-mcp-server";
const conn = (name, type, id, more = {}) => ({
  name,
  type,
  providerClass: "mcp",
  connector: { id },
  ...more,
});
const map = (...list) => Object.fromEntries(list.map((p) => [p.name, p]));
const pick = (need, providers, more = {}) =>
  resolveProviderName({
    providerType: need.type,
    need,
    widgetId: "w1",
    appProviders: map(...providers),
    ...more,
  });

test.each([
  ["slack-mcp-server", "slack"],
  ["@modelcontextprotocol/server-filesystem", "filesystem"],
  ["@modelcontextprotocol/server-brave-search", "brave-search"],
  ["@notionhq/notion-mcp-server", "notion"],
  ["@cocal/google-calendar-mcp", "google-calendar"],
  ["@gongrzhe/server-gmail-autoauth-mcp", "gmail"],
  ["@roychri/mcp-server-asana", "asana"],
  ["@delorenj/mcp-server-trello", "trello"],
  ["gongio-mcp", "gong"],
  ["mcp-linear", "linear"],
  ["mcp.linear.app", "linear"],
  ["mcp.atlassian.com", "atlassian"],
  ["huggingface.co", "huggingface"],
  ["@oomol-lab/open-connector/algolia", "algolia"],
  ["@trops/dash-core/web-fetch", "web-fetch"],
  ["own/home-assistant", "home-assistant"],
])("%s is for %s", (id, service) => {
  expect(serviceOfConnection(id)).toBe(service);
});

describe("declaredProviders", () => {
  it("leaves a config that names nothing as it is", () => {
    const providers = [{ type: "slack", providerClass: "mcp" }];
    expect(declaredProviders({ providers })).toBe(providers);
    expect(declaredProviders({})).toEqual([]);
  });

  it("keeps a named one by service, in place of an older entry", () => {
    const out = declaredProviders({
      providers: [{ type: "slack" }, { type: "algolia" }],
      connections: [{ id: SLACK, required: false }],
    });
    expect(out.map((p) => p.type)).toEqual(["algolia", "slack"]);
    expect(out[1]).toMatchObject({ named: SLACK, required: false });
    // Read again, what's known about each stays.
    const known = out.map((p) => ({ ...p, tools: ["x"] }));
    expect(
      declaredProviders({ providers: known, connections: [{ id: SLACK }] }),
    ).toBe(known);
  });

  it("gives the same connection a row for each time it's listed", () => {
    const out = declaredProviders({
      connections: [
        { id: SLACK, name: "Work" },
        { id: SLACK, name: "Personal" },
        { id: SLACK },
      ],
    });
    expect(out.map((p) => connectionName(p.type))).toEqual([
      "slack · Work",
      "slack · Personal",
      "slack · 3",
    ]);
    expect(out.every((p) => p.ask)).toBe(true);
    expect(needFor(out, SLACK, "Personal").type).toBe(`${SLACK}#Personal`);
  });
});

describe("which connection fits", () => {
  it("File List: a key in its config, tools in its code", () => {
    const declared = { type: "filesystem", providerClass: "credential" };
    const mine = conn(
      "Files",
      "filesystem",
      "@modelcontextprotocol/server-filesystem",
    );
    expect(canUseProvider(declared, mine)).toBe(false);
    const need = { ...declared, usesTools: true };
    expect(canUseProvider(need, mine)).toBe(true);
    expect(neededKind(need)).not.toMatch(/key/);
    expect(pick(need, [mine])).toBe("Files");
  });

  it("the one it names, whatever service it was saved under", () => {
    const [need] = declaredProviders({ connections: [{ id: SLACK }] });
    expect(canUseProvider(need, conn("A", "chat", SLACK))).toBe(true);
    expect(canUseProvider(need, conn("B", "slack", "mcp.slack.com"))).toBe(
      false,
    );
    expect(
      canUseProvider(need, { type: "slack", providerClass: "credential" }),
    ).toBe(false);
  });
});

describe("which connection is used", () => {
  const [open] = declaredProviders({
    connections: [{ id: "@oomol-lab/open-connector/algolia" }],
  });
  const [hosted] = declaredProviders({
    connections: [{ id: "algolia-mcp" }],
  });
  const a = conn("A", "algolia", "@oomol-lab/open-connector/algolia");
  const b = conn("B", "algolia", "algolia-mcp", { isDefaultForType: true });

  it("two widgets naming different Algolia connections each get their own", () => {
    expect(pick(open, [a, b])).toBe("A");
    expect(pick(hosted, [a, b])).toBe("B");
    // The dashboard's isn't the one it names.
    const workspace = { serviceAccounts: { algolia: "B" } };
    expect(pick(open, [a, b], { workspace })).toBe("A");
  });

  it("asks when several fit, and never picks a key by itself", () => {
    expect(pick(open, [a, { ...a, name: "A2" }])).toBeNull();
    const key = { name: "K", type: "x", providerClass: "credential" };
    expect(pick({ type: "x", providerClass: "credential" }, [key])).toBeNull();
    expect(pick(open, [a], { automatic: false })).toBeNull();
  });

  it("an own server only when its service or tools say so", () => {
    const [need] = declaredProviders({ connections: [{ id: "own/home" }] });
    const mine = conn("Lab", "lab", "own");
    expect(pick(need, [mine])).toBeNull();
    expect(
      pick({ ...need, tools: ["on"] }, [{ ...mine, toolNames: ["on"] }]),
    ).toBe("Lab");
    expect(pick(need, [{ ...mine, type: "home" }])).toBe("Lab");
  });

  it("two accounts of one connection are each the user's to set", () => {
    const config = {
      connections: [
        { id: SLACK, name: "Work" },
        { id: SLACK, name: "Personal" },
      ],
    };
    const rows = (selectedProviders) =>
      getAllProviderBindings({
        workspace: {
          id: 1,
          serviceAccounts: { slack: "Office" },
          layout: [
            {
              id: "w1",
              uuidString: "w1",
              dashboardId: 1,
              component: "x.y.Inbox",

              selectedProviders,
            },
          ],
        },
        appProviders: map(
          conn("Office", "slack", SLACK, { isDefaultForType: true }),
        ),
        getWidgetRequirements: () => declaredProviders(config),
      });
    expect(rows({}).map((r) => [r.service, r.resolvedProviderName])).toEqual([
      ["slack", null],
      ["slack", null],
    ]);
    expect(
      rows({ [`${SLACK}#Work`]: "Office" }).map((r) => r.resolvedProviderName),
    ).toEqual(["Office", null]);
  });
});
