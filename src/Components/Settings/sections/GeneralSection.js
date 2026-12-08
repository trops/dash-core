import React, { useContext, useEffect, useState } from "react";
import { Button2, DataList } from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import {
  AppSettingsPage,
  SettingRow,
  SettingsSection,
  SwitchRow,
  useDraft,
  useDraftPart,
} from "../AppSettingsPage";
import { SaveProfileModal, savedNoticeText } from "./SaveProfileModal";

// The bot settings on this page (bot-factory US-018, DASH-31). Saved with
// the bot settings; dash-electron applies them to the tray, login item and
// power. keepAwake and clearOldJobs are off unless set; the others on.
const BOT_KEYS = ["background", "startAtLogin", "keepAwake", "clearOldJobs"];
const OFF_UNLESS_SET = ["keepAwake", "clearOldJobs"];

/** The saved bot settings, or null without the bots API. */
function useBotSettings() {
  const botsApi = typeof window !== "undefined" ? window.mainApi?.bots : null;
  const [settings, setSettings] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!botsApi || typeof botsApi.getSettings !== "function") return undefined;
    Promise.resolve(botsApi.getSettings())
      .then((s) => {
        if (alive) setSettings(s || {});
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [botsApi]);
  const values = settings
    ? Object.fromEntries(
        BOT_KEYS.map((k) => [
          k,
          OFF_UNLESS_SET.includes(k)
            ? settings[k] === true
            : settings[k] !== false,
        ]),
      )
    : null;
  const save = async (patch) => {
    await botsApi.setSettings(patch);
    setSettings((prev) => ({ ...prev, ...patch }));
  };
  return [values, save];
}

/** The app's version: passed in, or asked from the main process. */
function useVersion(known) {
  const [version, setVersion] = useState(known || null);
  useEffect(() => {
    if (known) return undefined;
    const getVersion = window.mainApi?.app?.getVersion;
    if (typeof getVersion !== "function") return undefined;
    let cancelled = false;
    Promise.resolve(getVersion())
      .then((v) => {
        if (!cancelled && typeof v === "string" && v) setVersion(v);
      })
      .catch(() => {
        // An app without the handler just doesn't show a version.
      });
    return () => {
      cancelled = true;
    };
  }, [known]);
  return version;
}

/**
 * Settings › General (DASH-305): Starting up, Bots in the background,
 * Application data and App info, as flat sections. The switches wait for
 * the page's Save.
 */
export const GeneralSection = () => (
  <AppSettingsPage title="General" testId="general-page" drafts>
    <GeneralBody />
  </AppSettingsPage>
);

