/**
 * sentBack.js: a try you sent back at a "You approve" stop, in a job's
 * checks and log. It's your move, with your note, not a check that failed.
 * Pure.
 */

/**
 * Try `round` as its checks' earlier line when you sent it back, or null.
 * @param {object[]} history  the task's records
 * @param {Map}      roundOf  each record's try
 * @param {object[]} checks   the bot's checks (the stop's name)
 */
export function sentBackTry(history, roundOf, round, checks = []) {
  const sent = (history || []).find(
    (h) =>
      h &&
      h.by === "you" &&
      h.status === "send-back" &&
      roundOf.get(h) === round,
  );
  if (!sent) return null;
  const stop = checks.find((c) => c.id === sent.stepId);
  return {
    round,
    sentBack: true,
    name: (stop && stop.name) || "",
    reason: sent.summary || "",
    at: sent.at || null,
    then: null,
  };
}

/** A retry's line: your note's (botChecks' prompt says so), or a check's. */
export function retryText(who, told = "") {
  return /^The user sent it back: /m.test(told || "")
    ? `${who} tried again, with your note`
    : `${who} tried again, told what failed`;
}
