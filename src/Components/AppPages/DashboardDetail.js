import React, { useEffect, useRef, useState } from "react";
import {
  Button,
  Button3,
  SectionLabel,
  SelectInput,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useTeamBots } from "../Bots/useTeamBots";
import { DetailSection, OverflowMenu } from "./ManageLayout";
import { StarRating } from "../Settings/details/StarRating";
import { PublishDashboardModal } from "../Settings/details/PublishDashboardModal";
import { SettingsSaveBar } from "../Settings/SettingsSaveBar";
import { exportedText } from "./exportedText";
import { useRegistryAuthGate } from "../../hooks/useRegistryAuthGate";
import { CantPublishModal } from "../Settings/details/OwnConnections";
import { DASHBOARDS_NOTE, HeaderIcon, NameInPlace } from "./FolderDetail";
import { folderOf, sameId } from "../../utils/dashboardFolders";

// Empty, so it takes the select's placeholder place ("Uncategorized").
const NO_FOLDER = "";
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const draftOf = (ws, menuItems) => ({
  name: (ws && ws.name) || "",
  folderId: folderOf(ws, menuItems) ? String(ws.menuId) : NO_FOLDER,
  themeKey: (ws && ws.themeKey) || "",
});

/** "Slack" → "Slack"; "google-drive" → "Google-drive" (a provider type). */
const typeLabel = (t) =>
  t ? `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)}` : "";

/** A widget's status line: Ready, or the provider it still needs. */
export function widgetStatus(w) {
  if (!w.missing || !w.missing.length) return { text: "Ready", ok: true };
  return {
    text: `Needs a ${w.missing.map(typeLabel).join(" and ")} connection`,
    ok: false,
  };
}

/** What's wrong, one line each — empty when the dashboard is ready. */
export function notReadyLines(summary, approvals) {
  const lines = [];
  for (const w of (summary && summary.widgets) || []) {
    if (w.missing && w.missing.length) {
      lines.push(
        `${w.name} has no ${w.missing
          .map(typeLabel)
          .join(
            " or ",
          )} connection. Set one in Dashboard settings and it loads.`,
      );
    }
  }
  if (approvals > 0) {
    lines.push(
      `${plural(approvals, "bot")} need${approvals === 1 ? "s" : ""} your approval. See them in Bots.`,
    );
  }
  return lines;
}

/** "Kitchen Sink Lead and 2 bots." / "No bots yet." */
export function teamText(team) {
  const members = (team && team.members) || [];
  if (team && team.lead) {
    return members.length
      ? `${team.lead.name} and ${plural(members.length, "bot")}.`
      : `${team.lead.name}, no other bots yet.`;
  }
  return members.length ? `${plural(members.length, "bot")}.` : "No bots yet.";
}

/**
 * DashboardDetail — a dashboard on Settings › Dashboards (DASH-301, the
 * mockup). A header — "Dashboard · in <folder>", the name renamed in place,
 * Open and a ··· menu (Duplicate with / without bots, Export ZIP with / without bots,
 * Publish…, Dashboard settings…, Remove from <profile>, Delete
 * dashboard…) — then flat sections:
 *
 *   Not ready  only when something's wrong (a widget with no provider, a
 *              bot waiting for approval)
 *   Basics     Folder and Theme (and where it came from in the registry)
 *   Team       its lead and bots, Open in Bots
 *   Widgets    each with its status; the layout is edited on the dashboard
 *
 * The name, folder and theme are saved by the Settings window's one
 * Save / Discard.
 *
 * @param {(ws) => Promise} onSave
 * @param {(dirty: boolean) => void} onDirtyChange
 * @param {{ current }} controlRef  gets { save(), discard() } for the page
 */
