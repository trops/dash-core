/**
 * connectorIdentity.js — what a saved connection really is, whatever the
 * user named it (mcp-providers PRD, 2026-12-24): its connector's ID, who
 * makes it and where its code is. Worked out from its config; no network,
 * and nothing from its key or address fields but whether the address is a
 * known company's.
 */

// OWN: an address or script the user entered. It means nothing on another
// computer, so it's never published.
export const OWN = "own";
const OPEN_CONNECTOR = "@oomol-lab/open-connector";

const gh = (repo) => `https://github.com/${repo}`;
const community = (maker, source, notBy) => ({ maker, source, notBy });
const official = (maker, source) => ({ maker, source, official: true });
const mcpProject = (notBy, archived) =>
  community(
    "The Model Context Protocol project",
    gh(`modelcontextprotocol/servers${archived ? "-archived" : ""}`),
    notBy,
  );

// Checked on npm and GitHub, 2026-12-24. A package that isn't here is shown
// as Community with a link to its npm or PyPI page.
const PACKAGES = {
  "slack-mcp-server": community(
    "korotovsky",
    gh("korotovsky/slack-mcp-server"),
    "Slack",
  ),
  "@notionhq/notion-mcp-server": official(
    "Notion",
    gh("makenotion/notion-mcp-server"),
  ),
  "@heroku/mcp-server": official("Heroku", gh("heroku/heroku-mcp-server")),
  "firecrawl-mcp": official("Firecrawl", gh("firecrawl/firecrawl-mcp-server")),
  "mcp-linear": community("destiner", null, "Linear"),
  "gongio-mcp": community(
    "JustinBeckwith",
    gh("JustinBeckwith/gongio-mcp"),
    "Gong",
  ),
  "@gongrzhe/server-gmail-autoauth-mcp": community(
    "gongrzhe",
    gh("gongrzhe/server-gmail-autoauth-mcp"),
    "Google",
  ),
  "@cocal/google-calendar-mcp": community(
    "nspady",
    gh("nspady/google-calendar-mcp"),
    "Google",
  ),
  "@roychri/mcp-server-asana": community(
    "roychri",
    gh("roychri/mcp-server-asana"),
    "Asana",
  ),
  "@delorenj/mcp-server-trello": community(
    "delorenj",
    gh("delorenj/mcp-server-trello"),
    "Trello",
  ),
  "@dariuscodes/obsidian-cli-mcp": community(
    "dariuscodes",
    gh("DariusCorvus/obsidian-cli-mcp"),
    "Obsidian",
  ),
  "@modelcontextprotocol/server-github": mcpProject("GitHub", true),
  "@modelcontextprotocol/server-brave-search": mcpProject("Brave", true),
  "@modelcontextprotocol/server-google-maps": mcpProject("Google", true),
  "@modelcontextprotocol/server-everart": mcpProject("EverArt", true),
  "@modelcontextprotocol/server-postgres": mcpProject(null, true),
  "@modelcontextprotocol/server-filesystem": mcpProject(),
  "@modelcontextprotocol/server-memory": mcpProject(),
};

// Companies' own hosted servers (Settings › Connections' sign-in list,
// checked 2026-12-22).
const HOSTS = {
  "mcp.notion.com": "Notion",
  "mcp.linear.app": "Linear",
  "mcp.atlassian.com": "Atlassian",
  "mcp.stripe.com": "Stripe",
  "mcp.airtable.com": "Airtable",
  "mcp.canva.com": "Canva",
  "mcp.sentry.dev": "Sentry",
  "mcp.vercel.com": "Vercel",
  "mcp.supabase.com": "Supabase",
  "mcp.neon.tech": "Neon",
  "mcp.clickup.com": "ClickUp",
  "mcp.monday.com": "monday.com",
  "mcp.cloudflare.com": "Cloudflare",
  "netlify-mcp.netlify.app": "Netlify",
  "mcp.intercom.com": "Intercom",
  "mcp.webflow.com": "Webflow",
  "mcp.paypal.com": "PayPal",
  "mcp.squareup.com": "Square",
  "mcp.zapier.com": "Zapier",
  "huggingface.co": "Hugging Face",
  "mcp.tavily.com": "Tavily",
  "mcp.exa.ai": "Exa",
};

// Companies that give each customer an address of their own, all on domains
// only the company runs (Algolia's docs, 2026-12-28).
const DOMAINS = [[/\.algolia\.(com|net)$/, "Algolia"]];

/** The company whose address the user filled in, for a server that's all
 * address ("{{url}}"). Null when it isn't surely theirs. */
function companyOf(c, filledIn) {
  const [, field] = /^\{\{(\w+)\}\}$/.exec(c.url || "") || [];
  try {
    const url = new URL(filledIn[field]);
    const found = DOMAINS.find(([domain]) => domain.test(url.hostname));
    return url.protocol === "https:" && found ? found[1] : null;
  } catch {
    return null;
  }
}

// "@<username>/<name>", as the Dash registry names a package.
export const REGISTRY_ID = /^@[a-z0-9][\w.-]*\/[a-z0-9][a-z0-9-]*$/i;

const own = (runs) => ({
  id: OWN,
  label: "Custom",
  ...(runs ? { runs } : {}),
});
const base = (cmd) =>
  String(cmd || "")
    .split(/[\\/]/)
    .pop()
    .replace(/\.(cmd|exe)$/i, "");

/** The npm or PyPI package a runner command starts, without its version:
 * { name, npm, spec, flagged, rest }. spec has its version; flagged: a flag
 * named it, so the program to run comes first in rest. */
