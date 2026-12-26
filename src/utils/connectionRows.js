/**
 * connectionRows.js — each connection a widget uses and what's left to do
 * about it (mcp-providers PRD, "Setting up a widget's connections"). Pure.
 */
import {
  canUseProvider,
  getUserConfigurableProviders,
  kindNeeded,
} from "./providerUtils";
import { providerList } from "./serviceAccounts";

/**
 * @param {object[]} declared  the widget's `providers`
 * @param {(type: string, need: object) => string|null} resolve  what it runs
 *   on (providerResolution.resolveProviderName)
 * @returns {{ need, resolved: string|null, options: object[],
 *   state: "ready"|"choose"|"setup"|"unnamed" }[]}  "unnamed": it doesn't
 *   say which connection it was made for, so there is none to set up
 */
export function connectionRows(declared, resolve, appProviders) {
  const all = providerList(appProviders);
  return getUserConfigurableProviders(declared)
    .filter((need) => need.type)
    .map((need) => {
      const resolved = resolve(need.type, need) || null;
      const options = all.filter((p) => canUseProvider(need, p));
      const missing =
        kindNeeded(need) === "mcp" && !need.connector ? "unnamed" : "setup";
      const state = resolved ? "ready" : options.length ? "choose" : missing;
      return { need, resolved, options, state };
    });
}

/** The one to say it can't be set up for: only its author can fix that. */
export const cantSetUp = (rows) =>
  rows.find((r) => r.need.required === true && r.state === "unnamed") || null;

/** Whether the widget has to wait: a required one isn't there. */
export const isHeldBack = (rows) =>
  rows.some((r) => r.need.required === true && r.state !== "ready");
