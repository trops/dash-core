/**
 * connectionTools.js — the tool names each connection had when it last
 * started, so a picker can tell "turned off" from "doesn't have it"
 * without starting anything. Names only, in connection-tools.json beside
 * providers.json. A connection whose key or settings changed since (or a
 * new one with an old name) has none until it starts again.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { appFile } = require("../utils/dataFolders");
const { signInFingerprint } = require("../utils/providerChanges");

const dirOf = (appId) => path.dirname(appFile(appId, "providers.json"));
const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch (_e) {
    return {};
  }
};
const stampOf = (entry) =>
  `${entry.dateCreated || ""}|${entry.setupChangedAt || ""}`;
const namesOf = (tools) =>
  tools
    .map((t) => (typeof t === "string" ? t : t && t.name))
    .filter(Boolean)
    .sort();

// Listed by a connection before it was saved (the add window's test), by
// what it was made with. This session only.
const tested = new Map();

function tellWindows() {
  const { BrowserWindow } = require("electron");
  for (const w of BrowserWindow ? BrowserWindow.getAllWindows() : []) {
    if (!w.isDestroyed()) w.webContents.send("provider:tools-noted");
  }
}

/**
 * Keep what a connection's server listed. Never throws.
 * @param {{ appId, name, mcpConfig, credentials, tools }} seen
 */
function noteConnectionTools({
  appId,
  name,
  mcpConfig,
  credentials,
  tools,
  version = null,
}) {
  try {
    // An app's API lists only what's allowed; its file has them all.
    if (mcpConfig && mcpConfig.transport === "openconnector") return;
    if (!appId || !name || !Array.isArray(tools) || !tools.length) return;
    const names = namesOf(tools);
    const entry = read(path.join(dirOf(appId), "providers.json"))[name];
    if (!entry || !entry.credentials) {
      tested.set(signInFingerprint(mcpConfig, credentials), names);
      return;
    }
    const file = path.join(dirOf(appId), "connection-tools.json");
    const all = read(file);
    const next = {
      of: stampOf(entry),
      names,
      ...(version ? { version: String(version) } : {}),
    };
    if (JSON.stringify(all[name]) === JSON.stringify(next)) return;
    fs.writeFileSync(file, JSON.stringify({ ...all, [name]: next }, null, 2), {
      mode: 0o600,
    });
    tellWindows();
  } catch (err) {
    console.warn("[connectionTools] not kept:", err && err.message);
  }
}

/**
 * @param {string} dir  the folder providers.json is in
 * @returns (name, saved entry, credentials) → its tool names, or null: not
 *   known
 */
function connectionToolsReader(dir) {
  const all = read(path.join(dir, "connection-tools.json"));
  return (name, entry, credentials) => {
    const c = entry.mcpConfig;
    if (!c) return null;
    if (c.transport === "openconnector") {
      const { connectorCatalog } = require("../connectors/providerLink");
      const app = connectorCatalog().find(
        (e) => e.mcpConfig.service === c.service,
      );
      return (app && app.toolNames) || null;
    }
    const had = all[name];
    if (had && Array.isArray(had.names) && had.of === stampOf(entry)) {
      return had.names;
    }
    return (
      (tested.size && tested.get(signInFingerprint(c, credentials))) || null
    );
  };
}

/** (name, saved entry) → the version it last reported, or null. */
function connectionVersionReader(dir) {
  const all = read(path.join(dir, "connection-tools.json"));
  return (name, entry) =>
    (all[name] && all[name].of === stampOf(entry) && all[name].version) || null;
}

module.exports = {
  connectionVersionReader,
  noteConnectionTools,
  connectionToolsReader,
};
