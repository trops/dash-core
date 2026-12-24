/**
 * providerReach.js — a check that calls a provider's tools can only reach
 * an MCP provider Dash runs (DASH-202). A Claude connector is reached only
 * by a bot's AI run, so a check (no AI) never can; one that isn't connected
 * or isn't on the Providers page can't be reached either. Retrying the bot
 * can't fix any of these: they're setup, said plainly, for the user.
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const CONNECTOR_CLASS = "connector";
const NOT_CONNECTED_RE = /^Server not connected\b/;

const str = (v) => (typeof v === "string" ? v.trim() : "");

/** Up to five names, quoted: ' "A", "B"'. */
const quotedList = (names) =>
  (names || [])
    .slice(0, 5)
    .map((n) => `"${n}"`)
    .join(", ");

/**
 * What a check says when it names a Claude connector, in plain words
 * (DASH-223), with the providers it could use instead when known.
 */
function connectorCheckText(name, choices = []) {
  const instead =
    choices && choices.length
      ? ` Use one of your MCP connections instead: ${quotedList(choices)}.`
      : " Use one of your MCP connections instead.";
  return `This check reads "${name}", which is a Claude connector. Only a bot's AI can use a Claude connector; a check can't.${instead}`;
}

function notConnectedText(name) {
  return `${name} isn't connected, so this check can't reach it. Check it on the Connections page, then run the check again.`;
}

function missingText(name) {
  return `${name} isn't on the Connections page, so this check can't reach it. Add it there, or pick a connection you have.`;
}

/** The provider a check's settings name (`server`), or "". */
function checkServerOf(check) {
  return check && typeof check === "object" ? str(check.server) : "";
}

/**
 * Every provider a check's settings name (DASH-223): a tool or built-in
 * check's `server`, a helper's `with.provider`, a package's
 * `inputs.provider`, and each recipe step's `with.provider`.
 */
function checkProvidersOf(check) {
  if (!check || typeof check !== "object") return [];
  const out = [];
  const add = (v) => {
    const s = str(v);
    if (s && !out.includes(s)) out.push(s);
  };
  add(check.server);
  if (check.with && typeof check.with === "object") add(check.with.provider);
  if (check.inputs && typeof check.inputs === "object")
    add(check.inputs.provider);
  for (const s of Array.isArray(check.steps) ? check.steps : []) {
    if (s && s.with && typeof s.with === "object") add(s.with.provider);
  }
  return out;
}

/** The tracker helpers a check uses that read a provider (DASH-223). */
function trackerHelpersOf(check) {
  if (!check || typeof check !== "object") return [];
  const steps =
    check.kind === "helper"
      ? [{ use: check.use, with: check.with }]
      : Array.isArray(check.steps)
        ? check.steps
        : [];
  return steps.filter((s) => s && /^tracker\./.test(str(s.use)));
}

/** A tool call's answer when its provider can't be reached. */
function unreachable(text) {
  return { isError: true, text, unreachable: true };
}

/** Whether a tool call's error says its server isn't connected. */
function isNotConnected(text) {
  return NOT_CONNECTED_RE.test(str(text));
}

/**
 * What's wrong with a bot's checks given the user's connectors (names of
 * providers with providerClass "connector"): one message per check that
 * names one.
 */
function connectorCheckErrors(checks, connectors, connections = null) {
  const names = new Set((connectors || []).map((n) => String(n)));
  if (!checks || !Array.isArray(checks.steps)) return [];
  const all = Array.isArray(connections) ? connections.map(String) : null;
  // What it could use instead: the user's providers that aren't connectors.
  const choices = all ? all.filter((n) => !names.has(n)) : [];
  const out = [];
  const push = (text) => {
    if (!out.includes(text)) out.push(text);
  };
  for (const s of checks.steps) {
    if (!s || s.kind !== "check") continue;
    const label = s.name ? `"${s.name}"` : "A check";
    for (const name of checkProvidersOf(s.check)) {
      if (names.has(name)) {
        push(`${label}: ${connectorCheckText(name, choices)}`);
      } else if (all && !all.includes(name)) {
        // DASH-223: a provider the user doesn't have can't be reached.
        push(
          `${label} reads "${name}", which isn't on your Connections page. ${choices.length ? `Use one you have: ${quotedList(choices)}.` : "Add it there first."}`,
        );
      }
    }
    // A tracker helper with no provider reads "jira", which is rarely a
    // provider's name: say which to pick.
    for (const h of trackerHelpersOf(s.check)) {
      if (!str(h.with && h.with.provider)) {
        push(
          `${label} uses ${str(h.use)}, which needs a connection to read the tracker: set its connection${choices.length ? ` to one of ${quotedList(choices)}` : ""}.`,
        );
      }
    }
  }
  return out;
}

const STEP_LABELS = { setup: "Setup", teardown: "Teardown", always: "Always" };

/**
 * The same for a bot's setup, teardown and always steps (DASH-244): a tool
 * step runs with no AI, so it can't reach a Claude connector either, nor a
 * provider that isn't on the Providers page. Said at save, not mid-job.
 */
function connectorStepErrors(def, connectors, connections = null) {
  const names = new Set((connectors || []).map((n) => String(n)));
  const all = Array.isArray(connections) ? connections.map(String) : null;
  const choices = all ? all.filter((n) => !names.has(n)) : [];
  const out = [];
  for (const which of Object.keys(STEP_LABELS)) {
    const list = def && Array.isArray(def[which]) ? def[which] : [];
    for (const s of list) {
      if (!s) continue;
      const label = `${STEP_LABELS[which]} step "${str(s.name) || "a step"}"`;
      const providers = [];
      const m = /^(.+?)\s*›\s*[A-Za-z0-9_.-]+$/.exec(str(s.tool));
      if (m) providers.push(m[1].trim());
      providers.push(...checkProvidersOf(s.check));
      for (const name of providers) {
        if (names.has(name)) {
          out.push(
            `${label} calls "${name}", which is a Claude connector. Only a bot's AI can use a Claude connector; a fixed step can't.${choices.length ? ` Use one of your MCP connections instead: ${quotedList(choices)}.` : " Use one of your MCP connections instead."}`,
          );
        } else if (all && !all.includes(name) && !name.startsWith("@")) {
          out.push(
            `${label} calls "${name}", which isn't on your Connections page. ${choices.length ? `Use one you have: ${quotedList(choices)}.` : "Add it there first."}`,
          );
        }
      }
    }
  }
  return out;
}

module.exports = {
  connectorStepErrors,
  CONNECTOR_CLASS,
  connectorCheckText,
  notConnectedText,
  missingText,
  checkServerOf,
  checkProvidersOf,
  unreachable,
  isNotConnected,
  connectorCheckErrors,
};
