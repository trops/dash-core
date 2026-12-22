/**
 * apps.js — how each app looks on Settings › Connections: its logo on its
 * brand colour, its category and what a bot can work with there. Logos are
 * from Simple Icons (CC0).
 */
import logos from "./logos.json";

// In the order the grid shows them.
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

const slug = (s) =>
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

/** The apps to add, from the catalog's connector rows. */
export function appsFrom(catalog) {
  const order = Object.keys(INFO);
  const at = (s) => (order.includes(s) ? order.indexOf(s) : order.length);
  return (catalog || [])
    .filter((e) => e && e.mcpConfig?.transport === "openconnector")
    .map((entry) => {
      const service = entry.mcpConfig.service;
      const [category, about] = INFO[service] || ["Data", ""];
      const name = entry.name.replace(/ \(Connector\)$/, "");
      const help = entry.credentialSchema?.apiKey?.instructions || "";
      const link = (help.match(/https:\/\/[^\s,)]+/) || [])[0];
      return {
        entry,
        service,
        name,
        category,
        about,
        look: lookOf(service, name),
        keyPage: KEY_PAGES[service] || (link && link.replace(/\.$/, "")),
      };
    })
    .sort((a, b) => at(a.service) - at(b.service));
}
