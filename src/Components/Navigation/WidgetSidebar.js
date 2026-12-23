import React, {
  useState,
  useMemo,
  useContext,
  useEffect,
  useCallback,
  useRef,
} from "react";
import {
  Button,
  Button3,
  Caption,
  FontAwesomeIcon,
  SearchInput,
  SegmentedControl,
  Sidebar,
  StatusBadge,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { ComponentManager } from "../../ComponentManager";
import {
  NO_WIDGET_FILTERS,
  filterWidgets,
  hasActiveWidgetFilters,
  widgetCountText,
  widgetGroup,
  widgetGroups,
  widgetProviderTypes,
} from "./widgetFilters";
import { useWidgetRegistryVersion } from "../../hooks/useWidgetRegistryVersion";
import { useRegistrySearch } from "../../hooks/useRegistrySearch";
import { RegistryAuthModal } from "../Registry/RegistryAuthModal";
import { InstallProgressModal } from "../Settings/details/InstallProgressModal";
import { isDraftPackage } from "../../utils/draftPackage";
import { recentlyCreated } from "./recentlyCreated";
import {
  DraggableWidgetItem,
  WidgetFilterSelects,
  WidgetGroup,
  widgetTitle,
} from "./WidgetLibraryParts";

// Re-exported for the modules (and tests) that import them from here.
export {
  widgetRowMeta,
  widgetTitle,
  GROUP_PREVIEW,
} from "./WidgetLibraryParts";

/**
 * The sidebar's widgets: every widget component, by key — not Widget Builder
 * drafts, which live in Manage › Widgets.
 */
export function sidebarWidgets(componentMap) {
  const map = componentMap || {};
  return Object.keys(map)
    .sort()
    .filter(
      (key) =>
        map[key] &&
        map[key].type === "widget" &&
        !isDraftPackage(map[key]._sourcePackage),
    )
    .map((key) => ({ key, widget: map[key] }));
}

// Theme tokens shared by the sidebar's rows and controls (light + dark).
function useSidebarTokens() {
  const currentTheme = (useContext(ThemeContext) || {}).currentTheme || {};
  return {
    muted: `${currentTheme["text-neutral-medium"] || ""} dr-role-muted`,
    strong: `${currentTheme["text-neutral-light"] || ""} dr-role-text`,
    hairline: `${currentTheme["border-neutral-dark"] || ""} dr-role-hairline`,
    field: `${currentTheme["bg-neutral-very-dark"] || ""} dr-role-well`,
    hoverBg: currentTheme["hover-bg-neutral-very-dark"] || "",
  };
}

/* ─── Discover Tab Content ─────────────────────────────────────────── */

const SidebarDiscoverContent = ({
  registry,
  onInstallSuccess,
  installedPackageNames,
}) => {
  const t = useSidebarTokens();
  const status = useStatusTokens();
  const [selectedPackageName, setSelectedPackageName] = useState(null);
  const [pendingInstallPkg, setPendingInstallPkg] = useState(null);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [progressWidgets, setProgressWidgets] = useState([]);
  const [progressComplete, setProgressComplete] = useState(false);
  const installActiveRef = useRef(false);

  // Check if a package is installed by name or scope/name
  const isPackageInstalled = useCallback(
    (pkg) => {
      // Check via WidgetRegistry (externally installed packages)
      if (
        installedPackageNames.has(pkg.name) ||
        (pkg.scope && installedPackageNames.has(`${pkg.scope}/${pkg.name}`))
      ) {
        return true;
      }
      // Check if any of this package's widgets are registered in ComponentManager
      // (covers built-in widgets loaded directly, not through the WidgetRegistry).
      // ComponentManager keys may be prefixed (e.g., "DashSamples_EventReceiverWidget")
      // so we also check if any key ends with the widget name.
      if (pkg.widgets?.length > 0) {
        const cMap = ComponentManager.componentMap();
        const cMapKeys = Object.keys(cMap);
        return pkg.widgets.some(
          (w) =>
            w.name in cMap ||
            cMapKeys.some((k) => k === w.name || k.endsWith(`_${w.name}`)),
        );
      }
      return false;
    },
    [installedPackageNames],
  );

  // Watch for install completion — avoids stale closure reads after await
  useEffect(() => {
    if (!installActiveRef.current) return;
    if (registry.isInstalling) return; // Still in progress

    // Install completed — clear the ref
    installActiveRef.current = false;

    if (registry.needsAuth) {
      // Auth needed — close modal, let inline RegistryAuthPrompt render
      setShowProgressModal(false);
      return;
    }

    if (registry.installError) {
      setProgressWidgets((prev) =>
        prev.map((w) => ({
          ...w,
          status: "failed",
          error: registry.installError,
        })),
      );
    } else {
      setProgressWidgets((prev) =>
        prev.map((w) => ({ ...w, status: "installed" })),
      );
    }
    setProgressComplete(true);
  }, [registry.isInstalling, registry.needsAuth, registry.installError]);

  const selectedPackage = useMemo(() => {
    if (!selectedPackageName) return null;
    return registry.packages.find((pkg) => pkg.name === selectedPackageName);
  }, [selectedPackageName, registry.packages]);

  const handleInstall = useCallback(
    async (pkg) => {
      if (!pkg.widgets?.length) return;
      setPendingInstallPkg(pkg);

      // Build progress items from package widgets
      const items = pkg.widgets.map((w) => ({
        packageName: pkg.name,
        displayName: w.displayName || w.name,
        status: "pending",
      }));

      setProgressWidgets(items);
      setProgressComplete(false);
      setShowProgressModal(true);
      installActiveRef.current = true;

      // Transition to downloading
      setProgressWidgets((prev) =>
        prev.map((w) => ({ ...w, status: "downloading" })),
      );

      // Call existing hook install — useEffect handles the result
      const installable = {
        isRegistry: true,
        packageName: pkg.name,
        packageScope: pkg.scope || null,
        downloadUrl: pkg.downloadUrl || "",
        packageVersion: pkg.version || "",
      };

      await registry.installPackage(installable);
    },
    [registry],
  );

  const handleProgressDone = useCallback(() => {
    setShowProgressModal(false);
    setProgressWidgets([]);
    setProgressComplete(false);

    // If install was successful, trigger the success flash
    if (!registry.installError) {
      onInstallSuccess(
        pendingInstallPkg?.displayName || pendingInstallPkg?.name || "Package",
      );
      setSelectedPackageName(null);
    }
    setPendingInstallPkg(null);
  }, [onInstallSuccess, pendingInstallPkg, registry.installError]);

  // Detail view for a selected package
  if (selectedPackage) {
    const pkg = selectedPackage;
    const isInstalled = isPackageInstalled(pkg);
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto px-3 py-2">
          {/* Back button */}
          <div className="mb-3">
            <Button3 size="sm" onClick={() => setSelectedPackageName(null)}>
              <span className="inline-flex items-center gap-1.5">
                <FontAwesomeIcon icon="arrow-left" className="h-3 w-3" />
                Back
              </span>
            </Button3>
          </div>

          {/* Package header */}
          <div className="flex items-start gap-2 mb-3">
            <FontAwesomeIcon
              icon="cube"
              className={`h-4 w-4 mt-0.5 flex-shrink-0 ${t.muted}`}
            />
            <div className="min-w-0">
              <div
                className={`flex items-center gap-1.5 font-medium text-sm ${t.strong}`}
              >
                <span className="truncate">{pkg.displayName || pkg.name}</span>
                {isInstalled && (
                  <StatusBadge
                    state="success"
                    label="Installed"
                    className="flex-shrink-0"
                  />
                )}
              </div>
              <div className={`text-xs ${t.muted}`}>
                {pkg.author && <span>{pkg.author} &middot; </span>}v
                {pkg.version || "0.0.0"}
              </div>
            </div>
          </div>

          {/* Description */}
          {pkg.description && (
            <p className={`text-xs mb-3 line-clamp-3 ${t.muted}`}>
              {pkg.description}
            </p>
          )}

          {/* Tags */}
          {pkg.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-3">
              {pkg.tags.map((tag) => (
                <StatusBadge key={tag} state="neutral" label={tag} />
              ))}
            </div>
          )}

          {/* Included widgets */}
          {pkg.widgets?.length > 0 && (
            <div className="mb-3">
              <div
                className={`text-xs font-medium uppercase tracking-wider mb-1.5 ${t.muted}`}
              >
                Included Widgets
              </div>
              <div className="flex flex-col gap-1">
                {pkg.widgets.map((w) => (
                  <div
                    key={w.name}
                    className={`flex flex-col gap-1 px-2 py-1.5 rounded-md border text-xs ${t.hairline}`}
                  >
                    <span className={`font-medium ${t.strong}`}>
                      {w.displayName || w.name}
                    </span>
                    {w.providers?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {w.providers.map((p) => (
                          <StatusBadge
                            key={p.type}
                            state="info"
                            label={p.type}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Install error */}
          {registry.installError && (
            <div
              className={`text-xs rounded-md px-2 py-1.5 mb-3 whitespace-pre-wrap ${status.error.bg} ${status.error.text}`}
            >
              {registry.installError}
            </div>
          )}
        </div>

        {/* Install button pinned to bottom */}
        <div className="px-3 py-2 flex-shrink-0">
          <Button
            block
            size="sm"
            onClick={() => handleInstall(pkg)}
            disabled={registry.isInstalling || isInstalled}
            title={
              isInstalled
                ? "Installed"
                : registry.isInstalling
                  ? "Installing..."
                  : "Install Package"
            }
          />
        </div>

        <InstallProgressModal
          isOpen={showProgressModal}
          setIsOpen={setShowProgressModal}
          widgets={progressWidgets}
          isComplete={progressComplete}
          onDone={handleProgressDone}
        />

        <RegistryAuthModal
          isOpen={registry.needsAuth}
          setIsOpen={(open) => {
            if (!open) registry.clearNeedsAuth();
          }}
          onAuthenticated={() => {
            registry.clearNeedsAuth();
            if (pendingInstallPkg) handleInstall(pendingInstallPkg);
          }}
          onCancel={() => {
            registry.clearNeedsAuth();
            setPendingInstallPkg(null);
          }}
          message="Sign in to install this widget from the Dash Registry."
        />
      </div>
    );
  }

  // Loading state
  if (registry.isLoading) {
    return (
      <div
        className={`flex flex-col items-center justify-center py-8 ${t.muted}`}
      >
        <FontAwesomeIcon icon="spinner" spin className="h-4 w-4 mb-2" />
        <span className="text-xs">Loading registry...</span>
      </div>
    );
  }

  // Error state
  if (registry.error) {
    return (
      <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
        <span className={`text-xs mb-2 ${status.error.icon}`}>
          {registry.error}
        </span>
        <Button3 size="sm" title="Retry" onClick={registry.retry} />
      </div>
    );
  }

  // Empty state
  if (registry.packages.length === 0) {
    return (
      <div
        className={`flex flex-col items-center justify-center py-8 px-4 text-center ${t.muted}`}
      >
        <FontAwesomeIcon icon="compass" className="h-5 w-5 mb-2" />
        <span className="text-sm">No packages found</span>
        {registry.searchQuery && (
          <span className="text-xs mt-1">Try a different search term</span>
        )}
      </div>
    );
  }

  // Package list
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto">
        <div className="flex flex-col gap-1 px-3 py-1">
          {registry.packages.map((pkg) => {
            const isInstalled = isPackageInstalled(pkg);
            const packageRef =
              pkg.scope && pkg.name
                ? `@${String(pkg.scope).replace(/^@/, "")}/${pkg.name}`
                : pkg.name;
            const widgetCount = pkg.widgets?.length || 0;
            return (
              <button
                key={pkg.name}
                type="button"
                onClick={() => setSelectedPackageName(pkg.name)}
                className={`flex items-start gap-2 px-3 py-2 rounded-md text-left border transition-colors w-full ${t.hairline} ${t.hoverBg}`}
              >
                <FontAwesomeIcon
                  icon="cube"
                  className={`h-3 w-3 flex-shrink-0 mt-1 ${t.muted}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-medium truncate flex-1 min-w-0 ${t.strong}`}
                    >
                      {pkg.displayName || pkg.name}
                    </span>
                    {isInstalled && (
                      <StatusBadge
                        state="success"
                        label="Installed"
                        compact
                        className="flex-shrink-0"
                      />
                    )}
                  </div>
                  {packageRef && (
                    <div
                      className={`text-xs font-mono truncate mt-0.5 ${t.muted}`}
                      title={packageRef}
                    >
                      {packageRef}
                    </div>
                  )}
                  <div className={`text-xs truncate mt-0.5 ${t.muted}`}>
                    {pkg.author ? `${pkg.author} · ` : ""}
                    {widgetCount} widget{widgetCount !== 1 ? "s" : ""}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      {/* Package count footer */}
      <div className="px-3 py-1.5 flex-shrink-0">
        <span className={`text-xs ${t.muted}`}>
          {registry.packages.length} package
          {registry.packages.length !== 1 ? "s" : ""}
        </span>
      </div>
    </div>
  );
};

/* ─── Main Sidebar ─────────────────────────────────────────────────── */

/**
 * @param {boolean} [embedded] shown inside the dashboard Edit panel's Add
 *   tab (phase 1b): always expanded, no collapse trigger, full width.
 * @param {string} [username] signed-in registry username, for the Mine filter.
 */
export const WidgetSidebar = ({
  collapsed: collapsedProp,
  onCollapsedChange,
  embedded = false,
  username = "",
  // Phase 1d: click a widget to place it in the selected empty cell.
  onPick = null,
}) => {
  const collapsed = embedded ? false : collapsedProp;
  const t = useSidebarTokens();
  const status = useStatusTokens();

  // Tab state
  const [activeTab, setActiveTab] = useState("installed"); // "installed" | "discover"
  const [installSuccess, setInstallSuccess] = useState(null);

  // Registry hook (only active when discover tab is shown)
  const registry = useRegistrySearch();

  // Filter state (the shared widget filters, widgetFilters.js): search,
  // Show (Mine / Installed / Built in, create-entry CRE-010 AC2), Packages,
  // Providers, Events, Handlers.
  const [filters, setFilters] = useState(NO_WIDGET_FILTERS);
  const setFilter = (name) => (value) =>
    setFilters((prev) => ({ ...prev, [name]: value }));
  const setSearchQuery = setFilter("query");
  const { query: searchQuery } = filters;

  // Counter from the shared `dash:widgets-updated` event so the
  // sidebar re-derives whenever widgets install / update / uninstall.
  const widgetVersion = useWidgetRegistryVersion();

  // Flat list of all widgets
  const allWidgets = useMemo(
    () => sidebarWidgets(ComponentManager.map()),
    [widgetVersion],
  );

  // Set of installed package identifiers for "Installed" badge in Discover tab.
  // Stores folder names, package names, and "author/name" keys for matching.
  const [installedPackageNames, setInstalledPackageNames] = useState(new Set());
  // The registry's entries, for when each package was installed.
  const [registryEntries, setRegistryEntries] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const loadInstalled = async () => {
      try {
        const widgets = await window.mainApi.widgets.list();
        if (cancelled) return;
        const names = new Set();
        for (const w of widgets) {
          // w is a config object with name, path, author, etc.
          if (w.name) names.add(w.name);
          // Extract folder name from path (matches registry pkg.name)
          if (w.path) {
            const folderName = w.path.split("/").pop();
            if (folderName) names.add(folderName);
          }
          // Add author-scoped keys for disambiguation
          if (w.author && w.name) {
            names.add(`${w.author}/${w.name}`);
          }
          if (w.author && w.path) {
            const folderName = w.path.split("/").pop();
            if (folderName) names.add(`${w.author}/${folderName}`);
          }
        }
        setInstalledPackageNames(names);
        setRegistryEntries(Array.isArray(widgets) ? widgets : []);
      } catch (err) {
        console.error("[WidgetSidebar] Error loading installed widgets:", err);
      }
    };
    loadInstalled();
    return () => {
      cancelled = true;
    };
  }, [widgetVersion]);

  // Derive unique groups for dropdown (package > author > "Other")
  const uniqueAuthors = useMemo(() => widgetGroups(allWidgets), [allWidgets]);

  // Derive unique provider types for the filter dropdown (null-safe: a
  // null entry in a widget's `providers` once crashed the whole sidebar).
  const uniqueProviders = useMemo(
    () => widgetProviderTypes(allWidgets),
    [allWidgets],
  );

  // Filtered + grouped widgets
  const filteredGrouped = useMemo(() => {
    const filtered = filterWidgets(allWidgets, filters, username);

    // Group by package > author > "Other"
    const groups = {};
    filtered.forEach(({ key, widget }) => {
      const group = widgetGroup(widget);
      if (!groups[group]) groups[group] = [];
      groups[group].push({ key, widget });
    });
    return groups;
  }, [allWidgets, filters, username]);

  const filteredCount = Object.values(filteredGrouped).reduce(
    (sum, arr) => sum + arr.length,
    0,
  );
  const totalCount = allWidgets.length;
  const hasActiveFilters = hasActiveWidgetFilters(filters);

  const clearFilters = () => setFilters(NO_WIDGET_FILTERS);

  const authorNames = Object.keys(filteredGrouped).sort();

  // What the user made recently, first — while nothing narrows the list
  // (a search or filter shows its matches in their usual groups).
  const recent = useMemo(
    () =>
      hasActiveFilters
        ? []
        : recentlyCreated(allWidgets, registryEntries, { username }),
    [hasActiveFilters, allWidgets, registryEntries, username],
  );

  // Install success handler — switch to installed tab + show flash
  const handleInstallSuccess = useCallback((packageName) => {
    setInstallSuccess(`${packageName} installed`);
    setActiveTab("installed");
    const timer = setTimeout(() => setInstallSuccess(null), 3000);
    return () => clearTimeout(timer);
  }, []);

  // The edit panel's Add tab (DASH-331, the Layout editor board): one
  // scrolling column — Installed / Registry, the search, Show, the four
  // filters, the count, then the groups (three widgets each, then "Show N
  // more"). dash-react parts only.
  if (embedded) {
    return (
      <div
        className="flex flex-col flex-1 min-h-0 overflow-y-auto"
        data-testid="widget-library"
      >
        <div className="flex flex-col gap-3 p-4">
          <SegmentedControl
            block
            size="sm"
            ariaLabel="Widgets from"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { value: "installed", label: "Installed" },
              { value: "discover", label: "Registry" },
            ]}
          />
          {activeTab === "installed" ? (
            <>
              <SearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search widgets..."
                ariaLabel="Search widgets"
              />
              <WidgetFilterSelects
                filters={filters}
                setFilter={setFilter}
                packages={uniqueAuthors}
                providers={uniqueProviders}
              />
              <div className="flex items-center justify-between">
                <Caption>
                  {widgetCountText(filteredCount, totalCount, hasActiveFilters)}
                </Caption>
                {hasActiveFilters && (
                  <Button3 size="sm" title="Clear" onClick={clearFilters} />
                )}
              </div>
              {installSuccess ? (
                <div
                  role="status"
                  className={`flex items-center gap-2 text-xs ${status.success.icon}`}
                >
                  <FontAwesomeIcon icon="circle-check" className="h-3 w-3" />
                  {installSuccess}
                </div>
              ) : null}
              {authorNames.length > 0 ? (
                <>
                  {recent.length > 0 ? (
                    <WidgetGroup
                      label="Recently created"
                      items={recent}
                      onPick={onPick}
                      testId="recently-created"
                    />
                  ) : null}
                  {authorNames.map((author) => (
                    <WidgetGroup
                      key={author}
                      label={author}
                      items={filteredGrouped[author]}
                      onPick={onPick}
                      // A search or filter shows every match.
                      showAll={hasActiveFilters}
                    />
                  ))}
                </>
              ) : (
                <div
                  className={`flex flex-col items-center justify-center gap-2 py-8 text-center ${t.muted}`}
                >
                  <span className="text-sm">No widgets match</span>
                  {hasActiveFilters && (
                    <Button3
                      size="sm"
                      title="Clear filters"
                      onClick={clearFilters}
                    />
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <SearchInput
                value={registry.searchQuery}
                onChange={registry.setSearchQuery}
                placeholder="Search registry..."
                ariaLabel="Search registry"
              />
              <SidebarDiscoverContent
                registry={registry}
                onInstallSuccess={handleInstallSuccess}
                installedPackageNames={installedPackageNames}
              />
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <Sidebar
      collapsed={collapsed}
      onCollapsedChange={onCollapsedChange}
      side="right"
      width={embedded ? "w-full" : "w-64"}
      collapsedWidth="w-12"
    >
      <Sidebar.Header>
        <div className="flex items-center justify-between">
          {embedded ? <span /> : <Sidebar.Trigger />}
          {!collapsed && (
            <SegmentedControl
              ariaLabel="Widget source"
              size="sm"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "installed", label: "Installed" },
                {
                  value: "discover",
                  label: embedded ? "Registry" : "Discover",
                },
              ]}
            />
          )}
        </div>
      </Sidebar.Header>

      {/* Search & Filter section — only when expanded */}
      {!collapsed && activeTab === "installed" && (
        <div className="flex flex-col gap-2 px-3 pb-2 flex-shrink-0">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search widgets..."
          />

          <WidgetFilterSelects
            filters={filters}
            setFilter={setFilter}
            packages={uniqueAuthors}
            providers={uniqueProviders}
          />

          {/* Result count + clear */}
          <div className="flex items-center justify-between px-0.5">
            <span className={`text-xs ${t.muted}`}>
              {widgetCountText(filteredCount, totalCount, hasActiveFilters)}
            </span>
            {hasActiveFilters && (
              <Button3 size="sm" title="Clear" onClick={clearFilters} />
            )}
          </div>
        </div>
      )}

      {/* Discover search bar */}
      {!collapsed && activeTab === "discover" && (
        <div className="flex flex-col gap-2 px-3 pb-2 flex-shrink-0">
          <SearchInput
            value={registry.searchQuery}
            onChange={registry.setSearchQuery}
            placeholder="Search registry..."
          />
        </div>
      )}

      <Sidebar.Content>
        {collapsed ? (
          <>
            <Sidebar.Item
              icon={
                <FontAwesomeIcon icon="puzzle-piece" className="h-3.5 w-3.5" />
              }
              onClick={() => {
                setActiveTab("installed");
                onCollapsedChange && onCollapsedChange(false);
              }}
            >
              Widgets
            </Sidebar.Item>
            <Sidebar.Item
              icon={<FontAwesomeIcon icon="compass" className="h-3.5 w-3.5" />}
              onClick={() => {
                setActiveTab("discover");
                onCollapsedChange && onCollapsedChange(false);
              }}
            >
              Discover
            </Sidebar.Item>
          </>
        ) : activeTab === "installed" ? (
          authorNames.length > 0 ? (
            <>
              {recent.length > 0 ? (
                <Sidebar.Group label="Recently created">
                  <div
                    className="flex flex-col gap-2"
                    data-testid="recently-created"
                  >
                    {recent.map(({ key, widget }) => (
                      <DraggableWidgetItem
                        key={key}
                        widgetKey={key}
                        widget={widget}
                        onPick={onPick}
                      />
                    ))}
                  </div>
                </Sidebar.Group>
              ) : null}
              {authorNames.map((author) => (
                <Sidebar.Group key={author} label={author}>
                  <div className="flex flex-col gap-2">
                    {filteredGrouped[author].map(({ key, widget }) => (
                      <DraggableWidgetItem
                        key={key}
                        widgetKey={key}
                        widget={widget}
                        onPick={onPick}
                      />
                    ))}
                  </div>
                </Sidebar.Group>
              ))}
            </>
          ) : (
            <div
              className={`flex flex-col items-center justify-center gap-2 py-8 px-4 text-center ${t.muted}`}
            >
              <span className="text-sm">No widgets match</span>
              {hasActiveFilters && (
                <Button3
                  size="sm"
                  title="Clear filters"
                  onClick={clearFilters}
                />
              )}
            </div>
          )
        ) : (
          <SidebarDiscoverContent
            registry={registry}
            onInstallSuccess={handleInstallSuccess}
            installedPackageNames={installedPackageNames}
          />
        )}
      </Sidebar.Content>

      {/* Footer — only on installed tab, shows install success flash */}
      {!collapsed && activeTab === "installed" && installSuccess && (
        <Sidebar.Footer>
          <div
            className={`flex items-center gap-2 text-xs px-1 py-1 ${status.success.icon}`}
          >
            <FontAwesomeIcon icon="circle-check" className="h-3 w-3" />
            {installSuccess}
          </div>
        </Sidebar.Footer>
      )}
    </Sidebar>
  );
};
