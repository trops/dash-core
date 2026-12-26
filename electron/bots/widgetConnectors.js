/**
 * widgetConnectors.js — which connector a widget was built with, kept in its
 * package.json so anyone who installs it can be told which to set up
 * (mcp-providers PRD, 2026-12-24):
 *
 *   dash.connectors: { "<Component>": { "<service>": "<connector ID>" } }
 *   dash.connectorVersions: { "<connector ID>": "<version>" }  what it
 *     reported then, to explain a failure; never to rule one out
 *
 * Beside dash.permissions.mcpByComponent, which has the tools it calls.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { OWN, isKnownConnector } = require("../mcp/connectorIdentity");
const { scopedId } = require("./widgetComponent");
const { parseDashConfig } = require("../utils/dashConfigParser");

const readPackage = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  } catch (_e) {
    return null;
  }
};

/** { Component: { service: string[] } }, only where each name is known. */
function toolsByComponent(pkg) {
  const by = pkg?.dash?.permissions?.mcpByComponent || {};
  const out = {};
  for (const [component, block] of Object.entries(by)) {
    for (const [type, server] of Object.entries(block?.servers || {})) {
      const tools = Array.isArray(server?.tools) ? server.tools : [];
      // Several connections in one file, their tools not told apart.
      if (server?.shared) continue;
      if (!tools.length || tools.some((t) => !/^[\w.:/-]+$/.test(t))) continue;
      out[component] = { ...out[component], [type]: tools };
    }
  }
  return out;
}

/** The connections its configs name: { Component: [need, …] }. */
function namedByComponent(dir) {
  const out = {};
  const folder = path.join(dir, "widgets");
  let files = [];
  try {
    files = fs.readdirSync(folder).filter((f) => f.endsWith(".dash.js"));
  } catch (_e) {
    return out;
  }
  for (const f of files) {
    const res = parseDashConfig(fs.readFileSync(path.join(folder, f), "utf8"));
    const named = ((res.ok && res.config.providers) || []).filter(
      (p) => p && p.named,
    );
    if (named.length) out[f.replace(/\.dash\.js$/, "")] = named;
  }
  return out;
}

/** It has them all, turned on or not; not known counts as having them. */
function hasTools(p, tools) {
  const on = Array.isArray(p.allowedTools) ? p.allowedTools : [];
  if (!p.toolNames) return !on.length || tools.every((t) => on.includes(t));
  return tools.every((t) => p.toolNames.includes(t) || on.includes(t));
}

/** The connector for one service: the picked connection's, else the only one. */
function connectorFor(type, tools, providers, picked = null) {
  const fits = providers.filter(
    (p) =>
      p &&
      p.type === type &&
      p.providerClass === "mcp" &&
      p.connector &&
      hasTools(p, tools),
  );
  const mine = fits.find((p) => p.name === picked);
  const ids = [...new Set((mine ? [mine] : fits).map((p) => p.connector.id))];
  return { id: ids.length === 1 ? ids[0] : null, ids };
}

/** { connector ID: the version one of the user's reports now }, else before's. */
function versionsFor(connectors, providers, before = {}) {
  const ids = Object.values(connectors).flatMap((c) => Object.values(c));
  const out = {};
  for (const id of [...new Set(ids)].filter((x) => x !== OWN).sort()) {
    const p = providers.find((x) => x?.connector?.id === id && x.version);
    const version = p ? p.version : before[id];
    if (version) out[id] = version;
  }
  return out;
}

/**
 * Work out and keep a package's connectors.
 * @param {string} dir  the widget's folder
 * @param {object[]} providers  listProviders' (connector, toolNames)
 * @param {{ [type]: string }} [picks]  the connections it was built with
 * @returns {object} dash.connectors as it is now
 */
function recordConnectors(dir, providers, picks = {}) {
  const pkg = readPackage(dir);
  if (!pkg) return {};
  const was = pkg.dash?.connectors || {};
  const next = {};
  for (const [component, types] of Object.entries(toolsByComponent(pkg))) {
    for (const [type, tools] of Object.entries(types)) {
      const { id, ids } = connectorFor(type, tools, providers, picks[type]);
      const before = was[component]?.[type];
      // Nobody here can say better: what it had stays.
      const keep = !id && before && (!ids.length || ids.includes(before));
      const now = id || (keep ? before : null);
      if (now) next[component] = { ...next[component], [type]: now };
    }
  }
  // What a config names is what it is.
  for (const [component, named] of Object.entries(namedByComponent(dir))) {
    for (const n of named) {
      next[component] = { ...next[component], [n.type]: n.connector };
    }
  }
  const versions = versionsFor(next, providers, pkg.dash?.connectorVersions);
  if (
    JSON.stringify(next) !== JSON.stringify(was) ||
    JSON.stringify(versions) !==
      JSON.stringify(pkg.dash?.connectorVersions || {})
  ) {
    const { connectors: _was, connectorVersions: _v, ...dash } = pkg.dash || {};
    pkg.dash = {
      ...dash,
      ...(Object.keys(next).length ? { connectors: next } : {}),
      ...(Object.keys(versions).length ? { connectorVersions: versions } : {}),
    };
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify(pkg, null, 2),
      "utf8",
    );
  }
  return next;
}

