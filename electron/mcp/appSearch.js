/**
 * appSearch.js — searches the public MCP Registry for Settings ›
 * Connections (DASH-351): servers Dash can connect, each with its maker and
 * the fields it needs. Read-only: nothing is installed or run here.
 */
"use strict";

const { searchRegistry } = require("../bots/registrySearch");

// An npm or PyPI package: never a flag, path, URL or shell text.
const PACKAGE = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i;
const VERSION = /^[\w.+-]+$/;
const SECRET = /key|token(?!s)|secret|password|credential/i;
const FOLDER = /vault|folder|directory|workspace.*path|(^|_)(dir|root)$/i;
const MAX = 40;
const PAGES = 3;

const keyOf = (name) =>
  String(name)
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** A registry input (env var, header, argument, URL part) → a field. */
function fieldOf(name, v = {}) {
  const folder =
    v.format === "filepath" ? !/file$/i.test(name) : FOLDER.test(name);
  return {
    type: folder ? "directory" : "text",
    displayName: name,
    required: v.isRequired === true && v.default === undefined,
    secret: !folder && (v.isSecret === true || SECRET.test(name)),
    ...(v.default !== undefined ? { placeholder: String(v.default) } : {}),
    ...(v.description ? { instructions: String(v.description) } : {}),
  };
}

/** "Bearer {api_key}" → "Bearer {{api_key}}", adding a field for each part. */
function fill(template, variables, schema) {
  return String(template).replace(/\{([\w-]+)\}/g, (_m, name) => {
    const key = keyOf(name);
    schema[key] = fieldOf(name, {
      isRequired: true,
      ...((variables || {})[name] || {}),
    });
    // A URL or header with a hole in it doesn't work.
    schema[key].required = true;
    return `{{${key}}}`;
  });
}

/** A package Dash can run on this Mac, or null. */
function fromPackage(pkg) {
  const id = pkg && pkg.identifier;
  const npm = pkg && pkg.registryType === "npm";
  if (!id || !(npm || pkg.registryType === "pypi") || !PACKAGE.test(id)) {
    return null;
  }
  if (pkg.transport && pkg.transport.type && pkg.transport.type !== "stdio") {
    return null;
  }
  if (pkg.version && !VERSION.test(pkg.version)) return null;
  const schema = {};
  const args = npm
    ? ["-y", pkg.version ? `${id}@${pkg.version}` : id]
    : [pkg.version ? `${id}==${pkg.version}` : id];
  const argsMapping = {};
  const envMapping = {};
  for (const a of pkg.packageArguments || []) {
    const named = a.type === "named";
    const value = a.value !== undefined ? a.value : a.default;
    if (value !== undefined) {
      const own = {};
      const text = fill(value, a.variables, own);
      Object.assign(schema, own);
      for (const k of Object.keys(own)) {
        argsMapping[k] = { type: "interpolate", placeholder: `{{${k}}}` };
      }
      args.push(...(named ? [a.name] : []), text);
      continue;
    }
    if (!a.isRequired) continue;
    const name = named ? a.name : a.valueHint || a.name;
    if (!name || (!named && name.startsWith("-"))) return null;
    const key = keyOf(name);
    schema[key] = fieldOf(name.replace(/^-+/, ""), a);
    schema[key].required = true;
    argsMapping[key] = { type: "interpolate", placeholder: `{{${key}}}` };
    args.push(...(named ? [name] : []), `{{${key}}}`);
  }
  for (const v of pkg.environmentVariables || []) {
    if (!v || !/^[A-Za-z_]\w*$/.test(v.name || "")) continue;
    envMapping[v.name] = v.name;
    schema[v.name] = fieldOf(v.name, v);
  }
  return {
    mcpConfig: {
      transport: "stdio",
      command: npm ? "npx" : "uvx",
      args,
      envMapping,
      ...(Object.keys(argsMapping).length ? { argsMapping } : {}),
    },
    credentialSchema: schema,
  };
}

