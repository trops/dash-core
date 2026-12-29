/**
 * apps.js — how each app looks on Settings › Connections: its logo on its
 * brand colour, its category and what a bot can work with there. Logos are
 * from Simple Icons (CC0).
 */
import { OWN, connectorOf } from "../../../utils/connectorIdentity";
import logos from "./logos.json";

const INFO = {
  github: ["Code", "Issues, pull requests, code"],
  slack: ["Chat", "Channels, messages, threads"],
  notion: ["Docs", "Pages and databases"],
  linear: ["Work", "Issues, cycles, projects"],
  stripe: ["Business", "Payments, customers, invoices"],
  figma: ["Design", "Files, comments, components"],
  home_assistant: ["Home", "Lights, sensors, scenes"],
  todoist: ["Work", "Tasks and projects"],
  openai: ["Data", "Models, images, embeddings"],
  supabase: ["Data", "Projects, tables, queries"],
  vercel: ["Code", "Deployments and domains"],
  shopify: ["Business", "Products and orders"],
  cloudflare: ["Code", "DNS, workers, zones"],
  airtable: ["Data", "Bases and records"],
  telegram: ["Chat", "Send and read messages"],
  gitlab: ["Code", "Merge requests, pipelines"],
  confluence: ["Docs", "Spaces and pages"],
  asana: ["Work", "Tasks, projects, teams"],
  datadog: ["Code", "Monitors, logs, metrics"],
  clickup: ["Work", "Tasks, lists, docs"],
  algolia: ["Data", "Indexes, records, search"],
  posthog: ["Data", "Events, funnels, flags"],
  mailchimp: ["Business", "Audiences and campaigns"],
  calendly: ["Work", "Bookings and event types"],
  zendesk: ["Business", "Tickets and customers"],
  typeform: ["Business", "Forms and responses"],
  netlify: ["Code", "Sites and deploys"],
  circleci: ["Code", "Pipelines and jobs"],
  pagerduty: ["Code", "Incidents and on-call"],
  resend: ["Chat", "Send email"],
  brave_search: ["Data", "Search the web"],
  monday: ["Work", "Boards and items"],
  n8n: ["Code", "Workflows and runs"],
  sendgrid: ["Chat", "Send email"],
  exa: ["Data", "Search the web"],
  tavily: ["Data", "Search the web"],
  firecrawl: ["Data", "Read web pages"],
  serpapi: ["Data", "Search results"],
  hackernews: ["Data", "Top stories, comments, people"],
  jira: ["Work", "Issues, projects, boards"],
  atlassian: ["Work", "Jira issues, Confluence pages"],
  canva: ["Design", "Designs and brand kits"],
  sentry: ["Code", "Errors and releases"],
  intercom: ["Chat", "Customer conversations"],
  webflow: ["Design", "Sites and content"],
  paypal: ["Business", "Payments and invoices"],
  square: ["Business", "Orders and catalog"],
  zapier: ["Work", "Actions in other apps"],
  huggingface: ["Data", "Models and datasets"],
  postgres: ["Data", "Tables and queries"],
  gong: ["Business", "Calls, transcripts, summaries"],
  filesystem: ["Data", "Files on your Mac"],
  web_fetch: ["Data", "Read web pages and images"],
  memory: ["Data", "Remember things between runs"],
  google_drive: ["Docs", "Files and folders"],
  gmail: ["Chat", "Read and send email"],
  google_calendar: ["Work", "Events and calendars"],
  salesforce: ["Business", "Records and reports"],
  git: ["Code", "Commits, branches, diffs"],
  trello: ["Work", "Boards and cards"],
  heroku: ["Code", "Apps and deploys"],
  puppeteer: ["Code", "Control a web browser"],
  everart: ["Design", "Make images"],
  neon: ["Data", "Postgres databases"],
};

const http = (url, more) => ({ transport: "streamable_http", url, ...more });

