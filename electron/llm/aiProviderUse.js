/**
 * aiProviderUse.js — what runs on an AI provider (DASH-356): its bots,
 * leads, Create jobs, and whether it's the default. Pure.
 */
"use strict";

const {
  JOB_NAMES,
  backendProvider,
  jobOf,
  readAi,
} = require("../bots/aiDefaults");
const { isHelper, isJobStep } = require("../bots/botJobs");
const { runsProgram } = require("../bots/programBot");
const { resolveBotProviderId } = require("../bots/runProvider");

/** Runs a program, not an AI: on no provider. */
const usesNoAi = (bot) => runsProgram(bot) || isHelper(bot) || isJobStep(bot);

/**
 * @param {string} providerId
 * @param {{ bots: object[], settings: object }} dash  every profile's bots,
 *   and the bot settings
 * @returns {{ kind: "default"|"bot"|"lead"|"job", id: string|null,
 *   name: string }[]}
 */
function aiProviderUse(providerId, { bots, settings }) {
  const fallback = backendProvider(readAi(settings));
  const used =
    fallback === providerId
      ? [{ kind: "default", id: null, name: "Default" }]
      : [];
  for (const bot of bots) {
    if (!bot || usesNoAi(bot)) continue;
    if (resolveBotProviderId(bot, fallback) !== providerId) continue;
    const job = jobOf(bot);
    if (job === "bots" || job === "leads") {
      const kind = job === "leads" ? "lead" : "bot";
      used.push({ kind, id: bot.id, name: bot.name });
    } else {
      used.push({ kind: "job", id: bot.id, name: JOB_NAMES[job] || bot.name });
    }
  }
  return used;
}

module.exports = { aiProviderUse };
