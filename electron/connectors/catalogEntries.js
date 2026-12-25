/**
 * catalogEntries.js — the connectors as rows of Dash's MCP catalog
 * (DASH-351), so "New provider › MCP" lists them and its form connects them.
 * Read from the catalog files that ship beside OpenConnector's bundle: the
 * services in it that take a key, or need none.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { TRANSPORT } = require("./providerLink");
const { actionToolName } = require("./connectorTokenPolicy");

const ID_PREFIX = "connector-";

function field(f, required) {
  return {
    type: "text",
    displayName: f.label || f.key,
    required,
    secret: f.secret !== false,
    ...(f.placeholder ? { placeholder: f.placeholder } : {}),
    ...(f.description ? { instructions: f.description } : {}),
  };
}

/** One service's catalog file → a catalog entry, or null (OAuth only). */
function entryFor(app) {
  const ways = (app && app.auth) || [];
  const auth = ways.find((a) => a.type === "api_key");
  if (!auth && !ways.some((a) => a.type === "no_auth")) return null;
  const credentialSchema = auth
    ? { apiKey: field({ ...auth, label: auth.label || "API key" }, true) }
    : {};
  for (const f of (auth && auth.extraFields) || []) {
    credentialSchema[f.key] = field(
      { ...f, secret: f.secret === true || f.inputType === "password" },
      f.required === true,
    );
  }
  return {
    id: ID_PREFIX + app.service,
    name: `${app.displayName} (Connector)`,
    description: `Connect your ${app.displayName} account. Bots and widgets get its actions as tools.`,
    icon: "plug",
    tags: ["connector", app.service, ...(app.categories || [])],
    mcpConfig: { transport: TRANSPORT, service: app.service },
    credentialSchema,
    // Everything it can do, whatever a connection allows.
    toolNames: (app.actions || [])
      .filter((a) => a && a.name)
      .map((a) => actionToolName(a, app.service)),
  };
}

/** @param {string} bundleDir the folder OpenConnector's server.mjs is in */
function readCatalogEntries(bundleDir) {
  const dir = path.join(bundleDir, "open-connector", "catalog", "apps");
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch (_e) {
    return [];
  }
  return files
    .map((f) => {
      try {
        return entryFor(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
      } catch (_e) {
        return null;
      }
    })
    .filter(Boolean);
}

module.exports = { entryFor, readCatalogEntries, ID_PREFIX };