export const DashboardDetail = ({
  ws,
  summary,
  approvals = 0,
  menuItems = [],
  themes = {},
  appId = null,
  onSave,
  onDuplicate = null,
  onOpenWorkspace = null,
  onOpenBotsView = null,
  onOpenDashboardConfig = null,
  onRequestDelete = null,
  // Set when there is more than one profile: take it out of the active one.
  onRequestRemoveFromProfile = null,
  activeProfileName = null,
  onDirtyChange = null,
  controlRef = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const team = useTeamBots(ws.id);
  const saved = draftOf(ws, menuItems);
  const savedKey = `${saved.name}\n${saved.folderId}\n${saved.themeKey}`;
  const [baseline, setBaseline] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState(null);
  // Something here uses a connection nobody else could run.
  const [connectionProblems, setConnectionProblems] = useState(null);
  // What goes out of Dash carries the user's registry name.
  const { ensureAuthed, authGate, isAuthGateOpen } = useRegistryAuthGate();
  const dirty =
    draft.name !== baseline.name ||
    draft.folderId !== baseline.folderId ||
    draft.themeKey !== baseline.themeKey;
  const editing = useRef(dirty);
  editing.current = dirty;
  // A save made here or elsewhere is the new baseline; unsaved edits stay.
  useEffect(() => {
    setBaseline(saved);
    if (!editing.current) setDraft(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  useEffect(() => {
    if (dirtyRef.current) dirtyRef.current(dirty);
  }, [dirty]);
  useEffect(
    () => () => {
      if (dirtyRef.current) dirtyRef.current(false);
    },
    [],
  );

  const save = async () => {
    if (!onSave) return false;
    const folder =
      (draft.folderId && menuItems.find((m) => sameId(m.id, draft.folderId))) ||
      null;
    setSaving(true);
    try {
      await onSave({
        ...ws,
        name: draft.name.trim() || ws.name,
        menuId: folder ? folder.id : null,
        themeKey: draft.themeKey || null,
      });
      setBaseline(draft);
      return true;
    } catch (_e) {
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setDraft(baseline);
  if (controlRef) controlRef.current = { save, discard };

  // With its bots by default (create-entry 5a): they come back wired to
  // the imported dashboard's widgets.
  async function exportZip(includeBots = true) {
    if (!appId) return;
    if (!(await ensureAuthed({ message: "Sign in to export this dashboard." })))
      return;
    setExportStatus("Exporting…");
    try {
      const result = await window.mainApi.dashboardConfig.exportDashboardConfig(
        appId,
        ws.id,
        { includeBots },
      );
      setConnectionProblems(result?.connectionProblems || null);
      setExportStatus(result?.connectionProblems ? null : exportedText(result));
    } catch (err) {
      setExportStatus(err.message || "Export failed.");
    }
    setTimeout(() => setExportStatus(null), 3000);
  }

  const savedFolder = folderOf(ws, menuItems);
  const hasBots = !!(team && (team.members || []).length);
  const isShareable = ws._dashboardConfig?.shareable !== false;
  const registryPackage = ws._dashboardConfig?.registryPackage;
  const widgets = (summary && summary.widgets) || [];
  const problems = notReadyLines(summary, approvals);

  const folderOptions = [...menuItems]
    .map((m) => ({ label: m.name || "Untitled", value: String(m.id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const themeOptions = Object.entries(themes || {})
    .map(([key, t]) => ({ label: t.name || key, value: key }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid="dashboard-detail-body"
    >
      <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
        <div
          className="flex flex-row items-center gap-3 pb-4 min-w-0"
          data-testid="dashboard-header"
        >
          <HeaderIcon icon="table-cells-large" />
          <div className="flex-1 min-w-0 flex flex-col">
            <SectionLabel
              text={`Dashboard · ${
                savedFolder
                  ? `in ${savedFolder.name || "Untitled"}`
                  : "Uncategorized"
              }`}
            />
            <NameInPlace
              ariaLabel="Dashboard name"
              value={draft.name}
              onChange={(v) => setDraft((d) => ({ ...d, name: v }))}
            />
          </div>
          {onOpenWorkspace ? (
            <Button
              title="Open"
              size="sm"
              onClick={() => onOpenWorkspace(ws)}
            />
          ) : null}
          <OverflowMenu
            items={[
              onDuplicate
                ? {
                    label: "Duplicate",
                    icon: "clone",
                    onClick: () => onDuplicate(ws),
                  }
                : null,
              onDuplicate && hasBots
                ? {
                    label: "Duplicate without bots",
                    icon: "clone",
                    onClick: () => onDuplicate(ws, { withBots: false }),
                  }
                : null,
              {
                label: hasBots ? "Export ZIP with bots" : "Export ZIP",
                icon: "file-zipper",
                onClick: () => exportZip(true),
              },
              hasBots
                ? {
                    label: "Export ZIP without bots",
                    icon: "file-zipper",
                    onClick: () => exportZip(false),
                  }
                : null,
              isShareable
                ? {
                    label: "Publish…",
                    icon: "cloud-arrow-up",
                    onClick: () => setPublishOpen(true),
                  }
                : null,
              onOpenDashboardConfig
                ? {
                    label: "Dashboard settings…",
                    icon: "sliders",
                    onClick: () => onOpenDashboardConfig(ws),
                  }
                : null,
              onRequestRemoveFromProfile
                ? {
                    label: `Remove from ${activeProfileName || "this profile"}`,
                    icon: "circle-minus",
                    onClick: () => onRequestRemoveFromProfile(ws),
                  }
                : null,
              onRequestDelete
                ? {
                    label: "Delete dashboard…",
                    icon: "trash-can",
                    danger: true,
                    onClick: () => onRequestDelete(ws),
                  }
                : null,
            ]}
          />
        </div>
        {exportStatus ? (
          <span role="status" className={`block pb-3 text-sm ${muted}`}>
            {exportStatus}
          </span>
        ) : null}

        {problems.length ? (
          <DetailSection
            title={<span className={status.warning.text}>Not ready</span>}
            label="Not ready"
            testId="dashboard-not-ready"
            action={
              onOpenDashboardConfig ? (
                <Button3
                  title="Dashboard settings"
                  size="sm"
                  onClick={() => onOpenDashboardConfig(ws)}
                />
              ) : null
            }
          >
            <ul className="flex flex-col gap-1 text-sm">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </DetailSection>
        ) : null}

        <DetailSection title="Basics" testId="dashboard-basics">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            <SelectInput
              label="Folder"
              value={draft.folderId}
              onChange={(v) =>
                setDraft((d) => ({ ...d, folderId: v || NO_FOLDER }))
              }
              options={[
                { label: "Uncategorized", value: NO_FOLDER },
                ...folderOptions,
              ]}
              placeholder="Uncategorized"
            />
            <SelectInput
              label="Theme"
              value={draft.themeKey}
              onChange={(v) => setDraft((d) => ({ ...d, themeKey: v || "" }))}
              options={themeOptions}
              placeholder="Select a theme"
            />
          </div>
          {registryPackage ? (
            <div className="flex flex-col gap-2">
              <span className={`text-xs ${muted}`}>
                Imported from the registry:{" "}
                <span className="font-mono">{registryPackage}</span>
              </span>
              {appId ? (
                <StarRating
                  appId={appId}
                  packageName={registryPackage}
                  interactive={true}
                />
              ) : null}
            </div>
          ) : null}
        </DetailSection>

        <DetailSection
          title="Team"
          testId="dashboard-team"
          action={
            onOpenBotsView ? (
              <Button3
                title="Open in Bots"
                size="sm"
                onClick={() => onOpenBotsView(ws)}
              />
            ) : null
          }
        >
          <span className="text-sm">
            {teamText(team)}
            {approvals > 0
              ? ` ${approvals === 1 ? "1 thing needs" : `${approvals} things need`} you.`
              : ""}
          </span>
        </DetailSection>

        <DetailSection title="Widgets" testId="dashboard-widgets">
          {widgets.length ? (
            <div className="flex flex-col">
              {widgets.map((w) => {
                const st = widgetStatus(w);
                return (
                  <div
                    key={w.id}
                    data-testid="dashboard-widget-row"
                    className={`flex flex-row items-center gap-2.5 py-1.5 border-b text-sm ${hairline}`}
                  >
                    <span className="flex-1 min-w-0 truncate">{w.name}</span>
                    <span
                      data-testid="dashboard-widget-status"
                      className={`text-xs whitespace-nowrap ${
                        st.ok
                          ? status.success.text
                          : `${status.warning.text} font-semibold`
                      }`}
                    >
                      {st.text}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <span className={`text-sm ${muted}`}>No widgets yet.</span>
          )}
          <span className={`text-xs ${muted}`}>
            Change the layout from the dashboard itself (Edit layout).
          </span>
        </DetailSection>
      </div>
      <SettingsSaveBar
        note={DASHBOARDS_NOTE}
        dirty={dirty}
        saving={saving}
        canSave={!!draft.name.trim()}
        onSave={save}
        onDiscard={discard}
        testId="dashboards-save-bar"
        statusTestId="dashboards-changes"
      />
      <PublishDashboardModal
        isOpen={publishOpen}
        setIsOpen={setPublishOpen}
        appId={appId}
        workspaceId={ws.id}
        workspaceName={ws.name}
      />
      {connectionProblems ? (
        <CantPublishModal
          isOpen
          what="dashboard"
          verb="exported"
          problems={connectionProblems}
          onBack={() => setConnectionProblems(null)}
          onOpenConnections={() => setConnectionProblems(null)}
        />
      ) : null}
      {isAuthGateOpen ? authGate : null}
    </div>
  );
};

export default DashboardDetail;