// Companies' own MCP servers you sign in to in the browser: each lets Dash
// register itself, so no key or client id is needed (checked 2026-12-22).
const SIGN_IN = [
  ["notion", "Notion", "https://mcp.notion.com/mcp"],
  ["linear", "Linear", "https://mcp.linear.app/mcp"],
  ["atlassian", "Atlassian", "https://mcp.atlassian.com/v2/mcp"],
  ["stripe", "Stripe", "https://mcp.stripe.com"],
  ["airtable", "Airtable", "https://mcp.airtable.com/mcp"],
  ["canva", "Canva", "https://mcp.canva.com/mcp"],
  ["sentry", "Sentry", "https://mcp.sentry.dev/mcp"],
  ["vercel", "Vercel", "https://mcp.vercel.com"],
  ["supabase", "Supabase", "https://mcp.supabase.com/mcp"],
  ["neon", "Neon", "https://mcp.neon.tech/mcp"],
  ["clickup", "ClickUp", "https://mcp.clickup.com/mcp"],
  ["monday", "monday.com", "https://mcp.monday.com/mcp"],
  ["cloudflare", "Cloudflare", "https://mcp.cloudflare.com/mcp"],
  ["netlify", "Netlify", "https://netlify-mcp.netlify.app/mcp"],
  ["intercom", "Intercom", "https://mcp.intercom.com/mcp"],
  ["webflow", "Webflow", "https://mcp.webflow.com/mcp"],
  ["paypal", "PayPal", "https://mcp.paypal.com/mcp"],
  ["square", "Square", "https://mcp.squareup.com/mcp"],
  ["zapier", "Zapier", "https://mcp.zapier.com/api/mcp/mcp"],
  ["huggingface", "Hugging Face", "https://huggingface.co/mcp?login"],
  ["tavily", "Tavily", "https://mcp.tavily.com/mcp"],
];

// Other servers that aren't in Dash's catalog files.
const HOSTED = [
  {
    id: "home_assistant",
    name: "Home Assistant",
    mcpConfig: http("{{address}}/api/mcp", {
      headerTemplate: { Authorization: "Bearer {{token}}" },
    }),
    credentialSchema: {
      address: {
        displayName: "Your Home Assistant address",
        placeholder: "http://homeassistant.local:8123",
        required: true,
      },
      token: { displayName: "Your key", required: true, secret: true },
    },
  },
  { id: "exa", name: "Exa", mcpConfig: http("https://mcp.exa.ai/mcp") },
];

// What a field is called in the connect window, where the catalog's own
// name isn't plain.
const FIELD_NAMES = {
  "slack.xoxbToken": "Your Slack bot token",
  "algolia.url": "Your Algolia server URL",
  "algolia.apiKey": "Your key",
  "postgres.connectionString": "Your connection string",
  "redis.redisUrl": "Your connection string",
  "filesystem.allowedPaths": "The folder bots can use",
};

// Where to make a key, when the app's own help doesn't give a link.
const KEY_PAGES = {
  github: "https://github.com/settings/personal-access-tokens/new",
  slack: "https://api.slack.com/apps",
  linear: "https://linear.app/settings/account/security",
  todoist: "https://app.todoist.com/app/settings/integrations/developer",
  notion: "https://www.notion.so/profile/integrations",
  gitlab: "https://gitlab.com/-/user_settings/personal_access_tokens",
  clickup: "https://app.clickup.com/settings/apps",
  exa: "https://dashboard.exa.ai/api-keys",
  tavily: "https://app.tavily.com",
};

const TILE_COLORS = ["#e4572e", "#2e86ab", "#7b5ea7", "#3a9d6e", "#c2417c"];

export const slug = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/^claude\.ai\s+/, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_mcp$/, "");

const brightness = (hex) => {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.3 * r + 0.59 * g + 0.11 * b) / 255;
};

/** An app's logo and colours by its service, or its first letter. */
export function lookOf(...names) {
  const id = names.map(slug).find((n) => logos[n]);
  if (!id) {
    const name = names.find(Boolean) || "?";
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const tile = TILE_COLORS[h % TILE_COLORS.length];
    return {
      letter: String(name).trim().charAt(0).toUpperCase(),
      brand: tile,
      tile,
      glyph: "#fff",
    };
  }
  const [hex, path] = logos[id];
  const l = brightness(hex);
  const black = l < 0.13 && id !== "slack";
  return {
    path,
    brand: black ? "#8d93a8" : `#${hex}`,
    tile: black ? "#fff" : `#${hex}`,
    glyph: black ? "#0b0c12" : l > 0.78 ? "#111" : "#fff",
  };
}

/** Who makes a server, for its label: "Official" (the company itself) or
 * "Community". Null when Dash can't say. */
export function madeBy(server) {
  const is = connectorOf({
    type: server.id,
    providerClass: "mcp",
    mcpConfig: server.mcpConfig,
  });
  return is && is.id !== OWN && ["Official", "Community"].includes(is.label)
    ? is.label
    : null;
}
export const isOfficial = (app) =>
  [app.mcp, app.api].some((s) => !!s && madeBy(s) === "Official");

const isFolder = (f) => /^directory/.test(f.type || "");

