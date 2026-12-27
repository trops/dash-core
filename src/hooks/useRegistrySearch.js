import { useState, useEffect, useCallback, useMemo } from "react";
import { cleanIpcError } from "../utils/errorUtils";
import { isRegistryAuthError } from "./useRegistryAuthGate";

/**
 * useRegistrySearch — shared hook for browsing and installing registry packages.
 *
 * Extracted from EnhancedWidgetDropdown so the same logic can power the
 * Discover tab inside AppSettingsModal (and anywhere else).
 *
 * Options:
 *   filterByCapabilities – if true (default), only show packages compatible
 *                          with the app's API capabilities
 *
 * Returns:
 *   packages      – raw package objects from the registry
 *   flatWidgets   – flattened widget entries with `isRegistry: true`
 *   isLoading     – true while a search request is in flight
 *   error         – error message string (or null)
 *   searchQuery / setSearchQuery – controlled search input
 *   isInstalling  – true during an install
 *   installError  – install error string (or null)
 *   search()      – manually trigger a search
 *   installPackage(widget) – install a specific registry widget
 *   showAllPackages / setShowAllPackages – toggle to show incompatible packages
 *   appCapabilities – the app's API namespaces
 */
/**
 * What installing a registry widget's package takes: its scoped id (e.g.
 * "@trops/slack", the install key) and its download URL with the version
 * and name filled in. Shared with the add flows' "Install and try"
 * (DASH-315).
 */
export function registryInstallArgs(widget) {
  const {
    packageName,
    packageScope,
    downloadUrl = "",
    packageVersion,
  } = widget || {};
  const scopedId = packageScope
    ? `@${packageScope.replace(/^@/, "")}/${packageName}`
    : packageName;
  const resolvedUrl = String(downloadUrl || "")
    .replace(/\{version\}/g, packageVersion)
    .replace(/\{name\}/g, packageName);
  return { scopedId, resolvedUrl };
}

export const useRegistrySearch = ({ filterByCapabilities = true } = {}) => {
  // Start in the loading state so consumers don't briefly render an
  // empty-list state during the initial debounce window before the first
  // search fires.
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [packages, setPackages] = useState([]);
  const [flatWidgets, setFlatWidgets] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isInstalling, setIsInstalling] = useState(false);
  const [installError, setInstallError] = useState(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [showAllPackages, setShowAllPackages] = useState(false);

  // Discover app capabilities from window.mainApi
  const appCapabilities = useMemo(() => {
    if (typeof window !== "undefined" && window.mainApi) {
      return Object.keys(window.mainApi);
    }
    return [];
  }, []);

  const search = useCallback(
    async (query) => {
      // Graceful fallback when running outside Electron
      if (!window.mainApi?.registry) {
        setPackages([]);
        setFlatWidgets([]);
        return;
      }

      setIsLoading(true);
      setError(null);
      try {
        // Not dashboards: they list the widgets they use.
        const filters = { type: "widget" };
        if (
          filterByCapabilities &&
          !showAllPackages &&
          appCapabilities.length
        ) {
          filters.appCapabilities = appCapabilities;
        }
        const result = await window.mainApi.registry.search(
          query ?? searchQuery,
          filters,
        );
        // Only include packages that contain at least one widget
        // (filters out theme-only packages, etc.)
        const pkgs = (result.packages || []).filter(
          (pkg) => pkg.widgets && pkg.widgets.length > 0,
        );
        setPackages(pkgs);

        // Flatten packages into widget entries
        const capSet = new Set(appCapabilities.map((c) => c.toLowerCase()));
        const widgets = [];
        for (const pkg of pkgs) {
          // Compute missing APIs for the entire package
          const allApiProviders = [];
          for (const p of pkg.providers || []) {
            if (p.providerClass === "api" && p.required !== false) {
              allApiProviders.push(p.type);
            }
          }
          for (const w of pkg.widgets || []) {
            for (const p of w.providers || []) {
              if (p.providerClass === "api" && p.required !== false) {
                allApiProviders.push(p.type);
              }
            }
          }
          const missingApis = [...new Set(allApiProviders)].filter(
            (api) => !capSet.has(api.toLowerCase()),
          );

          for (const widget of pkg.widgets || []) {
            widgets.push({
              key: `${pkg.name}/${widget.name}`,
              name: widget.displayName || widget.name,
              description: widget.description || "",
              icon: widget.icon || null,
              providers: widget.providers || [],
              // Absent when it was published before they were listed.
              events: widget.events,
              eventHandlers: widget.eventHandlers,
              isRegistry: true,
              packageName: pkg.name,
              packageScope: pkg.scope || null,
              packageDisplayName: pkg.displayName || pkg.name,
              packageVersion: pkg.version,
              packageAuthor: pkg.author || "",
              packageDescription: pkg.description || "",
              packageTags: pkg.tags || [],
              packageCategory: pkg.category || "",
              downloadUrl: pkg.downloadUrl || "",
              repository: pkg.repository || "",
              publishedAt: pkg.publishedAt || "",
              packageWidgets: pkg.widgets || [],
              appOrigin: pkg.appOrigin || null,
              packageProviders: pkg.providers || [],
              missingApis,
            });
          }
        }
        setFlatWidgets(widgets);
      } catch (err) {
        console.error("[useRegistrySearch] Registry error:", err);
        setError(cleanIpcError(err.message) || "Failed to load registry");
        setPackages([]);
        setFlatWidgets([]);
      } finally {
        setIsLoading(false);
      }
    },
    [searchQuery, filterByCapabilities, showAllPackages, appCapabilities],
  );

  // Debounce search on query changes (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      search(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, showAllPackages]);

  const clearNeedsAuth = useCallback(() => setNeedsAuth(false), []);

  const installPackage = useCallback(async (widget) => {
    if (!widget || !widget.isRegistry) return;

    setIsInstalling(true);
    setInstallError(null);
    setNeedsAuth(false);

    try {
      // No sign-in check first: public packages install signed out, and
      // the registry asks for one (caught below) when it's needed.
      const { scopedId, resolvedUrl } = registryInstallArgs(widget);

      console.log(
        `[useRegistrySearch] Installing package: ${scopedId} from ${resolvedUrl}`,
      );

      await window.mainApi.widgets.install(scopedId, resolvedUrl);

      console.log(
        `[useRegistrySearch] Package ${scopedId} installed successfully`,
      );
    } catch (err) {
      console.error("[useRegistrySearch] Install error:", err);
      const msg = cleanIpcError(err.message || "Failed to install package");
      if (isRegistryAuthError(msg)) {
        setNeedsAuth(true);
      } else {
        setInstallError(msg);
      }
    } finally {
      setIsInstalling(false);
    }
  }, []);

  const retry = useCallback(() => {
    search(searchQuery);
  }, [search, searchQuery]);

  return {
    packages,
    flatWidgets,
    isLoading,
    error,
    searchQuery,
    setSearchQuery,
    isInstalling,
    installError,
    needsAuth,
    clearNeedsAuth,
    search,
    installPackage,
    retry,
    // refetch is an alias of retry, exposed under the name the
    // Wizard's sign-in flow uses to re-fetch the registry once
    // the user signs in (so private results show up without a
    // manual reload).
    refetch: retry,
    showAllPackages,
    setShowAllPackages,
    appCapabilities,
  };
};
