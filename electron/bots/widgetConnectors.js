/**
 * widgetConnectors.js — which connector a widget was built with, kept in its
 * package.json so anyone who installs it can be told which to set up
 * (mcp-providers PRD, 2026-12-24):
 *
 *   dash.connectors: { "<Component>": { "<service>": "<connector ID>" } }
 *
 * Beside dash.permissions.mcpByComponent, which has the tools it calls.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { OWN } = require("../mcp/connectorIdentity");
const { scopedId } = require("./widgetComponent");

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
      if (!tools.length || tools.some((t) => !/^[\w.:/-]+$/.test(t))) continue;
      out[component] = { ...out[component], [type]: tools };
    }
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
  if (JSON.stringify(next) !== JSON.stringify(was)) {
    const { connectors: _was, ...dash } = pkg.dash || {};
    pkg.dash = Object.keys(next).length ? { ...dash, connectors: next } : dash;
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify(pkg, null, 2),
      "utf8",
    );
  }
  return next;
}

/** What each installed widget needs, for the pickers:
 * { [component id]: { [type]: { tools?, connector? } } } */
function connectionNeeds(widgets) {
  const out = {};
  for (const w of widgets || []) {
    const pkg = w && w.path && readPackage(w.path);
    if (!pkg || !String(w.name || "").startsWith("@")) continue;
    for (const [component, types] of Object.entries(toolsByComponent(pkg))) {
      const needs = {};
      for (const [type, tools] of Object.entries(types)) {
        const connector = pkg.dash.connectors?.[component]?.[type];
        needs[type] = { tools, ...(connector ? { connector } : {}) };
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

/** Before a publish: keep the connectors → the services on own servers. */
function noteConnectorsForPublish(dir, appId) {
  try {
    const { providers } =
      require("../controller/providerController").listProviders(null, appId) ||
      {};
    return ownServers(recordConnectors(dir, providers || []));
  } catch (err) {
    console.warn("[widgetConnectors] not kept:", err.message);
    return [];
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
  noteConnectorsForPublish,
  withConnectors,
};
