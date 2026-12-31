/**
 * aiProfileMethods.js — provider profiles and changes to Settings › AI
 * models, for the bot controller (DASH-369). bots/aiProfiles.js has the
 * rules; here they meet the user's bots:
 *
 *   _changeAi       the AI settings after a change; refuses one that some
 *                   bots can't follow, unless they're to be kept as they are
 *   whoCantFollow   those bots, to ask the user first
 *   _aiResolved     the settings for the screens, with who uses a profile
 *   _shownThinking  how much a bot thinks, as a run records it
 *
 * Spread into botAiMethods; `this` is the controller.
 */
"use strict";

const { jobOf, mergeAiSettings, readAi } = require("../bots/aiDefaults");
const {
  dropProfile,
  profileById,
  putProfile,
  readProfiles,
  withProfile,
} = require("../bots/aiProfiles");
const { usesNoAi } = require("../bots/providerFits");
const { aiProfileUse, profileOf } = require("../llm/aiProviderUse");
const { lengthOf, levelOf } = require("../../src/utils/thinkingLevels");

const OWN = "own";

/** "Coder", "Coder and Reviewer", "Coder, Reviewer and Releaser". */
const names = (bots) => {
  const all = bots.map((b) => b.name);
  return all.length < 2
    ? all.join("")
    : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
};

module.exports = {
  /**
   * The AI settings with a patch applied: mergeAiSettings', and
   *   saveProfile: { id?, name, provider, model, thinking, answerLength }
   *   removeProfile: { id, to }  to: another profile's id, or "own": what
   *     used it keeps the same settings as its own
   *   keep: true  bots that can't follow stay on what they use now
   * @returns {{ ai: object, bots: { id: string, patch: object }[] }}
   */
  _planAi(patch) {
    const settings = this._store.getSettings();
    const { saveProfile, removeProfile, ...rest } = patch;
    let ai = mergeAiSettings(settings.ai, rest);
    const bots = [];
    if (saveProfile) ai = putProfile(ai, saveProfile).ai;
    if (removeProfile) {
      const { id, to = OWN } = removeProfile;
      if (!profileById(ai, id)) {
        throw new Error("That provider profile isn't there anymore.");
      }
      if (to !== OWN && (to === id || !profileById(ai, to))) {
        throw new Error("Choose what its bots use instead.");
      }
      const instead = (who, row) =>
        to === OWN ? this._asOwn(who, settings, row) : { aiProfile: to };
      const defaults = { ...ai.defaults };
      for (const [job, row] of Object.entries(defaults)) {
        if (row && row.aiProfile === id) {
          const next = instead(null, row);
          // Only what is set, as mergeAiSettings keeps a default.
          defaults[job] = Object.fromEntries(
            Object.entries(next).filter(([, v]) => v),
          );
        }
      }
      for (const bot of this._store.list()) {
        if (bot.aiProfile === id) {
          bots.push({ id: bot.id, patch: instead(bot, bot) });
        }
      }
      ai = dropProfile({ ...ai, defaults }, id);
    }
    return { ai, bots };
  },

  /**
   * What a row with a provider profile is, as settings of its own. For a
   * bot, the model it runs on is written out, so a default can't change it.
   */
  _asOwn(bot, settings, row) {
    const p = withProfile(row, settings.ai);
    const pick = bot ? this._modelPick(bot, settings) : null;
    const levels = pick ? this._levelsOn(bot, pick) : null;
    return {
      aiProfile: null,
      style: null,
      provider: p.provider || null,
      model: p.model || (pick && pick.model) || null,
      thinking: pick
        ? levelOf(pick.thinking, levels.levels) || levels.recommended
        : p.thinking || null,
      answerLength: pick ? pick.answerLength || "normal" : lengthOf(p),
    };
  },

  /** What keeps a bot on what it uses now, whatever `next` says. */
  _asNow(bot, settings, next) {
    const id = profileOf(bot, readAi(settings));
    const same = (ai) => JSON.stringify(profileById(ai, id));
    if (id && same(settings.ai) === same(next)) return { aiProfile: id };
    if (bot.aiProfile) return this._asOwn(bot, settings, bot);
    const job = readAi(settings).defaults[jobOf(bot)];
    // Its own model goes with its own provider; else both are its job's.
    const from = bot.model || bot.provider ? bot : job;
    return this._asOwn(bot, settings, {
      provider: from.provider,
      model: from.model,
    });
  },

  /**
   * The bots that can do their work now and couldn't after a change, each as
   * the change itself leaves it (`bots`: _planAi's). One that only the switch
   * in "Run AI with" stops isn't among them: that asks about its bots itself.
   */
  _cantFollow({ ai, bots }, { backend }) {
    const connectors = this._connectorNames();
    const settings = this._store.getSettings();
    const before = backend
      ? { ...settings, ai: mergeAiSettings(settings.ai, { backend }) }
      : settings;
    const after = { ...settings, ai };
    const changed = (bot) => ({
      ...bot,
      ...(bots.find((b) => b.id === bot.id) || {}).patch,
    });
    return this._store
      .list()
      .filter((bot) => bot && !usesNoAi(bot))
      .filter((bot) => this._aiFit(bot, connectors, before).ok)
      .map((bot) => ({
        bot,
        fit: this._aiFit(changed(bot), connectors, after),
      }))
      .filter(({ fit }) => !fit.ok);
  },

  /**
   * Who couldn't follow a change to the AI settings, to ask before it's
   * saved. Nothing is saved here.
   * @param {object} patch  as setBotSettings' `ai`
   * @returns {{ id: string, name: string, reason: string,
   *   now: string|null }[]}  now: the provider profile it can stay on, by
   *   name; null when the change takes that away
   */
  whoCantFollow(patch) {
    const settings = this._store.getSettings();
    const plan = this._planAi(patch);
    return this._cantFollow(plan, patch).map(({ bot, fit }) => {
      const { aiProfile } = this._asNow(bot, settings, plan.ai);
      return {
        id: bot.id,
        name: bot.name,
        reason: fit.reason,
        now: (profileById(settings.ai, aiProfile) || {}).name || null,
      };
    });
  },

  /** Apply a patch to the AI settings: see _planAi. Saves the bots it moves. */
  _changeAi(patch) {
    const settings = this._store.getSettings();
    const plan = this._planAi(patch);
    const { ai, bots } = plan;
    this._checkAiSettings(ai, patch);
    if (patch.defaults || patch.saveProfile || patch.removeProfile) {
      const stuck = this._cantFollow(plan, patch);
      if (stuck.length && !patch.keep) {
        const who = stuck.map(({ bot }) => bot);
        throw new Error(
          `${names(who)} can't use it: ${stuck[0].fit.message} Nothing was changed.`,
        );
      }
      // After the move the change itself makes, so this is what stays.
      for (const { bot } of stuck) {
        bots.push({ id: bot.id, patch: this._asNow(bot, settings, ai) });
      }
    }
    for (const { id, patch: to } of bots) this._store.update(id, to);
    return ai;
  },

  /** Settings › AI models with every value filled in, for the screens. */
  _aiResolved(settings) {
    const bots = this._store.list();
    return {
      ...readAi(settings),
      profiles: readProfiles(settings.ai).map((p) => ({
        ...p,
        usedBy: aiProfileUse(p.id, { bots, settings }),
      })),
    };
  },

  /** "high" — or an older bot's "thorough" — or null for nothing set. */
  _shownThinking(bot, pick) {
    const { thinking } = pick;
    if (!thinking) return null;
    if (!thinking.thinking) return thinking.style;
    return levelOf(thinking, this._levelsOn(bot, pick).levels);
  },
};
