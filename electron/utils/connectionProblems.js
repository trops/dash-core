/**
 * connectionProblems.js — the widgets of a package that use a connection
 * without saying which one (mcp-providers PRD, 1.7.0). Another connection to
 * the same service has other tools, so such a widget can't be set up: it
 * isn't installed, loaded, built or published.
 *
 * Named: in the config (`connections`), or recorded in package.json when the
 * widget was built (`dash.connectors`). An API key or a live data connection
 * has no name to give.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { findWidgetsDir } = require("../widgetCompiler");
const { parseDashConfig } = require("./dashConfigParser");
const {
  scanWidgetPackagePermissionsByComponent,
} = require("./scanWidgetPackagePermissions");

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) || {};
  } catch (_e) {
    return {};
  }
};

/** [{ component, name, providers }] from its configs, else its manifest. */
function widgetsOf(dir) {
  const folder = findWidgetsDir(dir);
  let files = [];
  try {
    files = fs.readdirSync(folder).filter((f) => f.endsWith(".dash.js"));
  } catch (_e) {
    // no configs beside its build
  }
  const fromConfigs = files.sort().flatMap((f) => {
    const res = parseDashConfig(fs.readFileSync(path.join(folder, f), "utf8"));
    if (!res.ok) return [];
    const component = f.replace(/\.dash\.js$/, "");
    const { displayName, name, providers } = res.config;
    return [{ component, name: displayName || name || component, providers }];
  });
  if (fromConfigs.length) return fromConfigs;
  const listed = readJson(path.join(dir, "dash.json")).widgets;
  return (Array.isArray(listed) ? listed : []).map((w) => ({
    component: w.name,
    name: w.displayName || w.name,
    providers: (w.providers || []).map((p) =>
      p && p.connection ? { ...p, named: p.connection } : p,
    ),
  }));
}

/** @param {string} dir  the package's folder → [problem] or null */
function connectionProblems(dir) {
  const recorded = readJson(path.join(dir, "package.json")).dash?.connectors;
  const calls = scanWidgetPackagePermissionsByComponent(dir) || {};
  const problems = [];
  for (const { component, name, providers } of widgetsOf(dir)) {
    const listed = (Array.isArray(providers) ? providers : []).filter(Boolean);
    const named = new Set([
      ...listed.filter((p) => p.named).map((p) => p.service || p.type),
      ...Object.keys((recorded && recorded[component]) || {}),
    ]);
    const used = new Set([
      ...listed
        .filter((p) => p.providerClass === "mcp" && !p.named)
        .map((p) => p.type),
      // What its code calls, whatever its config says.
      ...Object.keys(calls[component]?.servers || {}),
    ]);
    const missing = [...used].filter((s) => s && !named.has(s));
    if (!missing.length) continue;
    problems.push(
      `${name} uses ${missing.join(" and ")} but doesn't say which connection it was made for. Its config must name it: connections: [{ id: "<connection ID>" }], with the ID from its card in Settings › Connections.`,
    );
  }
  return problems.length ? problems : null;
}

module.exports = { connectionProblems };
