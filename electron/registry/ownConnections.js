/**
 * ownConnections.js — a widget going out with a connection only its maker
 * has (mcp-providers PRD, "Publishing a connection of your own"): the
 * connection goes with it, as "@<username>/<name>", and the copy that goes
 * out names it that. On the user's own Dash nothing changes.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { OWN } = require("../mcp/connectorIdentity");
const { toRecipe, runsOf } = require("../mcp/connectionRecipe");
const {
  anyoneCanSetUp,
  namedByComponent,
  recordConnectors,
} = require("../bots/widgetConnectors");
const { serviceOfConnection } = require("../../src/utils/widgetConnections");
const { getPackageInfo, nextFreeVersion } = require("./registryPackages");
const { slugifyPackageName } = require("../schema/dashboardConfigUtils");

const MAX_NAME_TRIES = 20;

/** Why a connection can't go out, in the user's words. */
const WHY = {
  file: (n) =>
    `${n} runs a file on your Mac, so nobody else can use it. Publish it as an npm or PyPI package, or put it on a server, then change the connection to use that.`,
  localhost: (n) =>
    `${n} is at an address only your Mac can reach, so nobody else can use it. Put it on a server, then change the connection to use its address.`,
  value: (n) =>
    `${n} has a key or other value of yours written into its command or address. Move it into a field, so each person fills in their own.`,
  header: (n, name) =>
    `${n} has the value of its ${name} header written in. Use a field there, like {{apiKey}}, so each person fills in their own.`,
  http: (n) =>
    `${n}'s address must start with https://, so people's keys are safe on the way.`,
  address: (n) => `${n}'s address isn't a web address.`,
  variable: (n, name) =>
    `${n} sets ${name}, which changes how programs start on someone's computer. Use another variable.`,
  missing: (n) =>
    `Your Dash has no connection called ${n}, so it can't be published with the widget. Connect it first, or check the name in the widget's config.`,
  unpublished: (n, id) =>
    `${n} came in a file and isn't in the registry as ${id}, so nobody else can get it. Ask whoever made it to publish it.`,
  other: (n) => `${n} can't be set up on another computer.`,
};

/** What each widget in a folder uses that not everyone can set up:
 * [{ from, service, named }], `from` as its config or package.json has it. */
function needsOf(dir, providers) {
  const recorded = recordConnectors(dir, providers);
  const out = new Map();
  for (const n of Object.values(namedByComponent(dir)).flat()) {
    out.set(n.named, {
      from: n.named,
      service: n.service,
      connector: n.connector,
      named: true,
    });
  }
  // Built before widgets named them: only package.json says which.
  for (const by of Object.values(recorded)) {
    for (const [service, connector] of Object.entries(by)) {
      if (service.includes("#")) continue;
      const from = connector === OWN ? `own/${service}` : connector;
      if (!out.has(from)) out.set(from, { from, service, connector });
    }
  }
  return [...out.values()].filter(
    (n) => n.connector === OWN || !anyoneCanSetUp(n.connector),
  );
}

/** The user's connection a widget means, their default one first. */
function connectionFor(need, providers) {
  const fits = providers.filter(
    (p) =>
      p.connector &&
      p.connector.id === need.connector &&
      (need.connector !== OWN || p.type === need.service),
  );
  return fits.find((p) => p.isDefaultForType) || fits[0] || null;
}

/** The user's connections a widget uses that not everyone can set up. */
const ownNeeds = (dir, providers) =>
  needsOf(dir, providers)
    .map((need) => connectionFor(need, providers))
    .filter(Boolean);

const same = (a, b) => {
  const sorted = (v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, sorted(v[k])]),
        )
      : Array.isArray(v)
        ? v.map(sorted)
        : v;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
};

/** As its ID will read back: "orders-mcp" is the service "orders". */
const slugOf = (service) =>
  slugifyPackageName(
    serviceOfConnection(`@x/${slugifyPackageName(service, "connection")}`),
    "connection",
  );

/** The ID a connection of the user's own goes out as. */
const ownIdFor = (service, username) =>
  `@${username}/${slugOf(service)}`.toLowerCase();

/** `{ name, text }`: why it can't go out. */
const whyNot = (name, problem, detail) => ({
  name,
  text: WHY[problem](name, detail),
  ...(problem === "missing" ? { missing: true } : {}),
});

/** Its package: the one it has, or a free name under the user's. */
async function packageFor(service, username, lookup) {
  const slug = slugOf(service);
  for (let n = 1; n <= MAX_NAME_TRIES; n++) {
    const name =
      n === 1 ? slug : `${slug}-connection${n === 2 ? "" : `-${n - 1}`}`;
    const id = `@${username}/${name}`;
    // eslint-disable-next-line no-await-in-loop
    const info = await lookup(id);
    if (info === "unreachable") return { unreachable: true };
    // Another kind of package keeps its name.
    if (!info || info.type === "connection") return { id, name, info };
  }
  return { unreachable: true };
}

