/**
 * connectionRecipe.js — a connection of the user's own as others can set it
 * up (mcp-providers PRD, "Publishing a connection of your own"): what to run
 * or reach, the fields to fill in, its tool names. Never a value the user
 * filled in: a recipe that would hold one is refused.
 *
 * The registry checks the same (dash-registry, connectionRules.ts).
 */
"use strict";

const { packageRun } = require("./connectorIdentity");
const { formatFieldName, isLikelySecret } = require("../../src/utils/mcpUtils");

const FIELD = /\{\{([^{}]+)\}\}/g;
const FIELD_KEY = /^[A-Za-z][A-Za-z0-9_]{0,59}$/;
const HEADER_VALUE = /^([A-Za-z]+ )?\{\{[A-Za-z][A-Za-z0-9_]{0,59}\}\}$/;
const ONE_FIELD = /^\{\{[A-Za-z][A-Za-z0-9_]{0,59}\}\}$/;
const PACKAGE =
  /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*((@|==)[0-9A-Za-z][\w.-]*)?$/;
const COMMAND = /^[A-Za-z0-9][\w.-]{0,79}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,79}$/;
// Variables that change how a program is started, not what it's told.
const UNSAFE_ENV =
  /^(PATH|HOME|SHELL|IFS|ENV|BASH_ENV|NODE_|NPM_|UV_|PIP|PYTHON|LD_|DYLD_|ELECTRON_|GIT_|SSH_|HTTPS?_PROXY|ALL_PROXY|SSL_)/i;
// "/Users/me/x", "~/x", "./x", "C:\x", "--dir=/x", "file:…"
const ON_THIS_COMPUTER =
  /^(--?[\w-]+=)?(~[\\/]|\.{0,2}\/|[A-Za-z]:[\\/]|file:)/;
const KEY_NAME = /key|token|secret|passw|pwd|auth|credential|bearer/i;

const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
/** Long, with letters and digits: how a key looks. */
const looksLikeKey = (s) =>
  /^(sk|pk|ghp|gho|ghs|xox[a-z]|pat|glpat|AKIA)[-_A-Z0-9]/.test(s) ||
  (/^[\w.~+=-]{20,}$/.test(s) && /\d/.test(s) && /[A-Za-z]/.test(s));

function isLocalHost(host) {
  const h = String(host)
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  return (
    h === "localhost" ||
    /\.(localhost|local)$/.test(h) ||
    /^127\./.test(h) ||
    ["0.0.0.0", "::", "::1"].includes(h) ||
    h.startsWith("::ffff:")
  );
}

/** Why an address can't go out ("localhost", "value", "http"), or null. */
function addressProblem(address) {
  let url;
  try {
    url = new URL(
      String(address)
        .replace(/^\{\{[^{}]+\}\}/, "https://x.example")
        .replace(FIELD, "x"),
    );
  } catch (_e) {
    return "address";
  }
  if (isLocalHost(url.hostname)) return "localhost";
  if (url.protocol !== "https:") return "http";
  if (url.username || url.password) return "value";
  for (const [k, v] of url.searchParams) {
    if (v !== "x" && (KEY_NAME.test(k) || looksLikeKey(v))) return "value";
  }
  return url.pathname.split("/").some(looksLikeKey) ? "value" : null;
}

const refuse = (problem, detail) => ({ problem, ...(detail && { detail }) });

function packageServer(c) {
  const run = packageRun(c.command, c.args);
  if (!run || !PACKAGE.test(run.spec)) return refuse("file");
  const rest = [...run.rest];
  const command = run.flagged ? rest.shift() : null;
  if (run.flagged && !COMMAND.test(command || "")) return refuse("file");
  const mapping = c.argsMapping || {};
  const args = rest.map((a) => {
    let out = a;
    for (const [key, how] of Object.entries(mapping)) {
      if (how && how.placeholder) {
        out = out.split(how.placeholder).join(`{{${key}}}`);
      }
    }
    return out;
  });
  // Added after the rest when it starts.
  for (const [key, how] of Object.entries(mapping)) {
    if (!how || how.type !== "interpolate") args.push(`{{${key}}}`);
  }
  for (const [i, a] of args.entries()) {
    if (ON_THIS_COMPUTER.test(a)) return refuse("file");
    const inline = /^(--?[\w-]+)=(.+)$/.exec(a);
    // What a key usually follows: "--api-key", "Authorization:", "Bearer".
    const before = inline ? inline[1] : args[i - 1] || "";
    const value = inline ? inline[2] : a;
    if (/^https?:\/\//i.test(value)) {
      const why = addressProblem(value);
      if (why && why !== "http") return refuse(why);
      continue;
    }
    if (value.includes("{{") || (!inline && a.startsWith("-"))) continue;
    if (looksLikeKey(value) || KEY_NAME.test(before)) {
      return refuse("value");
    }
  }
  if (Object.keys(c.staticEnv || {}).length) return refuse("value");
  const env = {};
  for (const [name, key] of Object.entries(c.envMapping || {})) {
    if (!ENV_NAME.test(name) || UNSAFE_ENV.test(name)) {
      return refuse("variable", name);
    }
    env[name] = String(key);
  }
  return {
    server: {
      kind: "package",
      runner: run.npm ? "npx" : "uvx",
      package: run.spec,
      ...(command ? { command } : {}),
      ...(args.length ? { args } : {}),
      ...(Object.keys(env).length ? { env } : {}),
    },
  };
}

