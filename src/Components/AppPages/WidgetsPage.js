import React, { useContext, useEffect, useMemo, useState } from "react";
import { connectionName } from "../../utils/widgetConnections";
import {
  Button2,
  Button3,
  ConfirmationModal,
  DropdownPanel,
  ListRow,
  MenuItem2,
  Modal,
  SearchInput,
  SelectInput,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { AppContext } from "../../Context/App/AppContext";
import { useRegistryIdentity } from "./useRegistryIdentity";
import { useInstalledWidgets } from "../../hooks/useInstalledWidgets";
import { useWidgetUpdates } from "../../hooks/useWidgetUpdates";
import {
  isRegistryAuthError,
  useRegistryAuthGate,
} from "../../hooks/useRegistryAuthGate";
import { WidgetPreflightReview } from "../WidgetPreflightReview";
import { DiscoverWidgetsDetail } from "../Settings/details/DiscoverWidgetsDetail";
import { InstallProgressModal } from "../Settings/details/InstallProgressModal";
import { PublishWidgetModal } from "../Settings/details/PublishWidgetModal";
import { UpdateAllWidgetsModal } from "../Settings/sections/UpdateAllWidgetsModal";
import { useWidgetInstall } from "./useWidgetInstall";
import { uninstallCopy, widgetOrgs } from "./widgetSummary";
import { BoardPage } from "./ManageLayout";
import {
  PackageDetail,
  WidgetDetail,
  failedChecks,
  openBuilder,
} from "./WidgetDetails";
import { widgetRows } from "./widgetsBoard";
import {
  NO_WIDGET_FILTERS,
  filterWidgets,
  hasActiveWidgetFilters,
  widgetCountText,
  widgetGroups,
  widgetProviderTypes,
} from "../Navigation/widgetFilters";
import { ComponentManager } from "../../ComponentManager";
import { useWidgetRegistryVersion } from "../../hooks/useWidgetRegistryVersion";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/**
 * A worded menu button (the mockup's Install and Build a widget): its
 * items say what's behind it. `items`: [{ value, label }].
 */
const WordedMenu = ({ title, ariaLabel, items, onPick, testId }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" data-testid={testId}>
      <Button2
        title={title}
        ariaLabel={ariaLabel}
        onClick={() => setOpen((v) => !v)}
      />
      <DropdownPanel
        isOpen={open}
        onClose={() => setOpen(false)}
        position="absolute right-0 top-full mt-1"
        align="right"
        width="w-56"
      >
        {items.map((item) => (
          <MenuItem2
            key={item.value}
            onClick={() => {
              setOpen(false);
              onPick(item.value);
            }}
          >
            {item.label}
          </MenuItem2>
        ))}
      </DropdownPanel>
    </div>
  );
};

/**
 * WidgetsPage — Settings › Widgets (DASH-345, the screen map's "Settings
 * Widgets"): "Widgets" with Install (From a .zip file…, From a folder…),
 * Build a widget (Make with AI, Build it by hand) and Browse registry; then
 * one list of every widget in Dash, A–Z, each with its package id under its
 * name, its providers, where it's used and its Fix / Update / Draft tag,
 * narrowed by the dashboard Add panel's filters (search, Show, Packages,
 * Providers, Events, Handlers, "N of M widgets", Clear). A row opens that
 * widget (WidgetDetail) in place, with "← Widgets" back; its header links
 * to its package (PackageDetail). Update all and Clean up drafts always
 * show, off when there's nothing to do. An install ends in its window:
 * Done closes it onto the list, refreshed. The page is app-wide: nothing
 * here acts on one dashboard.
 */
// The last install request (by nonce) the page has run, kept across
// remounts.
const handledInstallRequest = { current: null };