/**
 * What goes out with a widget.
 * @param {string} dir  the widget's folder
 * @param {{ providers: object[], username: string, lookup?: Function }} opts
 * @returns {Promise<{ connections: object[], problems: { name, text }[],
 *   error?: string }>}
 */
async function planConnections(
  dir,
  {
    providers,
    username,
    lookup = (id) => getPackageInfo(id, { authFailuresUnreachable: true }),
  },
) {
  const connections = [];
  const problems = [];
  const stop = (name, problem, detail) =>
    problems.push(whyNot(name, problem, detail));
  const offline = {
    connections: [],
    problems: [],
    error: "Couldn't reach the registry right now. Try again.",
  };
  for (const need of needsOf(dir, providers)) {
    const p = connectionFor(need, providers);
    // Somebody's published connection: already the same for everyone.
    const theirs = p && p.mcpConfig.registryId;
    if (!p || theirs) {
      if (/^@[^/]+\/[^/]+$/.test(need.connector)) {
        // eslint-disable-next-line no-await-in-loop
        const info = await lookup(need.connector);
        if (info === "unreachable") return offline;
        if (info && info.type === "connection") continue;
      }
      if (theirs) stop(p.name, "unpublished", need.connector);
      else stop(need.from, "missing");
      continue;
    }
    const made = toRecipe(p);
    if (made.problem) {
      stop(p.name, made.problem, made.detail);
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const at = await packageFor(need.service, username, lookup);
    if (at.unreachable) return offline;
    connections.push({
      from: need.from,
      service: need.service,
      named: !!need.named,
      id: at.id.toLowerCase(),
      name: p.name,
      packageName: at.name,
      recipe: made.recipe,
      info: at.info,
      changed: !at.info || !same(at.info.connection, made.recipe),
    });
  }
  return { connections, problems };
}

/** What the Publish window says about each. */
const summaryOf = ({ id, name, recipe }) => ({
  id,
  name,
  runs: runsOf(recipe),
  asks: recipe.fields.map((f) => f.label),
  tools: recipe.tools.length,
});

/** Send one to the registry, as a package holding its recipe. */
async function send(manifest) {
  const AdmZip = require("adm-zip");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-connection-"));
  const zipPath = path.join(dir, `${manifest.name}-v${manifest.version}.zip`);
  try {
    const zip = new AdmZip();
    const recipe = JSON.stringify(manifest.connection, null, 2);
    zip.addFile("connection.json", Buffer.from(recipe));
    zip.writeZip(zipPath);
    return await require("../controller/registryApiController").publishToRegistry(
      zipPath,
      manifest,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Publish the ones that are new or changed. */
async function publishConnections(
  connections,
  { username, visibility, author, appId, publish = send },
) {
  for (const c of connections) {
    // A private connection can't serve a public widget; never the reverse.
    const opens = visibility !== "private" && c.info?.visibility === "private";
    if (!c.changed && !opens) continue;
    // eslint-disable-next-line no-await-in-loop
    const res = await publish({
      scope: username,
      name: c.packageName,
      displayName: c.name.slice(0, 100),
      author: author || username,
      description: "",
      version: nextFreeVersion(null, c.info),
      ...(c.info && !opens ? {} : { visibility: visibility || "public" }),
      type: "connection",
      category: "general",
      tags: [],
      icon: "plug",
      connection: c.recipe,
      appOrigin: appId,
      publishedAt: new Date().toISOString(),
    });
    if (!res || !res.success) {
      return {
        error: `Your connection ${c.name} wasn't published: ${(res && res.error) || "the registry didn't answer"}`,
        details: res && res.details,
      };
    }
  }
  return { success: true };
}

const CODE = /\.(jsx?|tsx?|mjs|cjs)$/;
const SKIP = new Set(["node_modules", "dist", ".git"]);

function codeFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return codeFiles(at);
    return CODE.test(e.name) ? [at] : [];
  });
}

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every "own/orders" in a source file, as its ID there. */
function renameInCode(text, connections) {
  let out = text;
  for (const { from, id } of connections) {
    out = out.replace(
      new RegExp(
        `(\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)?(["'\`])${escaped(from)}\\2`,
        "g",
      ),
      // An import is of the package itself.
      (all, imports, quote) => (imports ? all : `${quote}${id}${quote}`),
    );
  }
  return out;
}

/** package.json / dash.json with the IDs that go out. */
function renameInJson(value, connections, key = null) {
  const list = connections;
  if (typeof value === "string") {
    const c = list.find((x) => x.from === value);
    if (c) return c.id;
    // dash.connectors: { "<service>": "own" }
    const own = value === OWN && key && list.find((x) => x.service === key);
    return own ? own.id : value;
  }
  if (Array.isArray(value)) return value.map((v) => renameInJson(v, list));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => {
      const c = list.find((x) => k === x.from || k.startsWith(`${x.from}#`));
      return [
        c ? `${c.id}${k.slice(c.from.length)}` : k,
        // "own/orders#Work" is of the service "orders".
        renameInJson(v, list, c ? c.service : k),
      ];
    }),
  );
}

