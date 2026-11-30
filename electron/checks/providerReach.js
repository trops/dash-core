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

/** What a check says when it names a Claude connector. */
function connectorCheckText(name) {
  return `${name} is a Claude connector: only a bot's AI run can reach it, not a check. Pick an MCP provider for this check.`;
}

function notConnectedText(name) {
  return `${name} isn't connected, so this check can't reach it. Check it on the Providers page, then run the check again.`;
}

function missingText(name) {
  return `${name} isn't on the Providers page, so this check can't reach it. Add it there, or pick a provider you have.`;
}

/** The provider a check's settings name (`server`), or "". */
function checkServerOf(check) {
  return check && typeof check === "object" ? str(check.server) : "";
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
function connectorCheckErrors(checks, connectors) {
  const names = new Set((connectors || []).map((n) => String(n)));
  if (!names.size || !checks || !Array.isArray(checks.steps)) return [];
  const out = [];
  for (const s of checks.steps) {
    if (!s || s.kind !== "check") continue;
    const server = checkServerOf(s.check);
    if (server && names.has(server)) {
      const text = connectorCheckText(server);
      if (!out.includes(text)) out.push(text);
    }
  }
  return out;
}

module.exports = {
  CONNECTOR_CLASS,
  connectorCheckText,
  notConnectedText,
  missingText,
  checkServerOf,
  unreachable,
  isNotConnected,
  connectorCheckErrors,
};
