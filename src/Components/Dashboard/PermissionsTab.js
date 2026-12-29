import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  AlertBanner,
  Button,
  Button3,
  Card,
  PanelHeader,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "./ConfigListRow";
import { AppContext } from "../../Context/App/AppContext";
import { WidgetGrantRow } from "../Settings/sections/WidgetGrantRow";
import { GrantManuallyModal } from "../Settings/sections/GrantManuallyModal";
import { normalizeGrantsByProviderType } from "../../utils/normalizeGrantsByProviderType";
import { applyToolToggle } from "../Settings/sections/applyToolToggle";
import { applyPathRemoval } from "../Settings/sections/applyPathRemoval";
import { applyDomainItemRemoval } from "../Settings/sections/applyDomainItemRemoval";
import { forEachWidget } from "../../utils/providerResolution";
import { pickWidgetRef, isUserWidget } from "../../utils/widgetIdentity";

/**
 * PermissionsTab
 *
 * Dashboard-scoped MCP grants management. Lists every widget in the
 * current workspace alongside its declared permissions and current
 * grant state, with the same per-tool toggles + per-server "Allow
 * all" controls users get in Settings → Privacy.
 *
 * Wins over going to Settings → Privacy:
 *   - Filtered to JUST the widgets in this dashboard (not the global
 *     pile).
 *   - Top-of-tab "Allow all declared tools" approves every
 *     manifest-declared tool across every widget here in one click —
 *     the manual-trigger version of the workspace-open
 *     PreflightConsentModal.
 *
 * Reuses WidgetGrantRow + applyToolToggle / applyPathRemoval so the
 * behavior matches Settings → Privacy exactly. This is purely a
 * scoped + bulk-action wrapper.
 */
