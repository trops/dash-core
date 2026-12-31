/**
 * botAnswers.js — a bot form's provider profile, how much it thinks and how
 * long it answers (DASH-369): what the Model page shows and what is saved.
 * Pure.
 */
import { JOB_ROWS } from "../sections/aiSettingsText";
import { hasThinking, withChoice } from "../../../utils/thinkingLevels";
import { aiProviderNames } from "../../../utils/aiProviderNames";
import {
  defaultName,
  levelsOf,
  profileChoice,
  profileOptions,
} from "../aiProviders/providerProfiles";
import { choiceOf } from "../aiProviders/ownModels";

/** A bot's own, as the form keeps it: an older style until one changes. */
export const answersFrom = (bot) => ({
  style: (bot && bot.style) || null,
  thinking: (bot && bot.thinking) || null,
  answerLength: (bot && bot.answerLength) || null,
});

/** What is saved: a provider profile, or its own. */
export const savedAnswers = (aiProfile, answers) =>
  aiProfile
    ? { ...answersFrom(null), aiProfile, provider: null, model: null }
    : { ...answers, aiProfile: null };

/**
 * @param {object} form  ai: Settings › AI as resolved; job: whose defaults it
 *   follows; model: a choiceOf(), what it runs on without a profile;
 *   ownModel: whether that is its own choice
 */
export function botAnswers({
  ai,
  job,
  aiProfile,
  answers,
  setAnswers,
  provider,
  engine,
  models,
  servers,
  model,
  ownModel,
  why,
}) {
  const profiles = (ai && ai.profiles) || [];
  const profile = profiles.find((p) => p.id === aiProfile) || null;
  const saved = (ai && ai.defaults && ai.defaults[job]) || {};
  // A key of its own from before runs on an engine without levels.
  const key = /^(anthropic|openai|xai)$/.test(provider || "");
  const on = levelsOf(
    profile ? choiceOf(profile.provider, profile.model) : model,
    models,
    servers,
    {
      engine: engine || (key && !profile ? "tool-loop" : undefined),
      name: key ? aiProviderNames(provider).name : "Claude",
    },
  );
  const usual = defaultName(profileChoice(saved.aiProfile) || model, {
    ai,
    models,
    servers,
  });
  const row = JOB_ROWS.find((r) => r.job === job);
  const change = (what) => setAnswers((a) => withChoice(a, what, on.levels));
  return {
    profile,
    on,
    rows: profile ? [profile] : [answers, saved],
    setThinking: (thinking) => change({ thinking }),
    setLength: (answerLength) => change({ answerLength }),
    options: [
      {
        value: "",
        label: "No profile",
        description: "Pick its model and settings below",
      },
      ...profileOptions(profiles, { models, servers, why }),
      ...(aiProfile && ai && !profile
        ? [
            {
              value: aiProfile,
              label: "A deleted provider profile",
              description: "Choose another one",
              muted: true,
            },
          ]
        : []),
    ],
    hint: aiProfile
      ? undefined
      : profiles.length
        ? row && usual && !ownModel && !hasThinking(answers)
          ? `Uses your ${row.name} default: ${usual}.`
          : undefined
        : "You have none yet. Make one in Settings › AI models to set up many bots at once.",
  };
}
