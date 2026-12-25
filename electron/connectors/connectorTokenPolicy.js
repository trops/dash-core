/**
 * connectorTokenPolicy.js — what one Dash provider's OpenConnector token may
 * do (DASH-351 spike, E2). Pure.
 *
 * The token is the second lock under Dash's own grants: it works for one
 * connected account and only for the actions the provider allows.
 *
 * OpenConnector reads an EMPTY allow list as "everything", so this never
 * sends one: no account or no allowed action is an error, not a wide token.
 * Its lists hold 128 rules at most; past that the token allows the whole
 * service and blocks the rest, and if neither list fits it refuses.
 */
"use strict";

const MAX_RULES = 128;

/** The account id OpenConnector gives a service that needs no key. */
const openAccountId = (service) => `${service}:default`;

/**
 * An action as a tool: its name says its app ("create_task_todoist"). Many
 * apps share names, and a bot gets only one tool of a name.
 */
const actionToolName = (action, service) => `${action.name}_${service}`;

/**
 * The actions a provider may use: its `allowedTools` (action names), or all
 * of the service's when it has no limit (null), as for any MCP provider.
 */
function allowedActionsOf(actions, allowedTools) {
  if (!Array.isArray(allowedTools)) return [...actions];
  const names = new Set(allowedTools);
  return actions.filter((a) => names.has(a.name));
}

/**
 * @param {{ service: string, connectionId: string,
 *   actions: Array<{ id: string, name: string }>,
 *   allowedTools?: string[]|null }} args  actions: all the service has
 */
function tokenPolicyFor({ service, connectionId, actions, allowedTools }) {
  if (!connectionId)
    throw new Error("This connection has no connected account.");
  const allowed = allowedActionsOf(actions, allowedTools);
  if (!allowed.length) {
    throw new Error("This connection has no allowed actions.");
  }
  const base = { allowedProxies: [], allowedConnections: [connectionId] };
  if (allowed.length <= MAX_RULES) {
    return {
      ...base,
      allowedActions: allowed.map((a) => a.id),
      blockedActions: [],
    };
  }
  const ok = new Set(allowed.map((a) => a.id));
  const blocked = actions.filter((a) => !ok.has(a.id)).map((a) => a.id);
  if (blocked.length > MAX_RULES) {
    throw new Error(
      `Too many actions to limit: allow at most ${MAX_RULES} of ${service}'s ${actions.length}, or all of them.`,
    );
  }
  return {
    ...base,
    allowedActions: [`${service}.*`],
    blockedActions: blocked,
  };
}

module.exports = {
  actionToolName,
  tokenPolicyFor,
  allowedActionsOf,
  openAccountId,
  MAX_RULES,
};
