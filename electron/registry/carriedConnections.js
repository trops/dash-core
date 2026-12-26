/**
 * carriedConnections.js — bots going out (a team file, a dashboard ZIP, the
 * registry) with a connection not every Dash can set up: what sets it up
 * goes along, under its maker's registry name (mcp-providers PRD,
 * "Publishing a connection of your own"). Never what the user filled in.
 */
"use strict";

const { OWN, REGISTRY_ID } = require("../mcp/connectorIdentity");
const { isRecipe, setupOf, toRecipe } = require("../mcp/connectionRecipe");
const { anyoneCanSetUp } = require("../bots/widgetConnectors");
const { ownIdFor, ownNeeds, whyNot } = require("./ownConnections");

/** The user's registry name, without asking the network; null signed out. */
function signedInAs() {
  try {
    const auth = require("../controller/registryAuthController");
    return (auth.getStoredToken() && auth.getStoredUsername()) || null;
  } catch (_e) {
    return null;
  }
}

/** Whether a connection needs its setup to go along. */
const isOwn = (p) =>
  !!(p && p.connector) &&
  (p.connector.id === OWN || !anyoneCanSetUp(p.connector.id));

/** What goes along with it: `{ connection }`, `{ problem }`, or neither. */
function carried(p, username = signedInAs()) {
  if (!isOwn(p)) return {};
  const { recipe, problem, detail } = toRecipe(p);
  if (problem) return { problem: whyNot(p.name, problem, detail) };
  const published = p.mcpConfig.registryId || p.connector.published;
  if (!published && !username) return {};
  const id = published || ownIdFor(p.type, username);
  return { connection: { id, name: p.name, recipe } };
}

/** The connections with what goes along, for buildTeamManifest. */
const withCarried = (providers) =>
  (providers || []).map((p) => {
    const { connection } = carried(p);
    return connection ? { ...p, carries: connection } : p;
  });

/** Why these bots can't go out: the connections only this Mac can run. */
function problemsOf(bots, providers) {
  const used = new Set(
    (bots || [])
      .filter((b) => b && b.role !== "lead")
      .flatMap((b) => b.mcpServers || []),
  );
  return (providers || [])
    .filter((p) => used.has(p.name))
    .map((p) => carried(p).problem)
    .filter(Boolean);
}

/** The same for a dashboard: its widgets' (by folder) and its bots'. */
function problemsIn(dirs, providers, bots = []) {
  const byName = new Map((bots || []).map((p) => [p.name, p]));
  for (const dir of dirs) {
    for (const p of ownNeeds(dir, providers)) {
      const { problem } = carried(p);
      if (problem) byName.set(problem.name, problem);
    }
  }
  return [...byName.values()];
}

/** One read from a file: only as this Dash would write it, else nothing. */
function readCarried(c) {
  if (!c || typeof c !== "object" || !REGISTRY_ID.test(String(c.id)))
    return null;
  if (!isRecipe(c.recipe)) return null;
  const { server, fields, tools } = c.recipe;
  return {
    id: c.id.toLowerCase(),
    name: String(c.name || c.id.split("/")[1]).slice(0, 100),
    recipe: { server, fields, tools: tools || [] },
  };
}

/** `{ connection, setup }` for a bot that has none for it yet. The file says
 * whose it is, which nobody checked, so its setup names no maker. */
function setupFrom(c) {
  const setup = c && setupOf(c.id, { ...c.recipe, name: c.name });
  return setup ? { connection: c, setup: { ...setup, maker: null } } : {};
}

/** A bot's service as a file has it. */
function readProvider(p) {
  const tools = p && Array.isArray(p.tools) ? [...p.tools] : null;
  const connection = readCarried(p && p.connection);
  return { type: p && p.type, tools, ...(connection ? { connection } : {}) };
}

/** A service an installed bot needs, with what came along for it. */
const declaredBy = (embedded) => (type) => ({
  type,
  ...setupFrom(embedded.providers.find((p) => p.type === type).connection),
});

module.exports = {
  declaredBy,
  readProvider,
  withCarried,
  problemsOf,
  problemsIn,
  readCarried,
  setupFrom,
};
