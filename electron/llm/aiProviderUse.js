/**
 * aiProviderUse.js — what runs on an AI provider (DASH-356), or as a
 * provider profile says (DASH-369): bots, leads, Create jobs, and whether
 * it's the default. Pure.
 */
"use strict";

const {
  JOBS,
  JOB_NAMES,
  backendProvider,
  defaultFor,
  jobOf,
  readAi,
} = require("../bots/aiDefaults");
const { aiProviderOf } = require("../bots/aiPick");
const { usesNoAi } = require("../bots/providerFits");

/**
 * @param {string} providerId
 * @param {{ bots: object[], settings: object }} dash  every profile's bots,
 *   and the bot settings
 * @returns {{ kind: "default"|"profile"|"bot"|"lead"|"job",
 *   id: string|null, name: string }[]}
 */
function aiProviderUse(providerId, { bots, settings }) {
  const ai = readAi(settings);
  const used =
    backendProvider(ai) === providerId
      ? [{ kind: "default", id: null, name: "Default" }]
      : [];
  for (const p of ai.profiles) {
    if (p.provider !== providerId) continue;
    used.push({ kind: "profile", id: p.id, name: `${p.name} (profile)` });
  }
  return [
    ...used,
    ...defaultsWhere(ai, (d) => d.provider === providerId),
    ...botsWhere(bots, (bot) => aiProviderOf(bot, ai) === providerId),
  ];
}

const defaultsWhere = (ai, test) =>
  JOBS.filter((job) => test(ai.defaults[job])).map((job) => ({
    kind: "default",
    id: null,
    name: `${JOB_NAMES[job]} default`,
  }));

const botsWhere = (bots, test) =>
  bots
    .filter((bot) => bot && !usesNoAi(bot) && test(bot))
    .map((bot) => {
      const job = jobOf(bot);
      if (job === "bots" || job === "leads") {
        const kind = job === "leads" ? "lead" : "bot";
        return { kind, id: bot.id, name: bot.name };
      }
      return { kind: "job", id: bot.id, name: JOB_NAMES[job] || bot.name };
    });

/** The profile a bot runs as: its own, or its job's default's. */
function profileOf(bot, ai) {
  if (bot.aiProfile) return bot.aiProfile;
  if (bot.model || bot.provider) return null;
  return defaultFor(bot, ai).aiProfile || null;
}

/** What uses a provider profile, as aiProviderUse says it. */
function aiProfileUse(profileId, { bots, settings }) {
  const ai = readAi(settings);
  return [
    ...defaultsWhere(ai, (d) => d.aiProfile === profileId),
    ...botsWhere(bots, (bot) => profileOf(bot, ai) === profileId),
  ];
}

module.exports = { aiProfileUse, aiProviderUse, profileOf };
