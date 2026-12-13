import { useCallback, useState } from "react";
import { cleanIpcError } from "../../utils/errorUtils";

/**
 * useWidgetInstall — install a widget from a ZIP or load a folder of widgets,
 * with the progress modal's state (app-navigation PRD NAV-008). The install
 * ends in that window: it lists what was installed (or why not), and there's
 * no result page after it (DASH-345, 46). A cancelled file or folder picker
 * does nothing.
 *
 * @param {Function} refresh  re-reads the installed widgets afterwards
 */
const CLOSED = { open: false, complete: false, widgets: [], notes: [] };

// A package with no scope of its own goes under @local while signed out
// (widgetRegistry scopedLocalId): the window says how to put it under your
// name, under what was installed.
export const LOCAL_HINT =
  "To have new widgets go under your own name, sign in to the Dash registry first.";
const isLocalScope = (name) => /^@local\//.test(String(name || ""));
const skippedNote = (n) =>
  `${n} non-widget folder${n !== 1 ? "s" : ""} skipped.`;

const failAll = (prev, err) => ({
  open: true,
  complete: true,
  action: prev.action,
  widgets: prev.widgets.map((w) => ({
    ...w,
    status: "failed",
    error: cleanIpcError(err.message),
  })),
});

export function useWidgetInstall(refresh) {
  const [progress, setProgress] = useState(CLOSED);
  // A ZIP whose package is installed already: { name, filepath } until the
  // user says whether to replace it (consolidation Phase 1a-2).
  const [replace, setReplace] = useState(null);

  const install = useCallback(
    async (name, filepath) => {
      const api = window.mainApi;
      let widgetName = name;
      const item = { packageName: name, displayName: name };
      try {
        setProgress({
          open: true,
          complete: false,
          widgets: [{ ...item, status: "downloading" }],
        });
        const installed = await api.widgets.installLocal(name, filepath);
        if (installed && typeof installed.installedAs === "string") {
          widgetName = installed.installedAs;
        }
        if (refresh) await refresh();
        setProgress({
          open: true,
          complete: true,
          notes: isLocalScope(widgetName) ? [LOCAL_HINT] : [],
          widgets: [
            {
              packageName: widgetName,
              displayName: widgetName,
              status: "installed",
            },
          ],
        });
      } catch (err) {
        setProgress((prev) => failAll(prev, err));
      }
    },
    [refresh],
  );

  const installFromZip = useCallback(async () => {
    const api = window.mainApi;
    if (!api || !api.dialog) return;
    let filepath = null;
    try {
      filepath = await api.dialog.chooseFile(true, ["zip"]);
      if (!filepath) return;
      // The package names itself (dash.json / package.json), the file's
      // name only as a fallback.
      const filename = filepath.split("/").pop() || filepath;
      const seen = api.widgets.inspectLocal
        ? await api.widgets.inspectLocal(filepath)
        : { name: filename.replace(/\.zip$/i, ""), installed: false };
      if (seen.installed) {
        setReplace({ name: seen.name, filepath });
        return;
      }
      await install(seen.name, filepath);
    } catch (err) {
      const name = (filepath || "").split("/").pop() || "Widget";
      setProgress({
        open: true,
        complete: true,
        widgets: [
          {
            packageName: name,
            displayName: name,
            status: "failed",
            error: cleanIpcError(err.message),
          },
        ],
      });
    }
  }, [install]);

  const confirmReplace = useCallback(async () => {
    const pending = replace;
    setReplace(null);
    if (pending) await install(pending.name, pending.filepath);
  }, [replace, install]);

  const cancelReplace = useCallback(() => setReplace(null), []);

  const loadFolder = useCallback(async () => {
    const api = window.mainApi;
    if (!api || !api.dialog) return;
    try {
      const folderPath = await api.dialog.chooseFile(false);
      if (!folderPath) return;
      setProgress({
        open: true,
        complete: false,
        action: "load",
        widgets: [
          {
            packageName: "folder",
            displayName: "Loading folder...",
            status: "downloading",
          },
        ],
      });
      const loaded = await api.widgets.loadFolder(folderPath);
      // { widgets, skipped, refused, refusedReasons } over IPC (an array
      // with those properties from older builds and tests).
      const results = Array.isArray(loaded)
        ? loaded
        : Object.assign([...((loaded && loaded.widgets) || [])], {
            skipped: (loaded && loaded.skipped) || 0,
            refused: (loaded && loaded.refused) || [],
            refusedReasons: (loaded && loaded.refusedReasons) || {},
          });
      if (refresh) await refresh();

      const count = Array.isArray(results) ? results.length : 0;
      // Packages that didn't pass the install gate, with the reason.
      const refused = Array.isArray(results?.refused) ? results.refused : [];
      const reasons = results?.refusedReasons || {};
      const skipped = Math.max(0, (results?.skipped || 0) - refused.length);
      const notes = [
        ...(results.some((r) => isLocalScope(r && r.name)) ? [LOCAL_HINT] : []),
        ...(skipped > 0 ? [skippedNote(skipped)] : []),
      ];
      const refusedRows = refused.map((name) => ({
        packageName: name,
        displayName: name,
        status: "failed",
        error: reasons[name] || "It didn't pass its checks.",
      }));
      setProgress({
        open: true,
        complete: true,
        action: "load",
        notes,
        widgets:
          count > 0 || refusedRows.length
            ? [
                ...results.map((r) => ({
                  packageName: r.name || "widget",
                  displayName: r.displayName || r.name || "Widget",
                  status: "installed",
                })),
                ...refusedRows,
              ]
            : [
                {
                  packageName: "folder",
                  displayName: "No widgets found",
                  status: "failed",
                  error: "No widget directories found in folder.",
                },
              ],
      });
    } catch (err) {
      setProgress((prev) => failAll(prev, err));
    }
  }, [refresh]);

  return {
    progress,
    replace,
    confirmReplace,
    cancelReplace,
    installFromZip,
    loadFolder,
    closeProgress: useCallback(() => setProgress(CLOSED), []),
  };
}