const GeneralBody = () => {
  const { muted, hairline, selectedBg: recessed } = useConfigTokens();
  const appContext = useContext(AppContext) || {};
  const credentials = appContext.credentials || {};
  const appId = credentials.appId;
  const [dataDirectory, setDataDirectory] = useState(null);
  const version = useVersion(credentials.version);
  const [botSettings, saveBotSettings] = useBotSettings();

  useEffect(() => {
    const dashApi = appContext.dashApi;
    if (!dashApi) return;
    dashApi.getDataDirectory(
      (e, result) => {
        if (result?.dataDirectory) setDataDirectory(result.dataDirectory);
      },
      () => {},
    );
  }, [appContext.dashApi]);

  // What's saved, and the edits on top of it.
  const saved = {
    debugMode: !!appContext.debugMode,
    // Defaulted to true by SettingsModel; AppWrapper's launch check reads it.
    checkForUpdatesOnLaunch:
      appContext.settings?.checkForUpdatesOnLaunch !== false,
    ...(botSettings || {}),
  };
  const draft = useDraft(saved);
  const v = draft.value;

  useDraftPart("general", {
    dirty: draft.dirty,
    discard: draft.reset,
    save: async () => {
      const changes = draft.changes;
      const botPatch = {};
      BOT_KEYS.forEach((k) => {
        if (k in changes) botPatch[k] = changes[k];
      });
      if (Object.keys(botPatch).length) await saveBotSettings(botPatch);
      if (
        "checkForUpdatesOnLaunch" in changes &&
        appContext.changeSettings &&
        appContext.settings
      ) {
        appContext.changeSettings({
          ...appContext.settings,
          checkForUpdatesOnLaunch: Boolean(changes.checkForUpdatesOnLaunch),
        });
      }
      if ("debugMode" in changes && appContext.changeDebugMode) {
        appContext.changeDebugMode(changes.debugMode);
      }
      draft.reset();
    },
  });

  // Backup: the active profile, saved to a file (dash-profiles PR 4).
  const [backup, setBackup] = useState(null);
  const [backupNote, setBackupNote] = useState(null);
  const profilesApi =
    typeof window !== "undefined" ? window.mainApi?.profiles : null;
  const openBackup = async () => {
    setBackupNote(null);
    try {
      const res = await profilesApi.list(appId);
      const active =
        res && res.success
          ? (res.profiles || []).find((p) => p.id === res.activeProfileId)
          : null;
      if (active) setBackup(active);
      else setBackupNote("Couldn't find the profile to save.");
    } catch (_e) {
      setBackupNote("Couldn't find the profile to save.");
    }
  };

  // Login and keep-awake only apply while bots run in the background.
  const background = botSettings ? v.background : false;

  return (
    <>
      <SettingsSection title="Starting up" testId="general-starting-up">
        <div className="flex flex-col">
          {background ? (
            <SwitchRow
              label="Start Dash at login"
              description="Opens Dash hidden when you log in, while a bot has a schedule."
              checked={v.startAtLogin}
              onChange={(on) => draft.set("startAtLogin", on)}
              testId="general-section-bots-startAtLogin-row"
            />
          ) : null}
          <SwitchRow
            label="Check for updates on launch"
            description="Checks the registry for widget and dashboard updates each time Dash starts."
            checked={v.checkForUpdatesOnLaunch}
            onChange={(on) => draft.set("checkForUpdatesOnLaunch", on)}
            testId="general-section-check-for-updates-row"
          />
        </div>
      </SettingsSection>

      {botSettings ? (
        <SettingsSection
          title="Bots in the background"
          testId="general-bots-background"
        >
          <div className="flex flex-col">
            <SwitchRow
              label="Keep bots running when the window is closed"
              description="Dash stays in the menu bar while a bot has a schedule, so scheduled runs still happen."
              checked={v.background}
              onChange={(on) => draft.set("background", on)}
              testId="general-section-bots-background-row"
            />
            {background ? (
              <SwitchRow
                label="Keep the computer awake for scheduled bots"
                description="Stops the computer sleeping while a bot has a schedule, only when it's plugged in."
                checked={v.keepAwake}
                onChange={(on) => draft.set("keepAwake", on)}
                testId="general-section-bots-keepAwake-row"
              />
            ) : null}
            {/* Jobs are the user's history: kept unless they choose (DASH-31). */}
            <SwitchRow
              label="Delete finished jobs after 90 days"
              description="Jobs that finished more than 90 days ago are deleted, once a day."
              checked={v.clearOldJobs}
              onChange={(on) => draft.set("clearOldJobs", on)}
              testId="general-section-clear-old-jobs-row"
            />
          </div>
        </SettingsSection>
      ) : null}

      <SettingsSection title="Application data" testId="general-app-data">
        <div className="flex flex-col">
          <SettingRow
            label="Data folder"
            extra={
              dataDirectory ? (
                <span
                  className={`text-xs font-mono break-all ${muted}`}
                  data-testid="general-data-directory"
                >
                  {dataDirectory}
                </span>
              ) : (
                <span className={`text-sm ${muted}`}>
                  Where settings, themes and dashboards are stored.
                </span>
              )
            }
          >
            <Button2
              title="Open Folder"
              onClick={() =>
                appContext.openDataDirectory && appContext.openDataDirectory()
              }
            />
          </SettingRow>
          <SettingRow
            label="Backup"
            description={
              backupNote ||
              "Save a profile to a file: dashboards, bots, folders and themes. Keys and passwords are not included."
            }
            testId="general-backup-row"
          >
            <Button2
              title="Save to file…"
              onClick={openBackup}
              disabled={!profilesApi || !appId}
              testId="backup-save-file"
            />
          </SettingRow>
        </div>
      </SettingsSection>

      <SettingsSection title="App info" testId="general-app-info">
        <DataList>
          {/* Shown once the version is known. */}
          {version ? <DataList.Item label="Version" value={version} /> : null}
          <DataList.Item label="App ID" value={appId || "—"} divider={false} />
        </DataList>
        <div className="flex flex-col">
          <SwitchRow
            label="Debug mode"
            description="Shows debug borders and logging information."
            checked={v.debugMode}
            onChange={(on) => draft.set("debugMode", on)}
          />
        </div>
        <details className="flex flex-col gap-2">
          <summary className={`cursor-pointer text-sm ${muted}`}>
            Show raw settings
          </summary>
          <pre
            data-testid="raw-settings"
            className={`mt-2 text-xs rounded-md border p-3 overflow-auto max-h-64 ${hairline} ${recessed}`}
          >
            {JSON.stringify(appContext.settings, null, 2)}
          </pre>
        </details>
      </SettingsSection>

      {backup ? (
        <SaveProfileModal
          appId={appId}
          profile={backup}
          to="file"
          onClose={() => setBackup(null)}
          onSaved={(res) => {
            setBackup(null);
            setBackupNote(savedNoticeText(res));
          }}
        />
      ) : null}
    </>
  );
};

export default GeneralSection;