/** An online server, or null. One that names no key may ask to sign in. */
function fromRemote(remote) {
  if (!remote || remote.type !== "streamable-http") return null;
  if (!/^https:\/\//i.test(remote.url || "")) return null;
  const schema = {};
  const mcpConfig = {
    transport: "streamable_http",
    url: fill(remote.url, remote.variables, schema),
  };
  const headerTemplate = {};
  for (const h of remote.headers || []) {
    if (!h || !h.name) continue;
    if (h.value !== undefined && h.value !== "") {
      headerTemplate[h.name] = fill(h.value, h.variables, schema);
    } else if (h.isRequired || h.isSecret) {
      const key = keyOf(h.name);
      headerTemplate[h.name] = `{{${key}}}`;
      schema[key] = fieldOf(h.name, h);
      schema[key].required = true;
      if (/^authorization$/i.test(h.name)) schema[key].secret = true;
    }
  }
  if (Object.keys(headerTemplate).length) {
    mcpConfig.headerTemplate = headerTemplate;
  } else {
    // The browser opens only if the server asks for a sign-in.
    mcpConfig.auth = "oauth";
  }
  return { mcpConfig, credentialSchema: schema };
}

/** "io.github.jo/x" → "jo"; "com.figma.mcp/mcp" → "mcp.figma.com". */
function makerOf(name) {
  const space = String(name).split("/")[0];
  const git = /^io\.(github|gitlab)\.(.+)$/.exec(space);
  return git ? git[2] : space.split(".").reverse().join(".");
}

/** Where to read about a server: its code, its website, or its package. */
function moreOf(s) {
  const pkg = (s.packages || []).map((p) => {
    if (!p || !PACKAGE.test(p.identifier || "")) return null;
    if (p.registryType === "npm") {
      return `https://www.npmjs.com/package/${p.identifier}`;
    }
    return p.registryType === "pypi"
      ? `https://pypi.org/project/${p.identifier}/`
      : null;
  });
  for (const link of [s.repository && s.repository.url, s.websiteUrl, ...pkg]) {
    try {
      const url = new URL(link);
      if (url.protocol !== "https:" || url.username || url.password) continue;
      return url.href.replace(/\.git$/, "");
    } catch {
      // Not a web address: try the next.
    }
  }
  return null;
}

/** The registry's reply → servers Dash can connect, best match first. */
function toApps(json, query) {
  const q = query.toLowerCase();
  const out = [];
  const seen = new Set();
  for (const row of (json && json.servers) || []) {
    const s = row && row.server;
    if (!s || !s.name || seen.has(s.name)) continue;
    const found =
      (s.remotes || []).map(fromRemote).find(Boolean) ||
      (s.packages || []).map(fromPackage).find(Boolean);
    if (!found) continue;
    seen.add(s.name);
    const own = s.name.split("/").pop();
    const name = String(s.title || own).slice(0, 60);
    // The company itself: its registry name is tied to its web domain.
    const site = makerOf(s.name).split(".").slice(-2)[0];
    const rank =
      !/^io\.git(hub|lab)\./.test(s.name) && site === q
        ? -1
        : [name, own].some((n) => n.toLowerCase() === q)
          ? 0
          : [name, own].some((n) => n.toLowerCase().startsWith(q))
            ? 1
            : name.toLowerCase().includes(q)
              ? 2
              : 3;
    out.push({
      id: s.name,
      name,
      maker: makerOf(s.name),
      description: String(s.description || "").slice(0, 200),
      more: moreOf(s),
      ...found,
      rank,
    });
  }
  return out
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX)
    .map(({ rank, ...a }) => a);
}

/** @returns {Promise<{ servers: object[] } | { error: true, message }>} */
async function searchApps(query, deps = {}) {
  const q = String(query || "")
    .trim()
    .slice(0, 80);
  if (q.length < 2) return { servers: [] };
  try {
    // It looks for the text as one piece: ask for the longest word, and keep
    // the servers that have them all.
    const words = q.toLowerCase().split(/\s+/);
    const longest = [...words].sort((a, b) => b.length - a.length)[0];
    // It answers in name order, so the best match can be on a later page.
    const rows = [];
    let cursor = "";
    for (let page = 0; page < PAGES; page++) {
      const json = await searchRegistry(longest, {
        ...deps,
        latest: true,
        limit: 100,
        cursor,
      });
      rows.push(...(json.servers || []));
      cursor = (json.metadata && json.metadata.nextCursor) || "";
      if (!cursor) break;
    }
    const hits = rows.filter(({ server: s } = {}) => {
      const text = s && [s.name, s.title, s.description].join(" ");
      return text && words.every((w) => text.toLowerCase().includes(w));
    });
    return { servers: toApps({ servers: hits }, q) };
  } catch (e) {
    return { error: true, message: e.message };
  }
}

module.exports = { searchApps, toApps };