export const WidgetsPage = ({
  workspaces = [],
  credentials = null,
  onOpenWorkspace = null,
  onOpenPrivacySettings = null,
  // Settings › Providers on one provider: (section, providerName).
  onOpenAppSettings = null,
  // { action: "discover" | "zip" | "folder" | "select", nonce, package?,
  // query? } — select opens one of the user's packages; discover can start
  // on a search.
  installRequest = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const registryVersion = useWidgetRegistryVersion();
  const { widgets, isLoading, error, uninstallWidget, refresh } =
    useInstalledWidgets();
  const {
    updates,
    packagesWithUpdates,
    isChecking,
    updateWidget,
    updatePackages,
    batchStatus,
    isBatchUpdating,
    isUpdating,
    updateError,
    pendingPreflight,
    resolvePreflight,
  } = useWidgetUpdates(widgets, refresh);
  const { ensureAuthed, authGate } = useRegistryAuthGate();
  const install = useWidgetInstall(refresh);
  const appProviders = (useContext(AppContext) || {}).providers || {};
  const identity = useRegistryIdentity();

  // { packageId, widgetName? } — a package, or one of its widgets.
  const [selection, setSelection] = useState(null);
  // null | "discover"
  const [mode, setMode] = useState(null);
  // A registry package is open in Browse registry: its own "← Browse
  // registry" is the one back (DASH-345, 44).
  const [registryPkgOpen, setRegistryPkgOpen] = useState(false);
  // The list's filters (the dashboard Add panel's, widgetFilters.js).
  const [filters, setFilters] = useState(NO_WIDGET_FILTERS);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [draftsTarget, setDraftsTarget] = useState(null);
  const [isCleaning, setIsCleaning] = useState(false);
  const [updateAllOpen, setUpdateAllOpen] = useState(false);
  const [publishWidget, setPublishWidget] = useState(null);

  const orgs = useMemo(
    () =>
      widgetOrgs(widgets, { workspaces, updates, username: identity.username }),
    [widgets, workspaces, updates, identity.username],
  );
  // A package is open only once one is picked (the board's page first).
  const allPkgs = orgs.flatMap((o) => o.packages);
  const pickedPkg =
    (selection && allPkgs.find((p) => p.id === selection.packageId)) || null;
  const selectedPkg = pickedPkg;
  const selectedWidget =
    pickedPkg && selection.widgetName
      ? pickedPkg.widgets.find((w) => w.name === selection.widgetName) || null
      : null;
  const componentMap = useMemo(
    () => (ComponentManager.map && ComponentManager.map()) || {},
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registryVersion, widgets],
  );
  // Every widget in Dash, A–Z (50), as the shared filters narrow it.
  const rows = useMemo(
    () => widgetRows(orgs, { componentMap, failedChecks }),
    [orgs, componentMap],
  );
  const entries = rows.map((r) => r.entry);
  const shownKeys = new Set(
    filterWidgets(entries, filters, identity.username || "").map((e) => e.key),
  );
  const shown = rows.filter((r) => shownKeys.has(r.key));
  const filtering = hasActiveWidgetFilters(filters);
  const setFilter = (name) => (value) =>
    setFilters((prev) => ({
      ...prev,
      [name]: value && value.target ? value.target.value : value,
    }));
  const clearFilters = () => setFilters(NO_WIDGET_FILTERS);

  const toList = () => {
    setMode(null);
    setRegistryPkgOpen(false);
    setSelection(null);
  };
  const openPackage = (pkg) => {
    setMode(null);
    setSelection({ packageId: pkg.id });
  };
  const openWidgetPage = (pkg, widget) => {
    setMode(null);
    setSelection({ packageId: pkg.id, widgetName: widget.name });
  };
  // A package that's gone (uninstalled elsewhere, renamed) doesn't stay
  // picked, or come back picked if it's installed again later.
  useEffect(() => {
    if (isLoading) return;
    if (selection && !pickedPkg) setSelection(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, !!selection, !!pickedPkg]);
  const drafts = widgets.filter((w) => w.kind === "draft");

  const pick = async (option) => {
    if (option === "dash-team") {
      // The Dash team makes one: a new Dash Lead conversation about it
      // (lead-workspace release 6c, frame 41).
      setMode(null);
      window.dispatchEvent(
        new CustomEvent("dash:open-workspace", {
          detail: {
            key: "role:dashlead",
            making: { kind: "widget", from: "widgets" },
            way: "ai",
          },
        }),
      );
    } else if (option === "builder") {
      setMode(null);
      openBuilder();
    } else if (option === "discover") {
      setRegistryPkgOpen(false);
      setMode("discover");
    } else if (option === "zip" || option === "folder") {
      // The install ends in its window (Done: the list, refreshed); a
      // cancelled file or folder picker changes nothing (DASH-345, 46).
      await (option === "zip"
        ? install.installFromZip()
        : install.loadFolder());
    }
  };
  // An install's Done: close its window, onto the Widgets list (refreshed
  // by the install itself).
  const finishInstall = () => {
    install.closeProgress();
    toList();
  };

  // An install request: browse the registry, install
  // from a zip or load a folder, right here. Each request runs once — the
  // widget list changes when it installs, and that mustn't run it again
  // (Phase 1a-2: the file picker opened twice). Only "select" waits for
  // the list, until its package is in it. The page remounts on every visit
  // while the request stays set, so "handled" lives outside it (QA
  // 2026-10-22: each visit opened the file picker again).
  const handledRequest = handledInstallRequest;
  useEffect(() => {
    if (!installRequest || !installRequest.action) return;
    if (handledRequest.current === installRequest.nonce) return;
    if (installRequest.action === "select") {
      const want = String(installRequest.package || "").toLowerCase();
      const pkg = orgs
        .flatMap((o) => o.packages)
        .find((p) => String(p.id).toLowerCase() === want);
      setMode(null);
      if (pkg) {
        setSelection({ packageId: pkg.id });
        handledRequest.current = installRequest.nonce;
      }
      return;
    }
    handledRequest.current = installRequest.nonce;
    pick(installRequest.action);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installRequest && installRequest.nonce, widgets.length]);

  // Public packages update signed out; when the registry asks for a
  // sign-in (private, or expired), ask and try once more.
  const updatePackage = async (pkg) => {
    const name = pkg.widgets[0].name;
    try {
      await updateWidget(name, { throwOnError: true });
    } catch (err) {
      if (
        isRegistryAuthError(err) &&
        (await ensureAuthed({
          message: "Sign in to the registry to install this widget update.",
        }))
      ) {
        await updateWidget(name);
      }
    }
  };

  // A draft's delete: drafts:delete drops its metadata and files; a draft
  // that was built is also registered as a widget package, so it leaves
  // the widget registry too, or the list keeps showing it (DASH-345 e2e,
  // SM-W10 / SM-W19). An orphaned draft folder (no metadata row) goes
  // through the regular uninstall only.
  const deleteDraftWidget = async (w) => {
    if (w.draftId && window.mainApi?.drafts?.delete) {
      await window.mainApi.drafts.delete(w.draftId);
      // Saved before its first build: never registered.
      if (w.source === "draft") return;
    }
    await uninstallWidget(w.name);
  };

  // { pkg, widget? } — widget: the widget page Uninstall was asked from.
  const askRemove = (pkg, widget = null) => setRemoveTarget({ pkg, widget });
  const confirmRemove = async () => {
    const pkg = removeTarget && removeTarget.pkg;
    setRemoveTarget(null);
    if (!pkg) return;
    try {
      if (pkg.isDraft) {
        await Promise.allSettled(pkg.widgets.map(deleteDraftWidget));
        await refresh();
      } else {
        // Uninstall is package-level: one widget takes its siblings with it.
        await uninstallWidget(pkg.widgets[0].name);
      }
      if (selection && selection.packageId === pkg.id) setSelection(null);
    } catch (err) {
      console.error("[WidgetsPage] Uninstall error:", err);
    }
  };

  const confirmCleanup = async () => {
    if (isCleaning || !draftsTarget || !draftsTarget.length) return;
    setIsCleaning(true);
    try {
      await Promise.allSettled(draftsTarget.map(deleteDraftWidget));
      await refresh();
    } finally {
      setIsCleaning(false);
      setDraftsTarget(null);
    }
  };

  // A draft's Delete: what goes, and where it's used.
  const draftDeleteMessage = (pkg) => {
    const head = "This permanently deletes the draft and its files.";
    if (!pkg.usedOn.length) return head;
    const names = pkg.usedOn.map((u) => u.workspaceName).join(", ");
    return `${head} It's used on ${plural(
      pkg.usedOn.length,
      "dashboard",
    )} (${names}), which will show it as missing.`;
  };
  const removePkg = removeTarget && removeTarget.pkg;
  const removeCopy =
    removePkg && !removePkg.isDraft
      ? uninstallCopy(removePkg, removeTarget.widget)
      : null;

  let detail;
  if (mode === "discover") {
    detail = (
      <DiscoverWidgetsDetail
        onPackageOpenChange={setRegistryPkgOpen}
        initialQuery={
          installRequest && installRequest.action === "discover"
            ? installRequest.query || null
            : null
        }
      />
    );
  } else if (selectedPkg && selectedWidget) {
    detail = (
      <WidgetDetail
        key={`${selectedPkg.id}|${selectedWidget.name}`}
        pkg={selectedPkg}
        widget={selectedWidget}
        workspaces={workspaces}
        appProviders={appProviders}
        onOpenWorkspace={onOpenWorkspace}
        onOpenPackage={openPackage}
        onRemove={askRemove}
      />
    );
  } else if (selectedPkg) {
    detail = (
      <PackageDetail
        key={selectedPkg.id}
        pkg={selectedPkg}
        appProviders={appProviders}
        updateError={updateError}
        isUpdating={
          !!isUpdating && selectedPkg.widgets.some((w) => w.name === isUpdating)
        }
        identity={identity}
        onOpenWidget={openWidgetPage}
        onOpenProvider={
          onOpenAppSettings
            ? (name) => onOpenAppSettings("providers", name)
            : null
        }
        onOpenPrivacySettings={onOpenPrivacySettings}
        onUpdate={updatePackage}
        onPublish={(pkg) => setPublishWidget(pkg.widgets[0])}
        onRemove={(pkg) => askRemove(pkg)}
      />
    );
  } else {
    detail = null;
  }

  // A row opens that widget (47).
  const openRow = (row) => {
    const pkg = allPkgs.find((p) => p.id === row.packageId);
    const widget = pkg && pkg.widgets.find((w) => w.name === row.key);
    if (widget) openWidgetPage(pkg, widget);
  };
  const filterSelect = (name, label, options) => (
    <SelectInput
      size="sm"
      ariaLabel={label}
      value={filters[name]}
      onChange={setFilter(name)}
      options={options}
    />
  );
  const tag = (row) =>
    row.fix ? (
      <span data-testid="package-checks-failed">
        <StatusBadge state="warning" size="xs" dot={false} label="Fix" />
      </span>
    ) : row.update ? (
      <span data-testid="package-update">
        <StatusBadge state="info" size="xs" dot={false} label="Update" />
      </span>
    ) : row.draft ? (
      <StatusBadge state="neutral" size="xs" dot={false} label="Draft" />
    ) : null;

  const page = (
    <>
      <div className="flex flex-col gap-2">
        <SearchInput
          value={filters.query}
          onChange={setFilter("query")}
          placeholder="Search widgets..."
          ariaLabel="Search widgets"
        />
        <div
          role="group"
          aria-label="Filters"
          className="grid gap-2"
          style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}
        >
          {filterSelect("source", "Show", [
            { value: "all", label: "All widgets" },
            { value: "mine", label: "Mine" },
            { value: "installed", label: "Installed" },
            { value: "builtin", label: "Built in" },
          ])}
          {filterSelect("group", "Packages", [
            { value: "all", label: "All Packages" },
            ...widgetGroups(entries).map((x) => ({ value: x, label: x })),
          ])}
          {filterSelect("provider", "Connections", [
            { value: "all", label: "All Connections" },
            { value: "none", label: "No Connections" },
            ...widgetProviderTypes(entries).map((x) => ({
              value: x,
              label: connectionName(x),
            })),
          ])}
          {filterSelect("events", "Events", [
            { value: "all", label: "Events: Any" },
            { value: "yes", label: "Has Events" },
            { value: "no", label: "No Events" },
          ])}
          {filterSelect("handlers", "Handlers", [
            { value: "all", label: "Handlers: Any" },
            { value: "yes", label: "Has Handlers" },
            { value: "no", label: "No Handlers" },
          ])}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex flex-row flex-wrap items-center justify-between gap-2">
          <span className="flex flex-row items-center gap-2">
            <span className={`text-xs ${muted}`} data-testid="widget-count">
              {widgetCountText(shown.length, rows.length, filtering)}
            </span>
            <Button3
              size="sm"
              title="Clear"
              disabled={!filtering}
              tooltip={filtering ? undefined : "No filters to clear"}
              onClick={clearFilters}
            />
          </span>
          {/* Page-wide actions: always here, off with nothing to do (48). */}
          <span className="flex flex-row flex-wrap items-center gap-2">
            {isChecking && !packagesWithUpdates.length ? (
              <span className={`text-xs ${muted}`}>Checking for updates…</span>
            ) : null}
            <Button3
              size="sm"
              title={
                packagesWithUpdates.length
                  ? `${plural(packagesWithUpdates.length, "update")} · Update all`
                  : "Update all"
              }
              disabled={!packagesWithUpdates.length}
              tooltip={
                packagesWithUpdates.length
                  ? undefined
                  : "Every package is up to date"
              }
              onClick={() => setUpdateAllOpen(true)}
            />
            <Button3
              size="sm"
              title={
                drafts.length
                  ? `Clean up ${plural(drafts.length, "draft")}`
                  : "Clean up drafts"
              }
              disabled={!drafts.length}
              tooltip={drafts.length ? undefined : "No drafts to clean up"}
              onClick={() => setDraftsTarget(drafts)}
            />
          </span>
        </div>
        <div role="list" aria-label="Widgets" className="flex flex-col">
          {shown.map((row, i) => (
            <div
              key={`${row.packageId}:${row.key}`}
              role="listitem"
              data-testid="widget-row"
              data-name={row.title}
              className={i ? `border-t ${hairline}` : ""}
            >
              <ListRow
                className="rounded-none"
                title={row.title}
                meta={row.subtitle}
                ariaLabel={`Open ${row.title}`}
                onClick={() => openRow(row)}
                control={
                  <span className="flex flex-row items-center gap-3">
                    <span className={`text-xs ${muted}`}>{row.meta}</span>
                    {tag(row)}
                  </span>
                }
              />
            </div>
          ))}
          {!rows.length ? (
            <span className={`text-sm ${muted}`}>
              {isLoading
                ? "Loading widgets…"
                : error
                  ? `Couldn't load widgets: ${error}`
                  : "No widgets installed yet."}
            </span>
          ) : !shown.length ? (
            <div className="flex flex-col items-center gap-2 p-6">
              <span className={`text-xs ${muted}`}>No widgets match</span>
              <Button3 size="sm" title="Clear filters" onClick={clearFilters} />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );

  return (
    <BoardPage
      testId="widgets-page"
      heading="Widgets"
      headingAction={
        <>
          {/* 45: a worded Install menu (no ⋯). */}
          <WordedMenu
            title="Install"
            ariaLabel="Install a widget from a file or a folder"
            testId="install-widget-menu"
            items={[
              { value: "zip", label: "From a .zip file…" },
              { value: "folder", label: "From a folder…" },
            ]}
            onPick={pick}
          />
          <WordedMenu
            title="Build a widget"
            testId="build-widget-menu"
            items={[
              { value: "dash-team", label: "Make with AI" },
              { value: "builder", label: "Build it by hand" },
            ]}
            onPick={pick}
          />
          <Button2 title="Browse registry" onClick={() => pick("discover")} />
        </>
      }
      detail={detail}
      backLabel="Widgets"
      // A registry package has its own "← Browse registry": one back (44).
      hideBack={mode === "discover" && registryPkgOpen}
      onBack={toList}
      detailLabel={
        mode ? "Browse registry" : selectedWidget ? "Widget" : "Package"
      }
      detailTestId="widget-detail"
      modals={
        <>
          <ConfirmationModal
            isOpen={!!removeTarget}
            setIsOpen={() => setRemoveTarget(null)}
            title={
              removePkg && removePkg.isDraft
                ? "Delete draft?"
                : removeCopy
                  ? removeCopy.title
                  : ""
            }
            message={
              removePkg && removePkg.isDraft
                ? draftDeleteMessage(removePkg)
                : null
            }
            confirmLabel={
              removePkg && removePkg.isDraft ? "Delete" : "Uninstall"
            }
            variant="danger"
            onConfirm={confirmRemove}
            onCancel={() => setRemoveTarget(null)}
          >
            {removeCopy ? (
              <div
                className="flex flex-col gap-2 text-sm"
                data-testid="uninstall-copy"
              >
                <span>{removeCopy.intro}</span>
                {removeCopy.items.length ? (
                  <ul className="flex flex-col gap-0.5 pl-4 list-disc">
                    {removeCopy.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {removeCopy.note ? (
                  <span className={muted}>{removeCopy.note}</span>
                ) : null}
              </div>
            ) : null}
          </ConfirmationModal>
          <ConfirmationModal
            isOpen={!!draftsTarget}
            setIsOpen={(open) => {
              // Don't close mid-delete — a partial cleanup would look done.
              if (isCleaning) return;
              if (!open) setDraftsTarget(null);
            }}
            title="Clean up drafts?"
            message={
              draftsTarget
                ? `This permanently deletes ${plural(
                    draftsTarget.length,
                    "in-progress widget",
                  )} and their files: ${draftsTarget
                    .map((d) => d.displayName || d.name)
                    .join(", ")}. This can't be undone.`
                : ""
            }
            confirmLabel={
              isCleaning
                ? "Deleting…"
                : `Delete ${plural((draftsTarget || []).length, "draft")}`
            }
            variant="danger"
            onConfirm={confirmCleanup}
            onCancel={() => {
              if (!isCleaning) setDraftsTarget(null);
            }}
          />
          <InstallProgressModal
            isOpen={install.progress.open}
            setIsOpen={(open) => {
              if (!open) finishInstall();
            }}
            widgets={install.progress.widgets}
            isComplete={install.progress.complete}
            action={install.progress.action}
            notes={install.progress.notes}
            onDone={finishInstall}
          />
          {/* A ZIP whose package is installed already (Phase 1a-2). */}
          <ConfirmationModal
            isOpen={!!install.replace}
            setIsOpen={(open) => {
              if (!open) install.cancelReplace();
            }}
            title="Replace the installed package?"
            message={
              install.replace
                ? `${install.replace.name} is already installed. Replace it with the one in this file? Its widgets on your dashboards will use the new code.`
                : ""
            }
            confirmLabel="Replace it"
            onConfirm={install.confirmReplace}
            onCancel={install.cancelReplace}
          />
          {publishWidget ? (
            <PublishWidgetModal
              isOpen={!!publishWidget}
              setIsOpen={(open) => {
                if (!open) {
                  setPublishWidget(null);
                  // A publish just happened (maybe): update "Published v…".
                  identity.refresh();
                }
              }}
              appId={credentials?.appId}
              widget={publishWidget}
            />
          ) : null}
          <UpdateAllWidgetsModal
            isOpen={updateAllOpen}
            setIsOpen={setUpdateAllOpen}
            packages={packagesWithUpdates}
            batchStatus={batchStatus}
            isBatchUpdating={isBatchUpdating}
            onConfirm={async (names) => {
              // Public packages update signed out. Rows the registry refused
              // for a sign-in get one more try after signing in.
              const first = await updatePackages(names);
              const refused = ((first && first.failedDetails) || [])
                .filter((d) => isRegistryAuthError(d.error))
                .map((d) => d.name);
              if (
                !refused.length ||
                !(await ensureAuthed({
                  message: "Sign in to the registry to install widget updates.",
                }))
              ) {
                return first;
              }
              const again = await updatePackages(refused, { keepStatus: true });
              return {
                succeeded: [
                  ...(first.succeeded || []),
                  ...(again.succeeded || []),
                ],
                failed: (first.failed || [])
                  .filter((n) => !refused.includes(n))
                  .concat(again.failed || []),
                failedDetails: (first.failedDetails || [])
                  .filter((d) => !refused.includes(d.name))
                  .concat(again.failedDetails || []),
              };
            }}
          />
          {/* Permission consent for a batch update that asks for new access. */}
          <Modal
            isOpen={!!pendingPreflight}
            setIsOpen={(open) => {
              if (!open && typeof resolvePreflight === "function") {
                resolvePreflight(null);
              }
            }}
          >
            <WidgetPreflightReview
              pendingPreflight={pendingPreflight}
              resolvePreflight={resolvePreflight}
            />
          </Modal>
          {/* Last, so the sign-in modal stacks above the update modal. */}
          {authGate}
        </>
      }
    >
      {page}
    </BoardPage>
  );
};

export default WidgetsPage;