/** The service a widget's code asks for by its new ID. */
function renameServices(pkg, connections) {
  const moved = connections
    .filter((c) => c.named)
    .map((c) => [c.service, serviceOfConnection(c.id)])
    .filter(([was, now]) => was !== now);
  if (!moved.length) return pkg;
  const keys = (o) =>
    o &&
    Object.fromEntries(
      Object.entries(o).map(([k, v]) => [
        (moved.find(([was]) => was === k) || [])[1] || k,
        v,
      ]),
    );
  const dash = { ...pkg.dash };
  const perms = dash.permissions && { ...dash.permissions };
  if (perms?.mcp?.servers) {
    perms.mcp = { ...perms.mcp, servers: keys(perms.mcp.servers) };
  }
  const each = (by, change) =>
    by &&
    Object.fromEntries(Object.entries(by).map(([c, v]) => [c, change(v)]));
  if (perms?.mcpByComponent) {
    perms.mcpByComponent = each(perms.mcpByComponent, (b) => ({
      ...b,
      servers: keys(b.servers),
    }));
  }
  return {
    ...pkg,
    dash: {
      ...dash,
      ...(perms ? { permissions: perms } : {}),
      ...(dash.connectors ? { connectors: each(dash.connectors, keys) } : {}),
    },
  };
}

/**
 * Rewrite a copy of the widget that's going out, never the user's own: the
 * IDs others know, with each connection's recipe in its package.json, so
 * people given a private widget can set it up too.
 */
function renameInCopy(dir, connections) {
  if (!connections.length) return;
  for (const file of codeFiles(dir)) {
    const was = fs.readFileSync(file, "utf8");
    const now = renameInCode(was, connections);
    if (now !== was) fs.writeFileSync(file, now, "utf8");
  }
  for (const name of ["package.json", "dash.json"]) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    let json = renameInJson(
      JSON.parse(fs.readFileSync(file, "utf8")),
      connections,
    );
    if (name === "package.json") {
      json = renameServices(json, connections);
      json.dash = {
        ...json.dash,
        connectionRecipes: Object.fromEntries(
          connections.map((c) => [c.id, { name: c.name, ...c.recipe }]),
        ),
      };
    }
    fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`, "utf8");
  }
  const left = Object.values(namedByComponent(dir))
    .flat()
    .find((n) => connections.some((c) => c.from === n.named));
  if (left) {
    throw new Error(
      `Couldn't change "${left.named}" to the name others will use. Write it as plain text in the widget's config.`,
    );
  }
}

/** planConnections for a publish: with `stop`, what to answer instead of
 * going on (the Publish window's list, or why it can't go out). */
async function planForPublish(dir, { appId, username, preview }) {
  const { providers = [] } =
    require("../controller/providerController").listProviders(null, appId) ||
    {};
  const plan = await planConnections(dir, { providers, username });
  const { error, problems } = plan;
  if (error) return { ...plan, stop: { success: false, error } };
  if (preview) {
    const connections = plan.connections.map(summaryOf);
    const stop = { success: true, preview, connections };
    return { ...plan, stop: { ...stop, connectionProblems: problems } };
  }
  if (!problems.length) return plan;
  return {
    ...plan,
    stop: {
      success: false,
      blocked: "connection",
      connectionProblems: problems,
      error: problems.map((p) => p.text).join(" "),
    },
  };
}

/** Rename in the copy that goes out; its package.json as it is there. */
function describeCopy(dir, connections, pkgJson) {
  renameInCopy(dir, connections);
  const file = path.join(dir, "package.json");
  if (!fs.existsSync(file)) return pkgJson;
  return { ...pkgJson, dash: JSON.parse(fs.readFileSync(file, "utf8")).dash };
}

/** Remember which registry ID each went out as: here it's also that one. */
function markPublished(appId, connections) {
  if (!connections.length) return;
  try {
    const { getAppFilePath } = require("../utils/appPaths");
    const file = getAppFilePath(appId, "providers.json");
    const providers = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const { name, id } of connections) {
      const { mcpConfig } = providers[name] || {};
      if (mcpConfig) mcpConfig.publishedId = id;
    }
    fs.writeFileSync(file, JSON.stringify(providers, null, 2), { mode: 0o600 });
  } catch (error) {
    console.warn("[ownConnections] markPublished:", error.message);
  }
}

module.exports = {
  describeCopy,
  markPublished,
  planForPublish,
  ownIdFor,
  ownNeeds,
  whyNot,
  planConnections,
  publishConnections,
  renameInCopy,
  renameInCode,
  summaryOf,
};
