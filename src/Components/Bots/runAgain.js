import { askAgain } from "../../utils/leadAsk";

/**
 * Give a bot, or a team's lead, a run's prompt again.
 * @param {string} [askedAs]  what you typed, when the lead was given more
 *   (the conversation before it): names the new run's job (DASH-370)
 */
export function runAgain(bot, isLead, prompt, askedAs = null) {
  const api =
    typeof window !== "undefined" && window.mainApi
      ? window.mainApi.bots
      : null;
  if (!api || !bot) return;
  if (isLead && askedAs) {
    askAgain(api, { leadId: bot.id, request: prompt, title: askedAs });
  } else if (isLead) api.askLead(bot.id, prompt || "", false);
  else api.run(bot.id, prompt || "", false);
}

/**
 * Can this finished question be run again from its details? A failed run
 * offers it with what went wrong, and so does one that shows warnings.
 */
export function offersRunAgain(run, showsWarnings) {
  return (
    !!run.prompt &&
    ["completed", "interrupted"].includes(run.status) &&
    !showsWarnings
  );
}