function urlServer(c) {
  const why = addressProblem(c.url);
  if (why) return refuse(why);
  const headers = c.headerTemplate || {};
  for (const [name, value] of Object.entries(headers)) {
    if (!/^([A-Za-z]+ )?\{\{[^{}]+\}\}$/.test(String(value))) {
      return refuse("header", name);
    }
  }
  const signsIn = c.auth === "oauth" || !!c.oauth;
  const { scopes, clientId, clientSecret } = c.oauth || {};
  return {
    server: {
      kind: "url",
      url: c.url,
      ...(Object.keys(headers).length ? { headers } : {}),
      ...(signsIn
        ? {
            oauth: {
              ...(scopes ? { scopes } : {}),
              // Each person's own app registration, never the user's.
              ...(clientId ? { clientId: "{{clientId}}" } : {}),
              ...(clientSecret ? { clientSecret: "{{clientSecret}}" } : {}),
            },
          }
        : {}),
    },
  };
}

/** The text a recipe's fields go into, and the fields a variable takes. */
const textsOf = (s) => [
  ...(s.args || []),
  s.url || "",
  ...Object.values(s.headers || {}),
  ...Object.values(s.oauth || {}),
];
const fieldsIn = (texts) =>
  texts.flatMap((t) => [...String(t).matchAll(FIELD)].map((m) => m[1]));

/**
 * @param {object} p  one of listProviders' ({ mcpConfig, credentials,
 *   toolNames })
 * @returns {{ recipe: { server, fields, tools } } |
 *   { problem: string, detail?: string }}
 */
function toRecipe(p) {
  const c = (p && p.mcpConfig) || {};
  if (p.providerClass !== "mcp" || c.authCommand || c.tokenRefresh) {
    return refuse("other");
  }
  const remote = c.transport === "streamable_http" || !!c.url;
  if (!remote && c.transport && c.transport !== "stdio") return refuse("other");
  const made = remote ? urlServer(c) : packageServer(c);
  if (made.problem) return made;

  // Field names as the registry takes them ("api-key" → api_key).
  const names = new Map();
  const rename = (k) => {
    if (!names.has(k)) {
      const clean = k
        .trim()
        .replace(/\W+/g, "_")
        .replace(/^[^A-Za-z]+/, "");
      names.set(k, FIELD_KEY.test(clean) ? clean : `field${names.size + 1}`);
    }
    return names.get(k);
  };
  const inText = new Set(fieldsIn(textsOf(made.server)));
  const keys = [...inText, ...Object.values(made.server.env || {})];
  keys.forEach(rename);
  const fill = (v) =>
    typeof v === "string"
      ? v.replace(FIELD, (_all, k) => `{{${rename(k)}}}`)
      : v;
  const each = (o) =>
    o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fill(v)]));
  const s = made.server;
  const server = {
    ...s,
    ...(s.args ? { args: s.args.map(fill) } : {}),
    ...(s.env
      ? {
          env: Object.fromEntries(
            Object.entries(s.env).map(([n, k]) => [n, rename(k)]),
          ),
        }
      : {}),
    ...(s.url ? { url: fill(s.url) } : {}),
    ...(s.headers ? { headers: each(s.headers) } : {}),
    ...(s.oauth ? { oauth: each(s.oauth) } : {}),
  };
  const values = p.credentials || {};
  const fields = [...new Set(keys)].map((k) => ({
    key: names.get(k),
    label: formatFieldName(k.trim()).slice(0, 80),
    ...(isLikelySecret(k) ? { secret: true } : {}),
    // It can't start without it, or the user's own needed it.
    ...(inText.has(k) || values[k] ? { required: true } : {}),
  }));

  // Whatever the checks above missed: nothing the user filled in goes out.
  const out = JSON.stringify(server);
  const filled = Object.values(values).filter(
    (v) => typeof v === "string" && v.trim().length >= 4,
  );
  if (filled.some((v) => out.includes(JSON.stringify(v.trim()).slice(1, -1)))) {
    return refuse("value");
  }
  const tools = (p.toolNames || p.allowedTools || []).filter(
    (t) => typeof t === "string" && t.trim() && t.length <= 200,
  );
  return { recipe: { server, fields, tools: tools.slice(0, 500) } };
}

