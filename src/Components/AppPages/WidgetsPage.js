import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  ConfirmationModal,
  DropdownPanel,
  FontAwesomeIcon,
  MenuItem2,
  Modal,
  StatusBadge,
  useStatusTokens,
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
import { InstallWidgetPicker } from "../Settings/details/InstallWidgetPicker";
import { DiscoverWidgetsDetail } from "../Settings/details/DiscoverWidgetsDetail";
import { InstallProgressModal } from "../Settings/details/InstallProgressModal";
import { PublishWidgetModal } from "../Settings/details/PublishWidgetModal";
import { UpdateAllWidgetsModal } from "../Settings/sections/UpdateAllWidgetsModal";
import { useWidgetInstall } from "./useWidgetInstall";
import { uninstallCopy, widgetOrgs } from "./widgetSummary";
import {
  BoardPage,
  BoardRow,
  BoardSubheading,
  OverflowMenu,
} from "./ManageLayout";
import {
  PackageDetail,
  WidgetDetail,
  failedChecks,
  openBuilder,
} from "./WidgetDetails";
import { builtInRows, installedRows, justBuilt } from "./widgetsBoard";
import { ComponentManager } from "../../ComponentManager";
import { useWidgetRegistryVersion } from "../../hooks/useWidgetRegistryVersion";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Build a widget" (the Library board): with AI, or by hand. */
const BuildWidgetMenu = ({ onPick }) => {
  const [open, setOpen] = useState(false);
  const items = [
    { value: "dash-team", label: "Make with AI" },
    { value: "builder", label: "Build it by hand" },
  ];
  return (
    <div className="relative" data-testid="build-widget-menu">
      <Button2 title="Build a widget" onClick={() => setOpen((v) => !v)} />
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

/** What a ZIP / folder install did. */
const InstallResult = ({ result, onBack, muted }) => {
  const statusTokens = useStatusTokens();
  const failed = result.status === "error";
  return (
    <div className="flex flex-col gap-3">
      <span
        className={`flex flex-row items-center gap-2 text-sm ${
          failed ? statusTokens.error.text : ""
        }`}
      >
        <FontAwesomeIcon
          icon={failed ? "circle-xmark" : "circle-check"}
          className={
            failed ? statusTokens.error.icon : statusTokens.success.icon
          }
        />
        {result.message}
      </span>
      {result.details && result.details.length ? (
        <div className={`flex flex-col gap-1 pl-6 text-xs ${muted}`}>
          {result.details.map((w, i) => (
            <span key={i}>{w.displayName || w.name || String(w)}</span>
          ))}
        </div>
      ) : null}
      <div>
        <Button3 title="Install another" size="sm" onClick={onBack} />
      </div>
    </div>
  );
};

/**
 * WidgetsPage — Settings › Widgets, as the Library board draws it
 * (DASH-317): "Widgets" with Build a widget and Browse registry; the widget
 * just built (Preview, Add to <dashboard>); the Dash widgets as cards
 * ("Built into Dash"); then every installed widget as a row (its providers,
 * the dashboards it's on, Add to <dashboard>). A row's name opens its
 * package (PackageDetail: update, uninstall, publish, permissions, its
 * widgets) in place, with "← Widgets" back. Update all and Clean up drafts
 * sit by "Installed" when there are any; installing from a file or a
 * folder is in the ⋯ by the heading.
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
  // "Add to <dashboard>" (DASH-317): the dashboard in front, and adding a
  // widget (its key) to it. Without them the Add buttons don't show.
  currentWorkspaceId = null,
  currentWorkspaceName = null,
  onAddWidget = null,
}) => {
  const { muted, hairline, selectedBg } = useConfigTokens();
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
  // null | "picker" | "discover" | "result"
  const [mode, setMode] = useState(null);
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
  const builtIns = builtInRows(orgs, componentMap);
  const installed = installedRows(orgs, { failedChecks });
  const fresh = justBuilt(orgs, { workspaceId: currentWorkspaceId });
  // "Add to <dashboard>": with a dashboard in front (a draft isn't ready).
  const canAdd = (key) =>
    !!onAddWidget &&
    !!currentWorkspaceName &&
    !drafts.some((d) => d.name === key);
  const addLabel = `Add to ${currentWorkspaceName || "dashboard"}`;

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
          },
        }),
      );
    } else if (option === "builder") {
      setMode(null);
      openBuilder();
    } else if (option === "discover") {
      setMode("discover");
    } else if (option === "zip" || option === "folder") {
      install.clearResult();
      await (option === "zip"
        ? install.installFromZip()
        : install.loadFolder());
      setMode("result");
    }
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

  // { pkg, widget? } — widget: the widget page Uninstall was asked from.
  const askRemove = (pkg, widget = null) => setRemoveTarget({ pkg, widget });
  const confirmRemove = async () => {
    const pkg = removeTarget && removeTarget.pkg;
    setRemoveTarget(null);
    if (!pkg) return;
    try {
      if (pkg.isDraft) {
        await Promise.allSettled(
          pkg.widgets.map((w) =>
            w.draftId && window.mainApi?.drafts?.delete
              ? window.mainApi.drafts.delete(w.draftId)
              : uninstallWidget(w.name),
          ),
        );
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
      // Drafts with a metadata row go through drafts:delete; orphaned draft
      // folders (no row) through the regular uninstall.
      await Promise.allSettled(
        draftsTarget.map((d) =>
          d.draftId && window.mainApi?.drafts?.delete
            ? window.mainApi.drafts.delete(d.draftId)
            : uninstallWidget(d.name),
        ),
      );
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
  if (mode === "picker" || (mode === "result" && !install.result)) {
    detail = <InstallWidgetPicker onSelect={pick} />;
  } else if (mode === "discover") {
    detail = (
      <DiscoverWidgetsDetail
        onBack={() => setMode(null)}
        initialQuery={
          installRequest && installRequest.action === "discover"
            ? installRequest.query || null
            : null
        }
      />
    );
  } else if (mode === "result") {
    detail = (
      <InstallResult
        result={install.result}
        onBack={() => setMode("picker")}
        muted={muted}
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

  const openRow = (row) => {
    const pkg = allPkgs.find((p) => p.id === row.packageId);
    if (pkg) openPackage(pkg);
  };
  const addButton = (key, { primary = false, size = "sm" } = {}) =>
    canAdd(key) ? (
      primary ? (
        <Button title={addLabel} onClick={() => onAddWidget(key)} />
      ) : (
        <Button2
          title={addLabel}
          size={size}
          onClick={() => onAddWidget(key)}
        />
      )
    ) : null;
  const freshPkg = fresh ? allPkgs.find((p) => p.id === fresh.packageId) : null;
  const freshWidget =
    freshPkg && freshPkg.widgets.find((w) => w.name === fresh.key);

  const page = (
    <>
      {fresh ? (
        <div
          data-testid="just-built"
          className={`flex flex-row flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5 ${hairline} ${selectedBg}`}
        >
          <span className="flex flex-row items-center gap-2 min-w-0">
            <StatusBadge
              state="info"
              size="xs"
              dot={false}
              label="Just built"
            />
            <strong className="font-semibold truncate">{fresh.title}</strong>
          </span>
          <span className="flex flex-row items-center gap-2">
            {freshWidget ? (
              <Button2
                title="Preview"
                onClick={() => openWidgetPage(freshPkg, freshWidget)}
              />
            ) : null}
            {addButton(fresh.key, { primary: true })}
          </span>
        </div>
      ) : null}
      {builtIns.length ? (
        <>
          <BoardSubheading>Built into Dash</BoardSubheading>
          <div
            role="list"
            aria-label="Built into Dash"
            className="grid gap-3"
            // The board's cards: as many 240px columns as fit.
            style={{
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            }}
          >
            {builtIns.map((row) => (
              <div
                key={row.key}
                role="listitem"
                data-testid="builtin-widget-card"
                className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 ${hairline}`}
              >
                {/* The name opens its package (what's in it, kept). */}
                <button
                  type="button"
                  onClick={() => openRow(row)}
                  aria-label={`${row.title}: open its package`}
                  className="font-semibold text-left hover:underline"
                >
                  {row.title}
                </button>
                {addButton(row.key)}
              </div>
            ))}
          </div>
        </>
      ) : null}
      <BoardSubheading
        action={
          // Page-wide actions, only when there's something to do.
          isChecking || packagesWithUpdates.length || drafts.length ? (
            <span className="flex flex-row flex-wrap items-center gap-2">
              {isChecking && !packagesWithUpdates.length ? (
                <span className={`text-xs ${muted}`}>
                  Checking for updates…
                </span>
              ) : null}
              {packagesWithUpdates.length ? (
                <Button3
                  title={`${plural(packagesWithUpdates.length, "update")} · Update all`}
                  size="sm"
                  onClick={() => setUpdateAllOpen(true)}
                />
              ) : null}
              {drafts.length ? (
                <Button3
                  title={`Clean up ${plural(drafts.length, "draft")}`}
                  size="sm"
                  onClick={() => setDraftsTarget(drafts)}
                />
              ) : null}
            </span>
          ) : null
        }
      >
        Installed
      </BoardSubheading>
      <div role="list" aria-label="Installed widgets" className="flex flex-col">
        {installed.map((row) => (
          <BoardRow
            key={`${row.packageId}:${row.key}`}
            testId="widget-row"
            name={row.title}
            openLabel={`${row.title}: open its package`}
            onOpen={() => openRow(row)}
            meta={row.meta}
          >
            {row.fix ? (
              <span data-testid="package-checks-failed">
                <StatusBadge
                  state="warning"
                  size="xs"
                  dot={false}
                  label="Fix"
                />
              </span>
            ) : row.update ? (
              <span data-testid="package-update">
                <StatusBadge
                  state="info"
                  size="xs"
                  dot={false}
                  label="Update"
                />
              </span>
            ) : row.draft ? (
              <StatusBadge
                state="neutral"
                size="xs"
                dot={false}
                label="Draft"
              />
            ) : null}
            {addButton(row.key)}
          </BoardRow>
        ))}
        {!installed.length ? (
          <span className={`text-sm ${muted}`}>
            {isLoading
              ? "Loading widgets…"
              : error
                ? `Couldn't load widgets: ${error}`
                : "No widgets installed yet."}
          </span>
        ) : null}
      </div>
    </>
  );

  return (
    <BoardPage
      testId="widgets-page"
      heading="Widgets"
      headingAction={
        <>
          {/* Kept (left of the board's two): installing a package from a file or a folder. */}
          <OverflowMenu
            ariaLabel="More ways to add a widget"
            quiet
            items={[
              { label: "Install from a file", onClick: () => pick("zip") },
              { label: "Install from a folder", onClick: () => pick("folder") },
            ]}
          />
          <BuildWidgetMenu onPick={pick} />
          <Button2 title="Browse registry" onClick={() => pick("discover")} />
        </>
      }
      detail={detail}
      backLabel="Widgets"
      onBack={() => {
        setMode(null);
        setSelection(null);
      }}
      detailLabel={
        mode ? "Add a widget" : selectedWidget ? "Widget" : "Package"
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
              if (!open) install.closeProgress();
            }}
            widgets={install.progress.widgets}
            isComplete={install.progress.complete}
            action={install.progress.action}
            onDone={install.closeProgress}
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
