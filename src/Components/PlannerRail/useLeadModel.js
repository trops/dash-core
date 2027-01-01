import { useEffect, useState } from "react";
import { jobOfBot } from "../Settings/details/botDetailOptions";
import { effectiveJobModel } from "../Settings/sections/aiSettingsText";
import { choiceLabel, choiceNow } from "../Settings/modelChoices";
import { useModelList } from "../Settings/useModelList";
import { choiceOf, readChoice } from "../Settings/aiProviders/ownModels";

/**
 * The model a bot runs on, by name: its provider profile's (DASH-369), its
 * own, or its job's default. Pure.
 */
export function modelOf(bot, ai, models) {
  if (!bot) return "";
  const profile = bot.aiProfile
    ? ((ai && ai.profiles) || []).find((p) => p.id === bot.aiProfile)
    : null;
  // Its profile is gone: it doesn't run, so no model.
  if (bot.aiProfile && !profile) return "";
  const id = profile
    ? choiceOf(profile.provider, profile.model)
    : bot.model || effectiveJobModel(jobOfBot(bot), ai, models) || bot.runsOn;
  if (!id) return "";
  // On the user's own server: the model by its own name.
  const own = readChoice(id);
  if (own.provider) return own.model;
  const now = /^now (.+)$/.exec(choiceNow(models, id));
  return now ? now[1] : choiceLabel(models, id);
}

/**
 * The model the lead's panel shows beside its name, read again each time the
 * panel opens. `botId` null is the Dash Lead.
 */
export function useLeadModel(botId, open) {
  const { models } = useModelList();
  const [known, setKnown] = useState({ bot: null, ai: null });
  useEffect(() => {
    const api = window.mainApi && window.mainApi.bots;
    if (!open || !api || !api.list || !api.getSettings) return undefined;
    let live = true;
    Promise.all([api.list(), api.getSettings()])
      .then(([list, settings]) => {
        const bot = (list || []).find((b) =>
          botId
            ? b.id === botId
            : b.system === "dash-team" && b.role === "dashlead",
        );
        if (live) {
          setKnown({
            bot: bot || null,
            ai: (settings && settings.aiResolved) || null,
          });
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [botId, open]);
  return modelOf(known.bot, known.ai, models);
}
