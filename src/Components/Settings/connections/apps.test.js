/**
 * apps — every known server is on the page once, and says how it connects.
 */
import {
  appsFrom,
  byWays,
  fieldsOf,
  howOf,
  isOfficial,
  madeBy,
  notConnected,
  notListed,
} from "./apps";
import builtIn from "../../../../electron/mcp/mcpServerCatalog.json";
import known from "../../../../electron/mcp/knownExternalMcpServers.json";

const api = (service, name) => ({
  id: `connector-${service}`,
  name: `${name} (Connector)`,
  mcpConfig: { transport: "openconnector", service },
  credentialSchema: { apiKey: { displayName: "API key", required: true } },
});
const catalog = [
  ...(builtIn.servers || builtIn.catalog || builtIn),
  api("notion", "Notion"),
  api("jira", "Jira"),
];
const external = known.servers || known;
const apps = appsFrom(catalog, external);
const get = (service) => apps.find((a) => a.service === service);
const how = (service) => howOf(get(service).mcp || get(service).api);

it("lists each app once, with nothing from Dash's own lists left out", () => {
  const services = apps.map((a) => a.service);
  expect(new Set(services).size).toBe(services.length);
  const ids = [...catalog, ...external].map(
    (s) => s.mcpConfig.service || s.id.replace(/-/g, "_"),
  );
  expect(ids.filter((id) => !services.includes(id))).toEqual([]);
});

it("an app with an MCP server and an API has both", () => {
  expect(get("notion")).toMatchObject({
    name: "Notion",
    mcp: { type: "notion", mcpConfig: { auth: "oauth" } },
    api: { type: "notion", mcpConfig: { transport: "openconnector" } },
  });
  expect(get("jira").mcp).toBeNull();
  expect(get("canva").api).toBeNull();
});

it("says how each connects", () => {
  expect(how("notion")).toBe("Sign in");
  expect(how("github")).toBe("Needs a key");
  expect(how("home_assistant")).toBe("Your URL and key");
  expect(how("algolia")).toBe("Your URL and key");
  expect(how("postgres")).toBe("Connection string");
  expect(how("filesystem")).toBe("On your Mac");
  expect(how("web_fetch")).toBe("No key");
  expect(how("exa")).toBe("No key");
});

it("Atlassian is its newer server: v1 stops 2027-03-01", () => {
  expect(get("atlassian").mcp.mcpConfig.url).toBe(
    "https://mcp.atlassian.com/v2/mcp",
  );
});

it("asks only for what's needed", () => {
  expect(fieldsOf(get("slack").mcp).map((f) => [f.label, f.required])).toEqual([
    ["Your Slack bot token", true],
  ]);
  expect(fieldsOf(get("web_fetch").mcp)).toEqual([]);
});

it("the company's own server takes the place of the old one", () => {
  for (const id of ["notion", "linear", "supabase", "neon", "tavily"]) {
    expect([id, how(id)]).toEqual([id, "Sign in"]);
  }
  expect(get("fetch")).toBeUndefined();
});

it("leaves out public servers Dash's own list has", () => {
  const server = (id, mcpConfig) => ({ id, mcpConfig });
  const left = notListed(
    [
      server("com.atlassian/v2", { url: "https://mcp.atlassian.com/v2/mcp" }),
      server("trello", { args: ["-y", "@delorenj/mcp-server-trello@1.8.1"] }),
      server("git", { args: ["mcp-server-git==2026.1.1"] }),
      server("other", { args: ["-y", "someone-notes@1.0.0"] }),
      server("site", { url: "https://notes.example.com/mcp" }),
    ],
    apps,
  );
  expect(left.map((s) => s.id)).toEqual(["other", "site"]);
});

it("a bot is offered only apps with no connection yet", () => {
  const left = notConnected(apps, { Files: { type: "filesystem" } });
  expect(left).toHaveLength(apps.length - 1);
  const names = left.map((a) => a.name);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  expect(
    notConnected(apps, { S: { type: "slack" } }, " sla").map((a) => a.name),
  ).toEqual([]);
});

it("runs A to Z, and each switch turned on narrows it", () => {
  const names = apps.map((a) => a.name);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  expect(byWays(apps, [])).toEqual(apps);
  expect(byWays(apps, ["MCP", "API"]).map((a) => a.name)).toEqual(["Notion"]);
  expect(byWays(apps, ["API"]).map((a) => a.name)).toEqual(["Jira", "Notion"]);
  expect(byWays(apps, ["No key"]).map((a) => a.name)).toContain("Memory");
});

it("says who makes it only when that's sure", () => {
  expect(madeBy(get("notion").mcp)).toBe("Official");
  expect(madeBy(get("notion").api)).toBe("Community");
  expect(madeBy(get("github").mcp)).toBe("Community");
  // An address the user fills in could be anyone's.
  expect(madeBy(get("algolia").mcp)).toBeNull();
  expect(isOfficial(get("atlassian"))).toBe(true);
  expect(isOfficial(get("slack"))).toBe(false);
});

it("Official shows only the companies' own, whichever way is on with it", () => {
  const names = byWays(apps, ["Official"]).map((a) => a.name);
  expect(names).toEqual(expect.arrayContaining(["Atlassian", "Notion"]));
  expect(names).not.toContain("GitHub");
  expect(byWays(apps, ["Official", "Sign in"]).length).toBeGreaterThan(15);
  // Notion's API goes through OpenConnector.
  expect(byWays(apps, ["Official", "API"])).toEqual([]);
});
