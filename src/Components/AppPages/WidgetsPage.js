import React, { useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Button,
  Button3,
  ConfirmationModal,
  DropdownPanel,
  FontAwesomeIcon,
  ListRow,
  MenuItem2,
  Modal,
  SearchInput,
  SegmentedControl,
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
import { SettingsFooterSlot } from "../Settings/SettingsSaveBar";
import { useWidgetInstall } from "./useWidgetInstall";
import {
  filterOrgs,
  packageWidgets,
  uninstallCopy,
  widgetOrgs,
  widgetTitle,
} from "./widgetSummary";
import { ManageLayout } from "./ManageLayout";
import {
  PackageDetail,
  PackageIcon,
  WidgetDetail,
  WidgetIcon,
  failedChecks,
  openBuilder,
  packageName,
  usedText,
} from "./WidgetDetails";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// The list's filter (the mockup): All, In use, Updates, Mine.
const CHIPS = [
  { value: "all", label: "All" },
  { value: "inUse", label: "In use" },
  { value: "updates", label: "Updates" },
  { value: "mine", label: "Mine" },
];
const FOOTER_NOTE =
  "Click a package for its details. Click a widget to preview it.";

/** The Settings window's footer note (DASH-298's slot), when in Settings. */
const FooterNote = ({ text }) => {
  const slot = useContext(SettingsFooterSlot);
  return slot && slot.note ? createPortal(text, slot.note) : null;
};

/** "+ Add widget ▾": the ways to get one. */
const AddWidgetMenu = ({ onPick }) => {
  const [open, setOpen] = useState(false);
  const items = [
    { value: "discover", label: "Browse the registry" },
    { value: "dash-team", label: "Make with AI" },
    { value: "builder", label: "Build it by hand" },
    { value: "zip", label: "Install from a file" },
    { value: "folder", label: "Install from a folder" },
  ];
  return (
    <div className="relative" data-testid="add-widget-menu">
      <Button
        title="+ Add widget ▾"
        size="sm"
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
 * WidgetsPage — Settings › Widgets (DASH-300, the mockup; before it
 * app-navigation NAV-008): a narrow list column — "Widgets" and "+ Add
 * widget ▾" (browse the registry, make with AI, build by hand, install from
 * a file or a folder), search, All / In use / Updates / Mine — whose rows are
 * packages (an outlined box, the name in monospace, version and widget
 * count, an Update or Fix tag), each with its widgets indented under it and
 * where each is used. Beside it, a flat detail: the package (PackageDetail)
 * or the widget (WidgetDetail) picked; the first package until one is.
 * Update all and Clean up drafts sit under the list when there are any.
 * Nothing is edited in place, so the Settings footer is just Done.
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
  const { muted } = useConfigTokens();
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

  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("all");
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
  // Each kept package with the widgets to list under it: those the search
  // matched, under the chip (In use lists only the used ones).
  const visible = filterOrgs(orgs, { query, chip })
    .flatMap((o) => o.packages)
    .map((pkg) => {
      const keep = new Set(packageWidgets(pkg, chip).map((w) => w.name));
      return {
        ...pkg,
        shownWidgets: pkg.matched.filter((w) => keep.has(w.name)),
      };
    })
    .filter((pkg) => pkg.shownWidgets.length || chip !== "inUse");
  // Looked up among every package, not just the filtered ones: a filter
  // never swaps the open package for another. Nothing picked yet: the
  // first package listed.
  const allPkgs = orgs.flatMap((o) => o.packages);
  const pickedPkg =
    (selection && allPkgs.find((p) => p.id === selection.packageId)) || null;
  const selectedPkg =
    pickedPkg ||
    (visible[0] && allPkgs.find((p) => p.id === visible[0].id)) ||
    null;
  const selectedWidget =
    pickedPkg && selection.widgetName
      ? pickedPkg.widgets.find((w) => w.name === selection.widgetName) || null
      : null;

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
        setQuery("");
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
        onBack={() => setMode("picker")}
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
    detail = (
      <span className={`text-sm ${muted}`}>
        {isLoading
          ? "Loading widgets…"
          : error
            ? `Couldn't load widgets: ${error}`
            : !widgets.length
              ? "No widgets installed yet."
              : "No widgets match."}
      </span>
    );
  }

  const isPicked = (pkg, w = null) =>
    !mode &&
    !!selectedPkg &&
    selectedPkg.id === pkg.id &&
    (w ? !!selectedWidget && selectedWidget.name === w.name : !selectedWidget);
  // A package's group: its row (it opens), then its widgets indented.
  const packageGroup = (pkg) => (
    <div
      key={pkg.id}
      className="flex flex-col gap-px mb-2"
      data-testid="package-group"
    >
      <ListRow
        testId="package-row"
        size="sm"
        icon={<PackageIcon />}
        mono={!pkg.isBuiltIn && !pkg.isDraft}
        title={packageName(pkg)}
        ariaLabel={`${packageName(pkg)}: package`}
        meta={
          pkg.isDraft
            ? `Draft · ${plural(pkg.widgets.length, "widget")}`
            : // The user's own, never published (the mockup); known only
              // signed in.
              pkg.mine &&
                identity.signedIn &&
                !identity.publishedVersion(pkg.id)
              ? "Yours · not published"
              : `${pkg.version ? `v${pkg.version} · ` : ""}${plural(
                  pkg.widgets.length,
                  "widget",
                )}`
        }
        selected={isPicked(pkg)}
        onClick={() => openPackage(pkg)}
        control={
          failedChecks(pkg) ? (
            <span className="pr-2" data-testid="package-checks-failed">
              <StatusBadge state="warning" compact label="Fix" />
            </span>
          ) : pkg.update ? (
            <span className="pr-2" data-testid="package-update">
              <StatusBadge state="info" compact label="Update" />
            </span>
          ) : null
        }
      />
      {pkg.shownWidgets.map((w) => (
        <ListRow
          key={`${pkg.id}:${w.name}`}
          testId="widget-row"
          size="sm"
          className="pl-5"
          icon={<WidgetIcon widget={w} />}
          title={widgetTitle(w)}
          selected={isPicked(pkg, w)}
          onClick={() => openWidgetPage(pkg, w)}
          control={
            <span className={`text-xs whitespace-nowrap pr-2 ${muted}`}>
              {usedText(pkg, w)}
            </span>
          }
        />
      ))}
    </div>
  );

  return (
    <ManageLayout
      layout="columns"
      testId="widgets-page"
      heading="Widgets"
      headingAction={<AddWidgetMenu onPick={pick} />}
      listLabel="Widgets"
      detailLabel={selectedWidget ? "Widget" : "Package"}
      detailTestId="widget-detail"
      toolbar={
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search widgets and packages"
          />
          <SegmentedControl
            ariaLabel="Show"
            options={CHIPS}
            value={chip}
            onChange={setChip}
            // xs (DASH-298): all four fit the 272px column.
            size="xs"
            block
          />
        </>
      }
      list={
        <>
          {visible.map((pkg) => packageGroup(pkg))}
          {!visible.length && !isLoading ? (
            <span className={`text-sm px-2 ${muted}`}>
              {query.trim()
                ? `No widgets match \u201c${query.trim()}\u201d.`
                : "No widgets match."}
            </span>
          ) : null}
        </>
      }
      // Page-wide actions, only when there's something to do.
      listFooter={
        isChecking || packagesWithUpdates.length || drafts.length ? (
          <div className="flex flex-row flex-wrap items-center gap-2">
            {isChecking && !packagesWithUpdates.length ? (
              <span className={`text-xs ${muted}`}>Checking for updates…</span>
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
          </div>
        ) : null
      }
      detail={detail}
    >
      <FooterNote text={FOOTER_NOTE} />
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
          removePkg && removePkg.isDraft ? draftDeleteMessage(removePkg) : null
        }
        confirmLabel={removePkg && removePkg.isDraft ? "Delete" : "Uninstall"}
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
            succeeded: [...(first.succeeded || []), ...(again.succeeded || [])],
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
    </ManageLayout>
  );
};

export default WidgetsPage;