/** The fields the connect window asks for: what's needed, and any key. */
export function fieldsOf(server) {
  const first = (server.credentialOptions || [])[0] || [];
  const api = server.mcpConfig.transport === "openconnector";
  // Part of the server's address: it can't connect without it.
  const inUrl = (k) => (server.mcpConfig.url || "").includes(`{{${k}}}`);
  return Object.entries(server.credentialSchema || {})
    .filter(([k, f]) =>
      first.length
        ? first.includes(k)
        : api || inUrl(k) || f.required || f.secret || isFolder(f),
    )
    .map(([key, f]) => ({
      key,
      label: FIELD_NAMES[`${server.id}.${key}`] || f.displayName || key,
      secret: !!f.secret,
      folder: isFolder(f),
      placeholder: f.placeholder || "",
      required: f.required === true || inUrl(key) || first.includes(key),
    }));
}

export const isSignIn = (server) =>
  server.mcpConfig.auth === "oauth" || !!server.mcpConfig.oauth;

/** How a server connects, said on its tile before it's clicked. */
export function howOf(server) {
  const fields = fieldsOf(server);
  const mac = server.mcpConfig.transport === "stdio";
  if (server.authCommand) {
    return Object.keys(server.credentialSchema || {}).length
      ? "Needs a key"
      : "Sign in";
  }
  // Whether it asks for a sign-in is only known once it's reached.
  if (server.maker && !mac && !fields.length) return "Online";
  if (server.maker && mac) {
    return fields.some((f) => f.secret && f.required)
      ? "On your Mac, needs a key"
      : "On your Mac";
  }
  if (!fields.length) return isSignIn(server) ? "Sign in" : "No key";
  if (fields.some((f) => /connection string/i.test(f.label))) {
    return "Connection string";
  }
  if (fields.some((f) => f.secret)) {
    return fields.some((f) => !f.secret && !f.folder) && !mac
      ? "Your URL and key"
      : "Needs a key";
  }
  if (mac) return "On your Mac";
  return fields.length > 1 ? "Your URL and key" : "Your URL";
}

/** Dash's known MCP servers, by app. */
function knownServers(catalog, external) {
  const out = new Map();
  const add = (service, server) => {
    if (!out.has(service)) out.set(service, { ...server, type: server.id });
  };
  for (const [id, name, url] of SIGN_IN) {
    add(id, { id, name, mcpConfig: http(url, { auth: "oauth" }) });
  }
  for (const s of HOSTED) add(s.id, s);
  for (const s of [...(catalog || []), ...(external || [])]) {
    // A replaced one stays in the catalog only for connections made with it.
    if (!s || !s.mcpConfig || s.replaced) continue;
    if (s.mcpConfig.transport === "openconnector") continue;
    add(slug(s.id), s);
  }
  return out;
}

/** "VAULT_ROOT_URL" → "Vault root URL". */
const plain = (name) => {
  const words = String(name).replace(/[_-]+/g, " ").trim().toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(
    /\b(api|url|id)\b/gi,
    (w) => w.toUpperCase(),
  );
};

/**
 * A connection's app as the user knows it: its service's name, or for one
 * Dash doesn't list, what it's called here (`name`) — never its raw type
 * ("obsidian-cli-mcp-dash").
 */
export function appNameOf(apps, provider, service, name) {
  if (service && service !== provider.type) {
    return service.replace(/ \(Connector\)$/, "");
  }
  const listed = apps.find((a) => a.service === slug(provider.type));
  return listed ? listed.name : name;
}

