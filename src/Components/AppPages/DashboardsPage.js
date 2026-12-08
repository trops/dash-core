import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Button3,
  ConfirmationModal,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  ThemeContext,
  deepCopy,
} from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { useProfiles } from "../../hooks/useProfiles";
import { useGoals } from "../../hooks/useGoals";
import { ComponentManager } from "../../ComponentManager";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { ManageLayout } from "./ManageLayout";
import { dashboardSummary } from "./dashboardSummary";
import { useApprovalsByDashboard } from "./useApprovalsByDashboard";
import { saveErrorText } from "../../utils/saveErrorText";
import { dashboardCopy } from "../../utils/dashboardCopy";
import {
  NOT_IN_A_FOLDER,
  dashboardsIn,
  folderIcon,
  folderOf,
  newestFirst,
  sameId,
  withFolder,
} from "../../utils/dashboardFolders";
import { FolderDetail } from "./FolderDetail";
import { DashboardDetail } from "./DashboardDetail";
import {
  ALL,
  NEEDS_ATTENTION,
  attentionCount,
  dashboardsList,
} from "./dashboardsList";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";

// What a dragged dashboard row carries (its id).
const DRAG_TYPE = "application/x-dash-dashboard";
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const FILTERS = [
  { value: ALL, label: "All" },
  { value: NEEDS_ATTENTION, label: "Needs attention" },
];
// The detail's picks: a dashboard, a folder, or a folder being made.
const dashKey = (id) => `d:${id}`;
const folderKey = (id) => `f:${id}`;
const NEW_FOLDER = "new-folder";

const getWidgetConfig = (name) =>
  (name && ComponentManager.config(name)) || null;
const getWidgetRequirements = (name) =>
  (name && ComponentManager.config(name)?.providers) || [];

// Layout cleaned of runtime-only widgetConfig before saving (as Settings did).
function forSave(ws) {
  const copy = deepCopy(ws);
  copy.layout = (copy.layout || []).map((item) => {
    const cleaned = { ...item };
    delete cleaned.widgetConfig;
    return cleaned;
  });
  return copy;
}

/** A list row's small outlined square (22px) with its icon. */
const RowIcon = ({ icon }) => {
  const { muted, hairline } = useConfigTokens();
  return (
    <span
      aria-hidden="true"
      className={`flex-shrink-0 flex items-center justify-center h-6 w-6 rounded-md border text-xs ${hairline} ${muted}`}
    >
      <FontAwesomeIcon icon={icon} />
    </span>
  );
};

/**
 * DashboardsPage — Settings › Dashboards (DASH-301, the mockup; before it
 * app-navigation NAV-005 / NAV-017): a narrow list column — "Dashboards"
 * and "+ New dashboard", search, All / Needs attention, then each folder
 * (a group row: its icon, name and count) with its dashboards under it,
 * and "Not in a folder" with the rest; a dashboard that needs the user
 * shows how many things. Drag a dashboard onto a folder (or Not in a
 * folder) to move it.
 *
 * Beside it a flat detail: a folder (FolderDetail: rename, icon, its
 * dashboards with Open, delete) or a dashboard (DashboardDetail). Their
 * edits are saved by the Settings window's one Save / Discard; leaving
 * them (another item, the search or filter, closing Settings) asks first.
 */