/** Whether someone else's recipe is one Dash can use safely. */
function isRecipe(recipe) {
  if (!isRecord(recipe) || !isRecord(recipe.server)) return false;
  const { server: s, fields = [], tools = [] } = recipe;
  if (!Array.isArray(fields) || fields.length > 20) return false;
  if (!Array.isArray(tools) || tools.some((t) => typeof t !== "string")) {
    return false;
  }
  const good = (f) =>
    isRecord(f) && FIELD_KEY.test(f.key || "") && typeof f.label === "string";
  if (!fields.every(good)) return false;
  const known = fields.map((f) => f.key);
  if (s.kind === "url") {
    if (typeof s.url !== "string" || addressProblem(s.url)) return false;
    if (!Object.values(s.headers || {}).every((v) => HEADER_VALUE.test(v))) {
      return false;
    }
    const { clientId, clientSecret } = s.oauth || {};
    if ([clientId, clientSecret].some((v) => v && !ONE_FIELD.test(v))) {
      return false;
    }
  } else if (s.kind === "package") {
    if (!["npx", "uvx"].includes(s.runner)) return false;
    if (typeof s.package !== "string" || !PACKAGE.test(s.package)) return false;
    if (s.command !== undefined && !COMMAND.test(s.command)) return false;
    if (s.args !== undefined && !Array.isArray(s.args)) return false;
    if ((s.args || []).some((a) => typeof a !== "string")) return false;
    const env = Object.entries(s.env || {});
    if (env.some(([n]) => !ENV_NAME.test(n) || UNSAFE_ENV.test(n))) {
      return false;
    }
    if (env.some(([, k]) => !known.includes(k))) return false;
  } else {
    return false;
  }
  return fieldsIn(textsOf(s)).every((k) => known.includes(k));
}

/** What it runs or reaches, as one line. */
const runsOf = ({ server: s }) =>
  s.kind === "url"
    ? s.url
    : [s.runner, s.package, s.command, ...(s.args || [])]
        .filter(Boolean)
        .join(" ");

/** The server a recipe sets up: { mcpConfig, credentialSchema }, or null. */
function fromRecipe(id, recipe) {
  if (!isRecipe(recipe)) return null;
  const { server: s, fields = [] } = recipe;
  const credentialSchema = Object.fromEntries(
    fields.map((f) => [
      f.key,
      {
        displayName: f.label,
        ...(f.secret ? { secret: true } : {}),
        ...(f.required ? { required: true } : {}),
      },
    ]),
  );
  if (s.kind === "url") {
    return {
      credentialSchema,
      mcpConfig: {
        transport: "streamable_http",
        url: s.url,
        ...(s.headers ? { headerTemplate: s.headers } : {}),
        ...(s.oauth ? { auth: "oauth", oauth: s.oauth } : {}),
        registryId: id,
      },
    };
  }
  const args = s.args || [];
  const inArgs = [...new Set(fieldsIn(args))];
  const flag = s.command ? [s.runner === "npx" ? "-p" : "--from"] : [];
  return {
    credentialSchema,
    mcpConfig: {
      transport: "stdio",
      command: s.runner,
      args: [
        ...(s.runner === "npx" ? ["-y"] : []),
        ...flag,
        s.package,
        ...(s.command ? [s.command] : []),
        ...args,
      ],
      ...(s.env ? { envMapping: s.env } : {}),
      ...(inArgs.length
        ? {
            argsMapping: Object.fromEntries(
              inArgs.map((k) => [
                k,
                { type: "interpolate", placeholder: `{{${k}}}` },
              ]),
            ),
          }
        : {}),
      registryId: id,
    },
  };
}

/** What the connect window needs to set up a published connection. */
function setupOf(id, recipe) {
  const made = fromRecipe(id, recipe);
  if (!made) return null;
  const { server: s, tools = [], name } = recipe;
  const [scope, slug] = String(id).replace(/^@/, "").split("/");
  const pkg = s.kind === "package" && packageRun(s.runner, [s.package]);
  return {
    ...made,
    id,
    name: typeof name === "string" && name.trim() ? name.trim() : slug,
    maker: scope,
    tools: tools.length,
    ...(pkg
      ? {
          more: pkg.npm
            ? `https://www.npmjs.com/package/${pkg.name}`
            : `https://pypi.org/project/${pkg.name}/`,
        }
      : {}),
  };
}

module.exports = { toRecipe, fromRecipe, isRecipe, runsOf, setupOf };
