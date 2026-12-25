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
 * Whether a widget that declares `need` ({ type, providerClass }) can use
 * this provider: the same service, and the kind it was written for. One
 * written for a key can't use a connection that only gives tools, nor the
 * other way round. No (known) kind declared: any. And it's the connector the
 * widget was built with, with its tools, as far as both are known (a tool
 * that's only turned off is `fitOf`'s "off").
 */
export const canUseProvider = (need, provider) => {
  if (!need || !provider || provider.type !== need.type) return false;
  const { providerClass } = withKnownClass(need);
  return (
    (!providerClass ||
      (provider.providerClass || "credential") === providerClass) &&
    fitOf(need, provider) !== "no"
  );
};

/** What such a widget needs, for when none of the user's will do. */
export const neededKind = (need) =>
  ({
    credential: "one that holds the API key itself",
    mcp: "one that gives it tools",
    websocket: "a live data one",
  })[withKnownClass(need || {}).providerClass] || "another one";
