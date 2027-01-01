import React, { useCallback, useEffect, useState } from "react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import {
  SettingsSection,
  SwitchRow,
  useDraft,
  useDraftPart,
} from "../AppSettingsPage";

/**
 * Settings › MCP Server › Bots and teams (DASH-373): the two choices that
 * hold for every team — whether apps reach all of them, new ones too, and
 * whether an app's change to a bot waits for the user. What one team allows
 * is in its own settings. They wait for the page's Save.
 */

const botsApi = () =>
  typeof window !== "undefined" && window.mainApi ? window.mainApi.bots : null;

const ALL_TEAMS = "All teams, including new ones";
const ASK_FIRST = "Ask me before an app creates or changes a bot";

export const McpTeamsSection = () => {
  const { muted } = useConfigTokens();
  // { asksPassphrase, allTeams, … }; false: it couldn't be read.
  const [settings, setSettings] = useState(null);

  const load = useCallback(() => {
    const bots = botsApi();
    if (!bots || !bots.getMcpBotSettings) {
      setSettings(false);
      return;
    }
    Promise.resolve(bots.getMcpBotSettings())
      .then((s) => setSettings(s || false))
      .catch(() => setSettings(false));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const draft = useDraft(
    settings
      ? { asks: !!settings.asksPassphrase, allTeams: !!settings.allTeams }
      : {},
  );
  const v = draft.value;

  useDraftPart("mcp-teams", {
    dirty: draft.dirty,
    discard: draft.reset,
    save: async () => {
      const bots = botsApi();
      const { asks, allTeams } = draft.changes;
      try {
        let s = null;
        if (asks !== undefined) s = await bots.setAsksBotPassphrase(asks);
        if (allTeams !== undefined)
          s = await bots.setTakesMcpBots("*", allTeams);
        if (s && typeof s === "object") setSettings(s);
        draft.reset();
      } catch (err) {
        // What did save is shown as saved; the rest stays to try again.
        load();
        throw new Error(
          `${(err && err.message) || "Couldn't change that."} Try again.`,
        );
      }
    },
  });

  if (settings === null) return null;
  return (
    <SettingsSection title="Bots and teams" testId="mcp-teams-section">
      {settings ? (
        <div className="flex flex-col">
          <SwitchRow
            label={ALL_TEAMS}
            risk={v.allTeams ? "risky" : null}
            description={
              v.allTeams
                ? "Apps can reach every team, and give it tasks, as soon as you add it. You can still turn one team off in its own settings."
                : "Off: apps reach only the teams you turn on in their own settings."
            }
            riskWhy={
              v.allTeams
                ? "If a connected app is tricked or misused, it can start work on every team you have."
                : ""
            }
            checked={v.allTeams}
            onChange={(on) => draft.set("allTeams", on)}
          />
          <SwitchRow
            label={ASK_FIRST}
            risk={v.asks ? null : "risky"}
            description="It waits in Needs you until you confirm it there, or until you say your task passphrase to the app. Off: it's saved at once."
            riskWhy={
              v.asks
                ? ""
                : "An app can give a bot more access without you seeing it first."
            }
            checked={v.asks}
            onChange={(on) => draft.set("asks", on)}
          />
        </div>
      ) : (
        <span
          className={`text-xs ${muted}`}
          data-testid="mcp-bot-settings-failed"
        >
          Couldn&apos;t load the passphrase and team settings for bots. Close
          Settings and open it again to try again.
        </span>
      )}
    </SettingsSection>
  );
};

export default McpTeamsSection;
