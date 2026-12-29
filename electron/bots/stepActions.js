/**
 * stepActions.js — what a connection can do, for a fixed step (TEAM-018
 * AC38, AC39): each of its tools in plain words, what it takes, and whether
 * it only looks. Pure.
 */
"use strict";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** "createJiraIssue" / "create_pull_request" → "Create pull request". */
function plainName(name) {
  const words = String(name || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.:/]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/** The first sentence of a tool's description, short enough for a row. */
function firstSentence(text, max = 140) {
  const t = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  const s = (/^.*?[.!?](?=\s|$)/.exec(t) || [t])[0].replace(/\.$/, "");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Does its service say it only looks? Nothing else counts (AC39). */
const onlyLooks = (tool) =>
  !!(tool && isObj(tool.annotations) && tool.annotations.readOnlyHint === true);

/** One tool as the step editor shows it. */
function actionOf(tool) {
  const schema = tool.inputSchema || tool.input_schema || {};
  const said =
    (isObj(tool.annotations) && tool.annotations.title) || tool.title || "";
  return {
    name: tool.name,
    title: String(said).trim() || plainName(tool.name),
    what: firstSentence(tool.description),
    looks: onlyLooks(tool),
    inputs: isObj(schema) ? schema : {},
    ...(isObj(tool.outputSchema) ? { gives: tool.outputSchema } : {}),
  };
}

/** A connection's tools as actions, the ones it's allowed, by title. */
function actionsOf(tools, allowed = null) {
  return (Array.isArray(tools) ? tools : [])
    .filter((t) => t && t.name)
    .filter((t) => !Array.isArray(allowed) || allowed.includes(t.name))
    .map(actionOf)
    .sort((a, b) => a.title.localeCompare(b.title));
}

module.exports = { actionOf, actionsOf, firstSentence, onlyLooks, plainName };