export const DashboardsPage = ({
  workspaces = [],
  menuItems = [],
  dashApi = null,
  credentials = null,
  onReloadWorkspaces = null,
  onReloadMenuItems = null,
  // Open on a folder / with New folder open: { folder, newFolder, nonce }.
  folderLink = null,
  // "+ New dashboard" (AppPage: a Dash Lead conversation about making one).
  onNewDashboard = null,
  onOpenWorkspace = () => {},
  onOpenBotsView = () => {},
  onOpenDashboardConfig = () => {},
}) => {
  const { muted } = useConfigTokens();
  const themeCtx = useContext(ThemeContext) || {};
  const themes = themeCtx.themes || {};
  const dropRing = (themeCtx.currentTheme || {})["border-primary-medium"] || "";
  const appContext = useContext(AppContext) || {};
  const appProviders = appContext.providers || {};
  const approvalsFor = useApprovalsByDashboard();
  const appId = credentials?.appId;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(ALL);
  // "d:<id>" | "f:<id>" | NEW_FOLDER; null = the first in the list.
  const [selected, setSelected] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // Its goals go with it (goals-ledger PRD): the confirmation says how many.
  const { goals: deleteTargetGoals } = useGoals(
    deleteTarget ? deleteTarget.id : null,
  );
  const [deleteFolderTarget, setDeleteFolderTarget] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const profiles = useProfiles(appId);

  // Unsaved edits in the detail: leaving them asks first, and so does
  // closing Settings or another section.
  const [dirty, setDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState(null);
  const detailControl = useRef(null);
  useSettingsDirty(dirty);
  const guard = (leave) => {
    if (dirty) setPendingLeave(() => leave);
    else leave();
  };
  const discardAndLeave = () => {
    const leave = pendingLeave;
    setPendingLeave(null);
    if (detailControl.current) detailControl.current.discard();
    setDirty(false);
    if (leave) leave();
  };

  // A link from the left nav / Settings › Folders / New folder (⌘K).
  useEffect(() => {
    if (!folderLink) return;
    // Unsaved edits ask first, as any other way of leaving them does.
    if (folderLink.newFolder) guard(() => setSelected(NEW_FOLDER));
    else if (folderLink.folder && folderLink.folder !== "all") {
      guard(() => setSelected(folderKey(folderLink.folder)));
    }
  }, [folderLink?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const summaries = useMemo(() => {
    const map = new Map();
    for (const ws of workspaces) {
      map.set(
        ws.id,
        dashboardSummary(ws, {
          getWidgetConfig,
          getWidgetRequirements,
          appProviders,
          providersLoaded: appContext.providersLoaded,
        }),
      );
    }
    return map;
  }, [workspaces, appProviders, appContext.providersLoaded]);

  const { folders, loose } = dashboardsList({
    workspaces,
    menuItems,
    summaries,
    approvalsFor,
    query,
    filter,
  });
  const filtering = !!query.trim() || filter !== ALL;
  const shownDashboards = [...folders.flatMap((g) => g.items), ...loose];

  // What the detail shows: the pick if it's still there, else the first
  // dashboard in the list, else the first folder.
  const pickedWs =
    selected && selected.startsWith("d:")
      ? workspaces.find((ws) => String(ws.id) === selected.slice(2)) || null
      : null;
  const pickedFolder =
    selected && selected.startsWith("f:")
      ? menuItems.find((m) => sameId(m.id, selected.slice(2))) || null
      : null;
  let current = null;
  if (selected === NEW_FOLDER) current = { kind: "new" };
  else if (pickedWs) current = { kind: "dash", ws: pickedWs };
  else if (pickedFolder) current = { kind: "folder", folder: pickedFolder };
  else if (shownDashboards[0])
    current = { kind: "dash", ws: shownDashboards[0] };
  else if (folders[0]) current = { kind: "folder", folder: folders[0].folder };
  const currentKey = !current
    ? null
    : current.kind === "new"
      ? NEW_FOLDER
      : current.kind === "dash"
        ? dashKey(current.ws.id)
        : folderKey(current.folder.id);

  const notify = (title, err) =>
    window.dispatchEvent(
      new CustomEvent("dash:notify", {
        detail: {
          type: "error",
          title,
          message: saveErrorText(err) || "Try again.",
          duration: 8000,
        },
      }),
    );

  const saveDashboard = (ws) =>
    new Promise((resolve, reject) => {
      if (!dashApi || !appId) return reject(new Error("Not ready"));
      dashApi.saveWorkspace(
        appId,
        forSave(ws),
        () => resolve(),
        (e, err) => reject(err || e),
      );
    });

  const saveFolder = (folder) =>
    new Promise((resolve, reject) => {
      if (!dashApi || !appId) return reject(new Error("Not ready"));
      dashApi.saveMenuItem(
        appId,
        folder,
        (e, result) =>
          result && result.error ? reject(result) : resolve(result),
        (e, err) => reject(err || e),
      );
    });

  // Saved with the footer's Save: the list follows.
  const saveDashboardEdits = async (ws) => {
    try {
      await saveDashboard(ws);
      setDirty(false);
      onReloadWorkspaces && onReloadWorkspaces();
    } catch (err) {
      notify("Couldn't save the dashboard", err);
      throw err;
    }
  };
  const saveFolderEdits = async (folder, isNew) => {
    await saveFolder(folder);
    setDirty(false);
    onReloadMenuItems && onReloadMenuItems();
    if (isNew) setSelected(folderKey(folder.id));
  };

  // Not the registry package it came from; still credited (dashboardCopy).
  const duplicate = (ws) =>
    saveDashboard(dashboardCopy(ws))
      .then(() => onReloadWorkspaces && onReloadWorkspaces())
      .catch((err) => notify("Couldn't duplicate the dashboard", err));

  // Drag a dashboard onto a folder (or onto Not in a folder).
  const moveTo = (wsId, targetKey) => {
    const ws = workspaces.find((w) => String(w.id) === String(wsId));
    if (!ws) return;
    const folder =
      targetKey === NOT_IN_A_FOLDER
        ? null
        : menuItems.find((m) => sameId(m.id, targetKey)) || null;
    if (targetKey !== NOT_IN_A_FOLDER && !folder) return;
    const now = folderOf(ws, menuItems);
    if ((now && folder && sameId(now.id, folder.id)) || (!now && !folder))
      return;
    saveDashboard(withFolder(ws, folder))
      .then(() => onReloadWorkspaces && onReloadWorkspaces())
      .catch((err) => notify("Couldn't move the dashboard", err));
  };

  const dropProps = (targetKey) => ({
    onDragOver: (e) => {
      if (!Array.from(e.dataTransfer?.types || []).includes(DRAG_TYPE)) return;
      e.preventDefault();
      if (dragOver !== targetKey) setDragOver(targetKey);
    },
    onDragLeave: () => setDragOver((k) => (k === targetKey ? null : k)),
    onDrop: (e) => {
      e.preventDefault();
      setDragOver(null);
      const id = e.dataTransfer?.getData(DRAG_TYPE);
      // A move saves at once and reorders the list: unsaved edits ask first.
      if (id) guard(() => moveTo(id, targetKey));
    },
  });

  const confirmDelete = () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target || !dashApi || !appId) return;
    dashApi.deleteWorkspace(
      appId,
      target.id,
      () => {
        setDirty(false);
        if (selected === dashKey(target.id)) setSelected(null);
        onReloadWorkspaces && onReloadWorkspaces();
      },
      (e, err) => console.error("Delete dashboard error:", err),
    );
  };

  // Its dashboards stay: they're without a folder, on disk.
  const confirmDeleteFolder = () => {
    const target = deleteFolderTarget;
    setDeleteFolderTarget(null);
    if (!target || !dashApi || !appId) return;
    const failed = (err) =>
      notify(`Couldn't delete the folder "${target.name}"`, err);
    dashApi.deleteMenuItem(
      appId,
      target.id,
      (e, result) => {
        if (result && result.error) return failed(result);
        setDirty(false);
        setSelected(null);
        onReloadMenuItems && onReloadMenuItems();
        onReloadWorkspaces && onReloadWorkspaces();
      },
      (e, err) => failed(err),
    );
  };

  // Out of the active profile only — it stays on this computer.
  const confirmRemove = async () => {
    const target = removeTarget;
    setRemoveTarget(null);
    if (!target) return;
    const res = await profiles.removeFromActive("dashboards", target.id);
    if (!res.success) {
      window.dispatchEvent(
        new CustomEvent("dash:notify", {
          detail: {
            type: "error",
            title: "Couldn't remove the dashboard from this profile",
            message: res.error || "Try again.",
            duration: 8000,
          },
        }),
      );
      return;
    }
    setDirty(false);
    if (selected === dashKey(target.id)) setSelected(null);
    onReloadWorkspaces && onReloadWorkspaces();
  };
  const removeElsewhere = removeTarget
    ? profiles.otherHolders("dashboards", removeTarget.id)
    : [];

  const deleteFolderCount = deleteFolderTarget
    ? dashboardsIn(String(deleteFolderTarget.id), workspaces, menuItems).length
    : 0;

  // ─── List ────────────────────────────────────────────────────────
  const pick = (key) => guard(() => setSelected(key));
  // The first edit pins what's shown (it may only be the list's first
  // item): a list that reorders can't swap it, or its edits, away.
  const onDetailDirty = (d) => {
    setDirty(d);
    if (d && currentKey && selected !== currentKey) setSelected(currentKey);
  };
  const dropRingFor = (k) =>
    `rounded-md border-2 ${dragOver === k ? dropRing : "border-transparent"}`;

  const dashboardRow = (ws) => {
    const n = attentionCount(summaries.get(ws.id), approvalsFor(ws.id));
    const name = ws.name || "Untitled";
    return (
      <div
        key={ws.id}
        className="pl-5"
        draggable
        data-testid="dashboard-row"
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, String(ws.id));
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setDragOver(null)}
      >
        <ListRow
          size="sm"
          icon={<RowIcon icon="table-cells-large" />}
          title={<span data-name>{name}</span>}
          ariaLabel={
            n
              ? `${name}: ${plural(n, "thing")} need${n === 1 ? "s" : ""} attention`
              : name
          }
          selected={currentKey === dashKey(ws.id)}
          onClick={() => pick(dashKey(ws.id))}
          control={
            n ? (
              <span
                data-testid="dashboard-attention"
                className="pr-2"
                title={`${plural(n, "thing")} need${n === 1 ? "s" : ""} attention`}
              >
                <StatusBadge
                  state="warning"
                  size="xs"
                  dot={false}
                  label={String(n)}
                />
              </span>
            ) : null
          }
        />
      </div>
    );
  };

  const list = (
    <>
      {folders.map(({ folder, items, total }) => {
        const k = String(folder.id);
        return (
          <div
            key={k}
            className="flex flex-col gap-px mb-2"
            data-testid="dashboards-folder-group"
          >
            <div
              data-testid={`folder-${k}`}
              data-drop={dragOver === k ? "over" : undefined}
              className={dropRingFor(k)}
              {...dropProps(k)}
            >
              <ListRow
                icon={<RowIcon icon={folderIcon(folder)} />}
                title={
                  <span data-name className="font-semibold">
                    {folder.name || "Untitled"}
                  </span>
                }
                meta={plural(total, "dashboard")}
                ariaLabel={`${folder.name || "Untitled"} folder, ${plural(total, "dashboard")}`}
                selected={currentKey === folderKey(folder.id)}
                onClick={() => pick(folderKey(folder.id))}
              />
            </div>
            {items.map(dashboardRow)}
          </div>
        );
      })}
      {/* Also with nothing in it: dashboards are dragged out onto it. */}
      {loose.length || (!filtering && workspaces.length) ? (
        <div className="flex flex-col gap-px mb-2">
          <div
            data-testid={`folder-${NOT_IN_A_FOLDER}`}
            data-drop={dragOver === NOT_IN_A_FOLDER ? "over" : undefined}
            className={dropRingFor(NOT_IN_A_FOLDER)}
            {...dropProps(NOT_IN_A_FOLDER)}
          >
            <div
              className={`flex flex-row items-center gap-2 px-2 pt-1 pb-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
            >
              <span data-testid="not-in-a-folder" className="flex-1 truncate">
                Not in a folder
              </span>
              <span className="font-medium tracking-normal">
                {loose.length}
              </span>
            </div>
          </div>
          {loose.map(dashboardRow)}
        </div>
      ) : null}
      {!shownDashboards.length && !folders.length ? (
        <span className={`text-sm px-2 ${muted}`} data-testid="list-empty">
          {filtering
            ? filter === NEEDS_ATTENTION && !query.trim()
              ? "Nothing needs attention."
              : "No dashboards match."
            : "No dashboards yet."}
        </span>
      ) : null}
    </>
  );

  // ─── Detail ──────────────────────────────────────────────────────
  let detail;
  if (current && current.kind === "new") {
    detail = (
      <FolderDetail
        key="new-folder"
        isNew
        onSave={(f) => saveFolderEdits(f, true)}
        onCancelNew={() => setSelected(null)}
        onDirtyChange={onDetailDirty}
        controlRef={detailControl}
      />
    );
  } else if (current && current.kind === "folder") {
    const f = current.folder;
    detail = (
      <FolderDetail
        key={folderKey(f.id)}
        folder={f}
        dashboards={newestFirst(
          workspaces.filter((ws) => sameId(ws.menuId, f.id)),
        )}
        onSave={(next) => saveFolderEdits(next, false)}
        onDelete={setDeleteFolderTarget}
        onOpenDashboard={(ws) => guard(() => onOpenWorkspace(ws))}
        onDirtyChange={onDetailDirty}
        controlRef={detailControl}
      />
    );
  } else if (current && current.kind === "dash") {
    const ws = current.ws;
    detail = (
      <DashboardDetail
        key={dashKey(ws.id)}
        ws={ws}
        summary={summaries.get(ws.id)}
        approvals={approvalsFor(ws.id)}
        menuItems={menuItems}
        themes={themes}
        appId={appId}
        onSave={saveDashboardEdits}
        onDuplicate={duplicate}
        onOpenWorkspace={(w) => guard(() => onOpenWorkspace(w))}
        onOpenBotsView={(w) => guard(() => onOpenBotsView(w))}
        onOpenDashboardConfig={(w) => guard(() => onOpenDashboardConfig(w))}
        onRequestDelete={setDeleteTarget}
        onRequestRemoveFromProfile={
          profiles.hasProfiles ? setRemoveTarget : null
        }
        activeProfileName={profiles.active?.name}
        onDirtyChange={onDetailDirty}
        controlRef={detailControl}
      />
    );
  } else {
    detail = (
      <span className={`block px-7 pt-5 text-sm ${muted}`}>
        {workspaces.length || menuItems.length
          ? "No dashboards match."
          : "No dashboards yet."}
      </span>
    );
  }

  return (
    <ManageLayout
      layout="columns"
      testId="dashboards-page"
      heading="Dashboards"
      headingAction={
        onNewDashboard ? (
          <Button
            title="+ New dashboard"
            size="sm"
            onClick={() => guard(onNewDashboard)}
          />
        ) : null
      }
      toolbar={
        <>
          <SearchInput
            value={query}
            onChange={(v) => guard(() => setQuery(v))}
            placeholder="Search dashboards"
          />
          <SegmentedControl
            ariaLabel="Show"
            options={FILTERS}
            value={filter}
            onChange={(v) => guard(() => setFilter(v))}
            size="xs"
          />
        </>
      }
      listFooter={
        <Button3
          title="+ New folder"
          size="sm"
          onClick={() => pick(NEW_FOLDER)}
        />
      }
      listLabel="Dashboards"
      detailLabel={current && current.kind !== "dash" ? "Folder" : "Dashboard"}
      detailTestId="dashboard-detail"
      // The detail scrolls inside itself, above the window's footer.
      detailFlush
      list={list}
      detail={detail}
    >
      <ConfirmationModal
        isOpen={!!deleteTarget}
        setIsOpen={() => setDeleteTarget(null)}
        title="Delete dashboard"
        message={`Delete "${deleteTarget?.name || "Untitled"}"${
          profiles.hasProfiles ? " from this computer and every profile" : ""
        }? This can't be undone.${
          deleteTargetGoals.length
            ? ` Its ${deleteTargetGoals.length === 1 ? "job" : `${deleteTargetGoals.length} jobs`}, with their tasks, runs and proof, ${deleteTargetGoals.length === 1 ? "is" : "are"} deleted too.`
            : ""
        }`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <ConfirmationModal
        isOpen={!!deleteFolderTarget}
        setIsOpen={() => setDeleteFolderTarget(null)}
        title={`Delete folder "${deleteFolderTarget?.name || ""}"`}
        message={
          deleteFolderCount
            ? deleteFolderCount === 1
              ? "Its 1 dashboard stays — it moves to Not in a folder."
              : `Its ${deleteFolderCount} dashboards stay — they move to Not in a folder.`
            : "It's empty. Nothing else changes."
        }
        confirmLabel="Delete folder"
        variant="danger"
        onConfirm={confirmDeleteFolder}
        onCancel={() => setDeleteFolderTarget(null)}
      />
      <ConfirmationModal
        isOpen={!!removeTarget}
        setIsOpen={() => setRemoveTarget(null)}
        title={`Remove "${removeTarget?.name || "Untitled"}" from ${
          profiles.active?.name || "this profile"
        }`}
        message={
          removeElsewhere.length
            ? `"${removeTarget?.name || "Untitled"}" won't show in ${profiles.active?.name || "this profile"}. It stays in ${removeElsewhere.join(", ")}.`
            : `"${removeTarget?.name || "Untitled"}" isn't in any other profile, so it won't show anywhere. It stays on this computer — add it back in Settings › Profiles.`
        }
        confirmLabel="Remove"
        onConfirm={confirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />
      {pendingLeave ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setPendingLeave(null)}
          title="Discard unsaved changes?"
          message="Your changes here haven't been saved."
          confirmLabel="Discard"
          variant="danger"
          onConfirm={discardAndLeave}
          onCancel={() => setPendingLeave(null)}
        />
      ) : null}
    </ManageLayout>
  );
};

export default DashboardsPage;
