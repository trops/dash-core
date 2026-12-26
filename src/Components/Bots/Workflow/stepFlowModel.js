/**
 * What an opened step says (bot-teams TEAM-018 AC28, AC32): its flow's
 * words, and what each If it fails does. Pure.
 */
import { plural } from "./workflowModel";
import { wayNames } from "../../Messages/messageWays";

export const triesOf = (bot) =>
  Number(bot && bot.checks && bot.checks.maxTries) || 3;

/** Sent back to the same bot at most this many times per job (sendBack.js). */
const MAX_SENDS = 3;

/** "back to Planner", "asks me (Telegram)" at a check's If it fails. */
export function failSays(step, saved, settings) {
  if (step.fail === "ask")
    return `asks me (${wayNames((saved && saved.askIn) || null, settings)})`;
  if (step.fail === "keep") return "keeps going";
  if (step.fail === "stop") return "stops the job";
  return `back to ${step.back}`;
}

/** "Goes on to Coder", or "The job is finished" after the last bot. */
export const passSays = (next) =>
  next ? `Goes on to ${next}` : "The job is finished";

/**
 * What an If it fails does, in a sentence or two.
 * @param {string} fail  "back" | "ask" | "keep" | "stop"
 * @param {{ name, tries, to?, nextCheck?, nextBot? }} at  the bot's name and
 *   tries, the other bot it's sent back to, and what runs after this check
 */
export function whatItDoes(fail, { name, tries, to, nextCheck, nextBot }) {
  if (fail === "back" && to && to !== name)
    return `The work goes back to ${to} with what failed, then comes down the line again. After ${MAX_SENDS} times in one job, the step fails and the job stops.`;
  if (fail === "back")
    return tries < 2
      ? `${name} only has 1 try, so the step fails and the job stops. Give it more tries to let it fix the work.`
      : `${name} is told what failed and tries again, up to ${plural(tries, "try", "tries")} in all. If it still fails, the step fails and the job stops.`;
  if (fail === "ask")
    return `The job waits for you. You can send it back to ${name}, or close it, which fails the step.`;
  if (fail === "keep") {
    const on = nextCheck
      ? `the work goes on to the next check, "${nextCheck}",`
      : nextBot
        ? `the work goes on to ${nextBot}`
        : "the job finishes";
    return `Nothing gets fixed. The problem is noted on the job, and ${on} as if it had passed.`;
  }
  return `The job ends here. ${name} doesn't try again${nextBot ? `, and ${nextBot} never gets the work` : ""}.`;
}
