import { createContext, useContext, useEffect } from "react";

/**
 * A Settings page's unsaved changes (DASH-297). The Settings window
 * (AppSettingsModal) provides `setDirty`; a page with edits that wait for
 * its own Save reports them with `useSettingsDirty(dirty)`, so closing
 * Settings (Done, ✕, Escape) or switching to another section asks
 * "Discard unsaved changes?" first, as BotPageModal and Dashboard settings
 * do. Outside Settings (a test, another host) it does nothing.
 */
export const SettingsLeaveGuard = createContext({ setDirty: null });

/** Tells the Settings window whether this page has unsaved changes. */
export function useSettingsDirty(dirty) {
  const { setDirty } = useContext(SettingsLeaveGuard) || {};
  useEffect(() => {
    if (setDirty) setDirty(!!dirty);
  }, [dirty, setDirty]);
  // A page that goes away has nothing unsaved.
  useEffect(
    () => () => {
      if (setDirty) setDirty(false);
    },
    [setDirty],
  );
}