export function packageRun(command, args) {
  const runner = base(command);
  const npm = ["npx", "bunx", "pnpx"].includes(runner);
  if (!npm && !["uvx", "pipx"].includes(runner)) return null;
  // Only what comes right after flags Dash knows: past any other flag it
  // could be that flag's value (a key), never to be shown or published.
  const list = (args || []).map(String);
  let i = 0;
  while (["-y", "--yes", "-q", "--quiet", "run"].includes(list[i])) i += 1;
  const flagged = ["-p", "--package", "--from", "--spec"].includes(list[i]);
  if (flagged) i += 1;
  const spec = list[i];
  // A path, a git address or a placeholder isn't a published package.
  const m = /^((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*)(?:(?:@|==).*)?$/i.exec(
    spec || "",
  );
  return m
    ? { name: m[1].toLowerCase(), npm, spec, flagged, rest: list.slice(i + 1) }
    : null;
}

/**
 * What the user's own server runs, to tell it by (never what it's matched or
 * published by): the package its script is in, else the script's folder and
 * name. Only the script itself, right after the program that runs it: any
 * other argument could be a key.
 */
function scriptRun(command, args) {
  if (!/^(node|bun|deno|python3?|tsx)$/i.test(base(command))) return null;
  const script = String((args || [])[0] || "");
  if (!/\.(js|mjs|cjs|ts|py)$/i.test(script) || /[{}]/.test(script))
    return null;
  const parts = script.split(/[\\/]/).filter(Boolean);
  const at = parts.lastIndexOf("node_modules") + 1;
  if (at && parts[at + 1]) {
    return parts[at].startsWith("@")
      ? `${parts[at]}/${parts[at + 1]}`
      : parts[at];
  }
  return parts.slice(-2).join("/");
}

function hostOf(url) {
  // A placeholder anywhere in the host is the user's own address.
  const m = /^https:\/\/([^/?#{}@]+)(?:[/?#]|$)/i.exec(String(url || ""));
  return m ? m[1].toLowerCase() : null;
}

/**
 * @param {object} p  a saved provider ({ type, providerClass, mcpConfig })
 * @param {object} [filledIn]  what the user filled in, by field
 * @returns {null | { id: string, label: "Official"|"Community"|"Custom"|
 *   "Built into Dash"|"Through Claude", maker?: string, notBy?: string,
 *   source?: string, published?: string, runs?: string }}  runs: what the
 *   user's own server is, for showing. null: a key or a live data connection
 */
export function connectorOf(p, filledIn) {
  const c = p && p.mcpConfig;
  if (!c || !["mcp", "connector"].includes(p.providerClass)) return null;
  const is = whatItIs(p, c, filledIn);
  // The user's own, gone out with a widget of theirs: it's also that one.
  return typeof c.publishedId === "string" && REGISTRY_ID.test(c.publishedId)
    ? { ...is, published: c.publishedId.toLowerCase() }
    : is;
}

function whatItIs(p, c, filledIn) {
  if (p.providerClass === "connector") {
    const name = String(c.server || "")
      .replace(/^claude\.ai\s+/i, "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    return { id: `claude/${name}`, label: "Through Claude" };
  }
  // Published by someone, and added here from what they published.
  if (typeof c.registryId === "string" && REGISTRY_ID.test(c.registryId)) {
    return {
      id: c.registryId.toLowerCase(),
      label: "Community",
      maker: c.registryId.slice(1).split("/")[0],
    };
  }
  if (c.transport === "openconnector") {
    return {
      id: `${OPEN_CONNECTOR}/${c.service}`,
      label: "Community",
      maker: "OOMOL Lab",
      source: gh("oomol-lab/open-connector"),
    };
  }
  if (c.transport === "in_process") {
    return { id: `@trops/dash-core/${p.type}`, label: "Built into Dash" };
  }
  if (c.url) {
    const host = hostOf(c.url);
    if (host && HOSTS[host]) {
      return { id: host, label: "Official", maker: HOSTS[host] };
    }
    // From the public MCP list: anyone can add the same one.
    if (host && c.publicId) return { id: host, label: "Community" };
    // Still theirs alone (its address is), so it's matched as their own.
    const maker = companyOf(c, filledIn);
    return maker ? { id: OWN, label: "Official", maker } : own(host);
  }
  if ((c.args || []).some((a) => String(a).includes("{{MCP_DIR}}"))) {
    return { id: `@trops/dash-core/${p.type}`, label: "Built into Dash" };
  }
  const run = packageRun(c.command, c.args);
  if (!run) return own(scriptRun(c.command, c.args));
  const known = PACKAGES[run.name] || {};
  const page = run.npm
    ? `https://www.npmjs.com/package/${run.name}`
    : `https://pypi.org/project/${run.name}/`;
  return {
    id: run.name,
    label: known.official ? "Official" : "Community",
    ...(known.maker ? { maker: known.maker } : {}),
    ...(known.notBy ? { notBy: known.notBy } : {}),
    source: known.source || page,
  };
}

/** Whether anyone's Dash can set this connection up, as far as it's known. */
export function isKnownConnector(
  id,
  { providers = [], openConnector = [] } = {},
) {
  if (PACKAGES[id] || HOSTS[id] || id.startsWith("@trops/dash-core/")) {
    return true;
  }
  // Without that list there's nothing to check the name against.
  if (id.startsWith(`${OPEN_CONNECTOR}/`)) {
    const service = id.slice(OPEN_CONNECTOR.length + 1);
    return !openConnector.length || openConnector.includes(service);
  }
  return providers.some((p) => p && p.connector && p.connector.id === id);
}

/** What a widget's config calls a connection (`connections`), or null. */
export const nameInConfig = ({ connector, type }) =>
  connector ? (connector.id === OWN ? `own/${type}` : connector.id) : null;