/** The product a name mentions, of those with a logo ("obsidian-cli-mcp"). */
export const productIn = (text) =>
  String(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .find((w) => logos[w]);

/** A server found in the public MCP Registry → an app for its window. */
export function publicApp(server) {
  // "obsidian-mcp-server" wears Obsidian's logo; its maker is named.
  const product = productIn(`${server.name} ${server.id.split("/").pop()}`);
  const company = server.maker.includes(".") && server.maker.split(".");
  // Whose product it's for, when the maker is somebody else.
  const notBy =
    product && !(company && company.includes(product))
      ? product.charAt(0).toUpperCase() + product.slice(1)
      : null;
  // Only what it can't do without, or else the keys and folders it offers.
  const all = Object.entries(server.credentialSchema || {});
  const required = all.filter(([, f]) => f.required);
  const asked = required.length
    ? required
    : all.filter(([, f]) => f.secret || isFolder(f)).slice(0, 4);
  const only = (test) => asked.filter(([, f]) => test(f)).length === 1;
  const label = (f) => {
    if (isFolder(f) && only(isFolder)) return `Your ${notBy || ""} folder`;
    if (f.secret && only((x) => x.secret)) return `Your ${notBy || ""} key`;
    return plain(f.displayName);
  };
  const credentialSchema = Object.fromEntries(
    asked.map(([k, f]) => [
      k,
      { ...f, displayName: label(f).replace("  ", " ") },
    ]),
  );
  return {
    service: server.id,
    name: server.name,
    maker: server.maker,
    more: server.more || null,
    notBy,
    category: "",
    about: server.description,
    look: lookOf(product, server.name),
    mcp: {
      ...server,
      // Anyone can add the same one, so it's named by its address
      // (connectorIdentity.js).
      mcpConfig: { ...server.mcpConfig, publicId: server.id },
      credentialSchema,
      type: null,
    },
    api: null,
  };
}

/** A connection somebody published → an app for its window. `setup` comes
 * from the main process (connectionRecipe.js, setupOf). */
export function sharedApp(setup, service) {
  const { id, name, maker, more, tools, mcpConfig, credentialSchema } = setup;
  return {
    service,
    name,
    // From a file: whose it is, is only what the file says.
    maker: maker || "whoever made this file",
    shared: true,
    more: more || null,
    notBy: null,
    category: "",
    about: tools ? `${tools} tool${tools === 1 ? "" : "s"}` : "",
    look: lookOf(service, name),
    mcp: {
      id,
      name,
      maker: maker || "",
      mcpConfig,
      credentialSchema,
      type: service,
    },
    api: null,
  };
}

/** Every app to add, A to Z, once each: its MCP server, its API, or both. */
export function appsFrom(catalog, external) {
  const servers = knownServers(catalog, external);
  const apis = (catalog || [])
    .filter((e) => e && e.mcpConfig?.transport === "openconnector")
    .map((entry) => {
      const service = entry.mcpConfig.service;
      const [category, about] = INFO[service] || ["Data", ""];
      const name = entry.name.replace(/ \(Connector\)$/, "");
      const help = entry.credentialSchema?.apiKey?.instructions || "";
      const link = (help.match(/https:\/\/[^\s,)]+/) || [])[0];
      return {
        api: { ...entry, type: service },
        mcp: servers.get(service) || null,
        service,
        name,
        category,
        about,
        look: lookOf(service, name),
        keyPage: KEY_PAGES[service] || (link && link.replace(/\.$/, "")),
      };
    });
  const has = new Set(apis.map((a) => a.service));
  const only = [...servers]
    .filter(([service]) => !has.has(service))
    .map(([service, mcp]) => {
      const [category, about] = INFO[service] || ["Data", mcp.description];
      return {
        api: null,
        mcp,
        service,
        name: mcp.name,
        category,
        about,
        look: lookOf(service, mcp.name),
        keyPage: KEY_PAGES[service],
      };
    });
  return [...apis, ...only].sort((a, b) => a.name.localeCompare(b.name));
}

// The npm or PyPI package a server runs, without its version.
export const packageOf = (c) =>
  ((c.args || []).find((a) => /^@?[a-z0-9]/i.test(a)) || "")
    .replace(/(.)(@|==).*$/, "$1")
    .toLowerCase();
export const hostOf = (c) =>
  (/^https?:\/\/([^/{?]+)/.exec(c.url || "") || [])[1];

/** Public servers without the ones Dash's own list already has. */
export function notListed(servers, apps) {
  const ours = apps.map((a) => a.mcp && a.mcp.mcpConfig).filter(Boolean);
  const seen = new Set(
    [...ours.map(hostOf), ...ours.map(packageOf)].filter(Boolean),
  );
  return servers.filter(
    ({ mcpConfig: c }) => !seen.has(hostOf(c)) && !seen.has(packageOf(c)),
  );
}

/** The apps with no connection yet, A to Z, for a bot's settings. */
export function notConnected(apps, providers, query = "") {
  const have = new Set(
    Object.values(providers || {}).map((p) => slug(p && p.type)),
  );
  const q = query.trim().toLowerCase();
  return apps.filter(
    (a) => !have.has(a.service) && (!q || a.name.toLowerCase().includes(q)),
  );
}

/** Google's servers sign in with a program and a key file: the old setup. */
export const needsSetup = (app) =>
  !app.api && app.mcp && app.mcp.authCommand ? app.mcp.id : null;

// The switches over an app list; each one on narrows it.
const WAYS = {
  // With API on alone, it's the API that has to be the company's own.
  Official: (a, on) =>
    isOfficial(on.includes("API") && !on.includes("MCP") ? { api: a.api } : a),
  MCP: (a) => !!a.mcp,
  API: (a) => !!a.api,
  "Sign in": (a) => !!a.mcp && howOf(a.mcp) === "Sign in",
  "No key": (a) => [a.mcp, a.api].some((s) => s && howOf(s) === "No key"),
};
export const FILTER_NAMES = Object.keys(WAYS);
export const WAY_NAMES = FILTER_NAMES.filter((w) => w !== "Official");
export const byWays = (apps, on) =>
  apps.filter((a) => on.every((w) => WAYS[w](a, on)));
export const flip = (list, x) =>
  list.includes(x) ? list.filter((y) => y !== x) : [...list, x];
