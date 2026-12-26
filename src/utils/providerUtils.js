import { fitOf } from "./connectionFit";

/**
 * Return the subset of provider declarations that are user-configurable
 * (anything except `providerClass: "api"`, which is satisfied by the
 * app itself and not picked per widget).
 *
 * Tolerates malformed input: if the array contains `null`/`undefined`
 * slots (occasionally seen after a widget install where the registry
 * ships a sparse `providers` array), those entries are dropped instead
 * of crashing the whole renderer. Without the null-guard, any caller
 * inside a React `useMemo` (e.g. the Widgets page's provider lists)
 * throws at mount and takes the Widgets page down with it.
 *
 * A declared class Dash doesn't know is read as the one it means
 * ("credentials" → "credential"), else as not declared (any class), so a
 * misspelt class never hides the user's connections (John, 2026-12-24).
 */
const CLASSES = ["credential", "mcp", "websocket", "connector", "api"];
const withKnownClass = (p) => {
  if (!p.providerClass || CLASSES.includes(p.providerClass)) return p;
  const word = String(p.providerClass).trim().toLowerCase();
  const { providerClass: _unknown, ...rest } = p;
  const known = CLASSES.find((c) => word === c || word === `${c}s`);
  return known ? { ...rest, providerClass: known } : rest;
};

export const getUserConfigurableProviders = (providers) => {
  if (!Array.isArray(providers)) return [];
  return providers
    .filter(Boolean)
    .map(withKnownClass)
    .filter((p) => p.providerClass !== "api");
};

/**
 * The kind of connection a widget needs. What its code does counts before
 * what its config says: one that calls tools needs a tool connection, even
 * if it declares a key (mcp-providers PRD, 2026-12-26).
 */
export const kindNeeded = (need) =>
  need && (need.usesTools || need.connector)
    ? "mcp"
    : withKnownClass(need || {}).providerClass;

/**
 * Whether a widget that declares `need` can use this provider. One it names:
 * that connector. Else the same service, the kind it needs (none known: any)
 * and the connector it was built with, as far as known. Either way with its
 * tools (one that's only turned off is `fitOf`'s "off").
 */
export const canUseProvider = (need, provider) => {
  if (!need || !provider) return false;
  if (!need.named && provider.type !== need.type) return false;
  const kind = kindNeeded(need);
  return (
    (!kind || (provider.providerClass || "credential") === kind) &&
    fitOf(need, provider) !== "no"
  );
};

/** What such a widget needs, for when none of the user's will do. */
export const neededKind = (need) =>
  ({
    credential: "one that holds the API key itself",
    mcp: "one that gives it tools",
    websocket: "a live data one",
  })[kindNeeded(need)] || "another one";