/** Its code asks for a connection's key as well. */
function readsKeys(dir, component) {
  try {
    return /\buse(WidgetProviders|ProviderClient)\b/.test(
      fs.readFileSync(path.join(dir, "widgets", `${component}.js`), "utf8"),
    );
  } catch (_e) {
    return false;
  }
}

/** What each installed widget needs, for the pickers:
 * { [component id]: { [type]: { usesTools?, tools?, connector?, builtWith? } } }
 * usesTools: its code calls a tool connection's tools, whatever its config
 * says it needs (not when it reads a key too). */
function connectionNeeds(widgets) {
  const out = {};
  for (const w of widgets || []) {
    const pkg = w && w.path && readPackage(w.path);
    if (!pkg || !String(w.name || "").startsWith("@")) continue;
    const known = toolsByComponent(pkg);
    const by = pkg.dash?.permissions?.mcpByComponent || {};
    const connectors = pkg.dash?.connectors || {};
    for (const component of new Set([
      ...Object.keys(by),
      ...Object.keys(connectors),
    ])) {
      const calls = Object.keys(by[component]?.servers || {});
      const byTools = calls.length > 0 && !readsKeys(w.path, component);
      const needs = {};
      for (const type of new Set([
        ...calls,
        ...Object.keys(connectors[component] || {}),
      ])) {
        const tools = known[component]?.[type];
        const connector = connectors[component]?.[type];
        const builtWith = pkg.dash.connectorVersions?.[connector];
        needs[type] = {
          ...(byTools && calls.includes(type) ? { usesTools: true } : {}),
          ...(tools ? { tools } : {}),
          ...(connector ? { connector } : {}),
          ...(builtWith ? { builtWith } : {}),
        };
      }
      out[scopedId(w.name, component)] = needs;
    }
  }
  return out;
}

/** The services a package only reaches through the user's own server. */
function ownServers(connectors) {
  const types = Object.values(connectors || {}).flatMap((c) =>
    Object.keys(c).filter((t) => c[t] === OWN),
  );
  return [...new Set(types)];
}

/** The connections its configs name that Dash doesn't know how to set up. */
function unknownConnections(dir, providers) {
  const { connectorCatalog } = require("../connectors/providerLink");
  const openConnector = connectorCatalog().map((e) => e.mcpConfig.service);
  const named = Object.values(namedByComponent(dir)).flat();
  return [
    ...new Set(
      named
        .filter(
          (n) =>
            n.connector !== OWN &&
            !isKnownConnector(n.connector, { providers, openConnector }),
        )
        .map((n) => n.named),
    ),
  ];
}

/** Before a publish: keep the connectors.
 * @returns {{ own: string[], unknown: string[] }} the services on the user's
 *   own servers, and the connections others can't set up in Dash */
function noteConnectorsForPublish(dir, appId) {
  try {
    const { providers = [] } =
      require("../controller/providerController").listProviders(null, appId) ||
      {};
    return {
      own: ownServers(recordConnectors(dir, providers)),
      unknown: unknownConnections(dir, providers),
    };
  } catch (err) {
    console.warn("[widgetConnectors] not kept:", err.message);
    return { own: [], unknown: [] };
  }
}

/**
 * The host's widget tools, remembering the connections each draft was built
 * with (its plan's picks, held while it's built) and keeping its connector
 * when it's installed.
 */
function withConnectors(tools, { picks, providers, folderOf }) {
  if (!tools || !tools.build || !tools.installDraft) return tools;
  const builtWith = new Map();
  return {
    ...tools,
    build: async (req) => {
      const held = { ...picks() };
      const res = await tools.build(req);
      if (res && res.success !== false && Object.keys(held).length) {
        builtWith.set(req.name, held);
        if (res.name) builtWith.set(res.name, held);
      }
      return res;
    },
    installDraft: async (req) => {
      const res = await tools.installDraft(req);
      if (res && res.success && res.widgetName && !res.already) {
        try {
          const dir = folderOf(res.widgetName);
          const held = builtWith.get(req.name);
          if (dir) recordConnectors(dir, providers(), held);
        } catch (err) {
          console.warn("[widgetConnectors] not kept:", err.message);
        }
      }
      return res;
    },
  };
}

/** withConnectors' deps, from the bot controller. */
const connectorDeps = (ctl, appId) => ({
  picks: () => (ctl._connectionHold && ctl._connectionHold.picks) || {},
  providers: () =>
    (ctl._providers.listProviders(null, appId) || {}).providers || [],
  folderOf: (name) =>
    (require("../widgetRegistry").getWidgetRegistry().getWidget(name) || {})
      .path,
});

module.exports = {
  connectorDeps,
  connectorFor,
  recordConnectors,
  connectionNeeds,
  ownServers,
  unknownConnections,
  noteConnectorsForPublish,
  withConnectors,
};