export const PermissionsTab = ({ workspace }) => {
  const { providers } = React.useContext(AppContext);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);
  const [manualGrantWidgetId, setManualGrantWidgetId] = useState(null);
  const [knownServerNames, setKnownServerNames] = useState([]);
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();

  // Build the set of widget identifiers in this workspace. Walk every
  // layout location (main, pages, sidebar). `pickWidgetRef` returns
  // the dotted scoped id string (`scope.package.component`) — exactly
  // what the runtime grant store keys grants under, so we can join
  // directly against `widgetMcp.listAll` without further translation.
  const dashboardWidgetIds = useMemo(() => {
    const ids = new Set();
    if (!workspace) return ids;
    forEachWidget(workspace, (w) => {
      if (!isUserWidget(w)) return;
      const dottedId = pickWidgetRef(w);
      if (typeof dottedId === "string" && dottedId) ids.add(dottedId);
    });
    return ids;
  }, [workspace]);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const api = typeof window !== "undefined" ? window.mainApi : null;
      if (!api?.widgetMcp?.listAll) {
        setRows([]);
        setLoading(false);
        return;
      }
      const all = await api.widgetMcp.listAll();
      setRows(Array.isArray(all) ? all : []);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  // Server names for the Grant manually placeholder (same as
  // Settings → Privacy). An optional hint: failures are ignored.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const api = typeof window !== "undefined" ? window.mainApi : null;
        const result = await api?.mcp?.getCatalog?.();
        const servers = result?.catalog || [];
        if (!cancelled && Array.isArray(servers)) {
          setKnownServerNames(
            servers.map((s) => s?.name).filter((n) => typeof n === "string"),
          );
        }
      } catch {
        // optional hint, ignore failures
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredRows = useMemo(() => {
    if (dashboardWidgetIds.size === 0) return [];
    const filtered = rows.filter((r) => dashboardWidgetIds.has(r.widgetId));
    return normalizeGrantsByProviderType(filtered, providers);
  }, [rows, dashboardWidgetIds, providers]);

  const resolveLabels = (currentGrant, serverName, on) => {
    const labels = [];
    if (providers && typeof providers === "object") {
      for (const label of Object.keys(currentGrant.servers || {})) {
        const t = providers[label]?.type;
        if (t === serverName || label === serverName) labels.push(label);
      }
      if (labels.length === 0 && on) {
        for (const [label, p] of Object.entries(providers)) {
          if (p?.type === serverName) {
            labels.push(label);
            break;
          }
        }
      }
    }
    if (labels.length === 0 && currentGrant.servers?.[serverName]) {
      labels.push(serverName);
    }
    return labels;
  };

  const writeGrantOrRevoke = async (widgetId, next) => {
    if (next === null) {
      await window.mainApi?.widgetMcp?.revoke?.(widgetId);
    } else {
      await window.mainApi?.widgetMcp?.setGrant?.(widgetId, next);
    }
  };

  const toggleTool = async (widgetId, serverName, tool, on) => {
    try {
      const row = rows.find((r) => r.widgetId === widgetId);
      if (!row) return;
      const currentGrant = row.granted || { servers: {} };
      const labels = resolveLabels(currentGrant, serverName, on);
      if (labels.length === 0) return;
      const next = applyToolToggle(currentGrant, labels, tool, on);
      await writeGrantOrRevoke(widgetId, next);
      reload();
    } catch (e) {
      setError(e?.message || String(e));
    }
  };

  const toggleAllForServer = async (widgetId, serverName, on) => {
    try {
      const row = rows.find((r) => r.widgetId === widgetId);
      if (!row) return;
      const declaredTools = row.declared?.servers?.[serverName]?.tools || [];
      if (declaredTools.length === 0) return;
      const currentGrant = row.granted || { servers: {} };
      const labels = resolveLabels(currentGrant, serverName, on);
      if (labels.length === 0) return;
      let next = currentGrant;
      for (const tool of declaredTools) {
        next = applyToolToggle(next || { servers: {} }, labels, tool, on);
      }
      await writeGrantOrRevoke(widgetId, next);
      reload();
    } catch (e) {
      setError(e?.message || String(e));
    }
  };

  const deletePath = async (widgetId, serverName, kind, path) => {
    try {
      const row = rows.find((r) => r.widgetId === widgetId);
      if (!row || !row.granted) return;
      const labels = resolveLabels(row.granted, serverName, false);
      if (labels.length === 0) return;
      const next = applyPathRemoval(row.granted, labels, kind, path);
      await writeGrantOrRevoke(widgetId, next);
      reload();
    } catch (e) {
      setError(e?.message || String(e));
    }
  };

  const deleteDomainItem = async (widgetId, domain, kind, value) => {
    try {
      const row = rows.find((r) => r.widgetId === widgetId);
      if (!row || !row.granted) return;
      const next = applyDomainItemRemoval(row.granted, domain, kind, value);
      await writeGrantOrRevoke(widgetId, next);
      reload();
    } catch (e) {
      setError(e?.message || String(e));
    }
  };

  const revokeWidget = async (widgetId) => {
    try {
      await window.mainApi?.widgetMcp?.revoke?.(widgetId);
      reload();
    } catch (e) {
      setError(e?.message || String(e));
    }
  };

  const revokeServer = async (widgetId, serverName) => {
    try {
      const row = rows.find((r) => r.widgetId === widgetId);
      const labels = [];
      if (row?.granted?.servers && providers) {
        for (const label of Object.keys(row.granted.servers)) {
          const t = providers[label]?.type;
          if (t === serverName || label === serverName) labels.push(label);
        }
      }
      const targets = labels.length > 0 ? labels : [serverName];
      for (const label of targets) {
        await window.mainApi?.widgetMcp?.revokeServer?.(widgetId, label);
      }
      reload();
    } catch (e) {
      setError(e?.message || String(e));
    }
  };

  // Bulk: approve every declared tool on every widget in the dashboard,
  // OR revoke every grant on every widget in the dashboard. Sequential
  // so a mid-loop failure surfaces clearly and the next reload picks up
  // whatever did succeed.
  const approveAllInDashboard = async () => {
    setBusy(true);
    try {
      for (const row of filteredRows) {
        const declared = row.declared?.servers || {};
        for (const serverName of Object.keys(declared)) {
          await toggleAllForServer(row.widgetId, serverName, true);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const revokeAllInDashboard = async () => {
    setBusy(true);
    try {
      for (const row of filteredRows) {
        if (row.granted) {
          await window.mainApi?.widgetMcp?.revoke?.(row.widgetId);
        }
      }
      reload();
    } finally {
      setBusy(false);
    }
  };

  const totalDeclared = filteredRows.reduce(
    (sum, r) => sum + Object.keys(r.declared?.servers || {}).length,
    0,
  );
  const totalGranted = filteredRows.filter((r) => r.granted).length;

  if (loading) {
    return <div className={`text-sm ${muted}`}>Loading permissions…</div>;
  }

  if (filteredRows.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <div className="text-sm">
          No widgets in this dashboard request any MCP permissions.
        </div>
        <div className={`text-sm ${muted}`}>
          Permissions only show up here when a widget's published manifest (or
          local source) declares MCP tool usage.
        </div>
      </div>
    );
  }

  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-hidden"
      testId="permissions-page"
    >
      <PanelHeader
        title={`${filteredRows.length} widget${filteredRows.length === 1 ? "" : "s"} · ${totalGranted} granted · ${totalDeclared} server${totalDeclared === 1 ? "" : "s"} declared`}
        className="py-3"
        actions={
          <span className="flex flex-row gap-2">
            <Button3
              title="Allow all declared"
              onClick={approveAllInDashboard}
              disabled={busy}
              size="sm"
            />
            {/* Destructive — kept last and confirmed first. */}
            <span data-testid="permissions-revoke-all">
              <Button3
                title="Revoke all"
                onClick={() => setConfirmRevokeAll(true)}
                disabled={busy || totalGranted === 0}
                size="sm"
              />
            </span>
          </span>
        }
      />
      {confirmRevokeAll && (
        <AlertBanner
          variant="warning"
          quiet
          showIcon={false}
          animate={false}
          className="mx-3.5 my-2.5"
        >
          <div
            data-testid="permissions-revoke-all-confirm"
            className="flex flex-row items-center justify-between gap-3"
          >
            <span>
              Revoke all permissions for this dashboard? Every widget here asks
              again the next time it uses a tool.
            </span>
            <span className="flex flex-row gap-2 flex-shrink-0">
              <Button3
                title="Cancel"
                size="sm"
                onClick={() => setConfirmRevokeAll(false)}
              />
              <Button
                title="Revoke"
                size="sm"
                onClick={() => {
                  setConfirmRevokeAll(false);
                  revokeAllInDashboard();
                }}
              />
            </span>
          </div>
        </AlertBanner>
      )}
      {error && (
        <div className={`px-3.5 py-2 text-sm ${status.error.text}`}>
          {error}
        </div>
      )}
      {filteredRows.map((row, i) => (
        <div key={row.widgetId} className={i ? `border-t ${hairline}` : ""}>
          <WidgetGrantRow
            variant="page"
            widgetId={row.widgetId}
            declared={row.declared}
            granted={row.granted}
            hasManifest={row.hasManifest}
            grantOrigin={row.grantOrigin}
            onRevokeWidget={() => revokeWidget(row.widgetId)}
            onRevokeServer={(serverName) =>
              revokeServer(row.widgetId, serverName)
            }
            onGrantManually={() => setManualGrantWidgetId(row.widgetId)}
            onToggleTool={toggleTool}
            onToggleAllForServer={toggleAllForServer}
            onDeletePath={deletePath}
            onDeleteDomainItem={deleteDomainItem}
          />
        </div>
      ))}
      <GrantManuallyModal
        isOpen={!!manualGrantWidgetId}
        setIsOpen={(open) => {
          if (!open) setManualGrantWidgetId(null);
        }}
        widgetId={manualGrantWidgetId}
        knownServerNames={knownServerNames}
        onGranted={() => {
          setManualGrantWidgetId(null);
          reload();
        }}
      />
    </Card>
  );
};
