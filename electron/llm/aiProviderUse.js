/**
 * aiProviderUse.js — what runs on an AI provider (DASH-356): its bots,
 * leads, Create jobs, and whether it's the default. Pure.
 */
"use strict";

const {
  JOBS,
  JOB_NAMES,
  backendProvider,
  jobOf,
  readAi,
} = require("../bots/aiDefaults");
const { aiProviderOf } = require("../bots/aiPick");
const { usesNoAi } = require("../bots/providerFits");

/**
 * @param {string} providerId
 * @param {{ bots: object[], settings: object }} dash  every profile's bots,
 *   and the bot settings
 * @returns {{ kind: "default"|"bot"|"lead"|"job", id: string|null,
 *   name: string }[]}
 */
function aiProviderUse(providerId, { bots, settings }) {
  const ai = readAi(settings);
  const used =
    backendProvider(ai) === providerId
      ? [{ kind: "default", id: null, name: "Default" }]
      : [];
  for (const job of JOBS) {
    if (ai.defaults[job].provider !== providerId) continue;
    used.push({
      kind: "default",
      id: null,
      name: `${JOB_NAMES[job]} default`,
    });
  }
  for (const bot of bots) {
    if (!bot || usesNoAi(bot)) continue;
    if (aiProviderOf(bot, ai) !== providerId) continue;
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
