import { TRACKER_INFO } from "../../../utils/trackerSetting";

/**
 * The provider a check reads (a tracker check's **Provider**): one of the
 * user's, picked by name. The package only knows the service ("jira"), so
 * it's always this bot's to choose, a package's check too (bot-teams
 * TEAM-018 AC26). Pure.
 */

const KEY = "provider";
/** What to reach the user's own account with, never the package's to say. */
const ACCOUNT = [KEY, "cloudId"];

export const isProvider = (input) => !!input && input.key === KEY;
export const isAccount = (input) => !!input && ACCOUNT.includes(input.key);

/** The providers a check can call: a Claude connector is a bot's AI's only. */
export const callable = (sources) =>
  Array.isArray(sources) ? sources.filter((s) => s && !s.connector) : null;

/** The user's one provider for the service it names, or "". */
export function providerFor(input, sources) {
  const list = callable(sources) || [];
  const want = String(input.default || "").trim();
  const exact = list.find((s) => s.name === want);
  if (exact) return exact.name;
  const info = TRACKER_INFO[want.toLowerCase()];
  const same = list.filter((s) =>
    info && info.match
      ? info.match.test(s.type || "")
      : !!want && s.type === want,
  );
  return same.length === 1 ? same[0].name : "";
}

/** A new check's first values: its provider, when there's just one. */
export function firstValues(check, sources) {
  const input = ((check && check.inputs) || []).find(isProvider);
  const name = input ? providerFor(input, sources) : "";
  return name ? { [KEY]: name } : {};
}

/** Whether a provider input still names none of the user's. */
export const lacksProvider = (input, value, sources) => {
  const list = callable(sources);
  return !!list && isProvider(input) && !list.some((s) => s.name === value);
};
