import React, { useEffect, useState, useCallback, useContext } from "react";
import { AlertBanner, ConfirmationModal } from "@trops/dash-react";
import { GrantManuallyModal } from "./GrantManuallyModal";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ManageLayout } from "../../AppPages/ManageLayout";
import { PageDrafts } from "../AppSettingsPage";
import {
  EnforcementSettings,
  HowItWorks,
  useEnforcementDraft,
} from "./PrivacySecurityPanels";
import { groupRowsByPackage } from "./groupRowsByPackage";
import {
  PrivacySecurityList,
  PrivacySecurityToolbar,
} from "./PrivacySecurityList";
import { botKey, splitBotGrants } from "./botGrants";
import { BotGrantDetail } from "./BotGrantDetail";
import { WidgetPackageDetail } from "../details/WidgetPackageDetail";
import { normalizeGrantsByProviderType } from "../../../utils/normalizeGrantsByProviderType";
import { applyToolToggle } from "./applyToolToggle";
import { applyPathRemoval } from "./applyPathRemoval";
import { applyDomainItemRemoval } from "./applyDomainItemRemoval";
import { shownBots } from "../../Bots/teamUtils";

/**
 * Privacy & Security
 *
 * Audit panel for per-widget MCP grants. Lists EVERY installed widget,
 * grouped by state:
 *   - declared + granted    (developer asked, user approved)
 *   - declared + ungranted  (developer asked, user hasn't decided yet)
 *   - undeclared + granted  (manual grant or scanner-discovered grant)
 *   - undeclared + ungranted (no manifest at all — "Grant manually" button)
 *
 * The grantOrigin field on each grant ("declared"/"discovered"/"manual"
 * /null-legacy) is surfaced as a small badge so users can see which
 * grants were approved against the developer's declaration vs against a
 * scanner guess vs typed by hand.
 *
 * Reads `window.mainApi.widgetMcp.{listAll,revoke,revokeServer,setGrant}`
 * exposed by dash-electron's preload.
 *
 * A list page on ManageLayout's columns (DASH-305): Settings, Help, bots
 * and packages in the list; the picked one flat beside it. The security
 * switches wait for the page's one Save; grants and revokes act at once.
 */
// `workspaces`: the user's dashboards, to name the dashboard a placed
// widget's own grant belongs to.
export const PrivacySecuritySection = ({ workspaces = [] } = {}) => (
  <PageDrafts>
    <PrivacySecurityBody workspaces={workspaces} />
  </PageDrafts>
);

const PrivacySecurityBody = ({ workspaces }) => {
  const { providers } = useContext(AppContext) || {};
  const { muted } = useConfigTokens();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [manualGrantWidgetId, setManualGrantWidgetId] = useState(null);
  const [knownServerNames, setKnownServerNames] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("grouped");
  // Default to the Settings sidebar item so first-time visitors land
  // on something useful rather than the empty-detail placeholder.
  // "__settings__"/"__help__" are special selection keys (see
  // PrivacySecurityList); a string starting without "__" is a
  // packageId.
  const [selectedPackageKey, setSelectedPackageKey] = useState("__settings__");
  // The security switches' edits: the page's, so they outlive the view.
  const enforcement = useEnforcementDraft({
    shown: selectedPackageKey === "__settings__",
  });
  // Another item picked over unsaved switches: asked first.
  const [pendingSelect, setPendingSelect] = useState(null);
  const selectItem = (key) => {
    if (key === selectedPackageKey) return;
    if (enforcement.dirty) setPendingSelect(key);
    else setSelectedPackageKey(key);
  };

  // The bots, so their grants show by name and apart (DASH-96).
  const [bots, setBots] = useState([]);
  const reload = useCallback(async () => {
    setError(null);
    try {
      const api = typeof window !== "undefined" ? window.mainApi : null;
      if (api?.bots?.list) {
        const [mine, team] = await Promise.all([
          Promise.resolve(api.bots.list()).catch(() => []),
          Promise.resolve(api.bots.listDashTeam?.()).catch(() => []),
        ]);
        setBots([...shownBots(mine), ...(team || [])]);
      }
      if (!api?.widgetMcp?.listAll) {
        setRows([]);
        setLoading(false);
        return;
      }
      const result = await api.widgetMcp.listAll();
      setRows(Array.isArray(result) ? result : []);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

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
      // The display key may be a normalized provider TYPE (see
      // normalizeGrantsByProviderType), but the IPC handler keys grants
      // by the original instance LABELS. Fan the revoke out across
      // every label whose provider type matches `serverName`. If the
      // display key is itself a label that doesn't match any provider
      // (stale grant case), call directly with that key as a fallback.
      const row = rows.find((r) => r.widgetId === widgetId);
      const labels = [];
      if (row?.granted?.servers && providers) {
        for (const label of Object.keys(row.granted.servers)) {
          const type = providers[label]?.type;
          if (type === serverName || label === serverName) {
            labels.push(label);
          }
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

  // Per-tool toggle: revoke or grant a single tool without going
  // nuclear. `serverName` here is the renderer's display key — a
  // provider TYPE (after normalizeGrantsByProviderType) when the user
  // has a configured provider, or the raw label otherwise. We resolve
  // the underlying instance LABELS via providers config (the runtime
  // grant store keys by label), apply the toggle pure-functionally,
  // then either setGrant the new shape or revoke entirely if the
  // grant became structurally empty.
  // Resolve which provider INSTANCE LABEL(s) a per-tool toggle should
  // write under. Display rows are keyed by provider TYPE post-
  // normalization; the runtime grant store is keyed by label.
  //   - If the row already has grants on labels of matching type,
  //     fan the change out across all of them.
  //   - If the user is toggling ON for a server with no existing
  //     grant, pick the first provider instance of that type.
  //   - Final fallback: serverName itself is a label (system or
  //     stale grant case with no provider entry).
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

  // Remove a single read or write path from a server's grant block.
  // Used by the per-path trash icon in PermsList. Resolves type → labels
  // the same way toggleTool does, applies the removal pure-functionally,
  // then writes back (or full-revokes if the grant became empty).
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

  // Remove a single item from a domain-shaped grant block (fs read
  // filenames, fs write filenames, fs actions, network hosts, network
  // actions). Sister to deletePath, which targets the MCP-server
  // shape. No label resolution needed — domains aren't per-instance.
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

  // Per-server toggle-all: flip every declared tool on this server to
  // the target state in one shot. Reaches into the row's normalized
  // `declared.servers[serverName].tools` for the canonical tool list
  // (the manifest is the source of truth for "what tools could be
  // granted") and chains applyToolToggle calls.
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

  const revokePackage = async (packageGroup) => {
    // Sequential revoke so a mid-loop failure surfaces clearly and
    // doesn't leave the UI in a half-applied state. The reload at the
    // end picks up whatever did succeed.
    try {
      for (const w of packageGroup.widgets) {
        if (w.granted) await window.mainApi?.widgetMcp?.revoke?.(w.widgetId);
        // Placed widgets' own grants (DASH-46).
        for (const inst of w.instances || []) {
          await window.mainApi?.widgetMcp?.revoke?.(inst.key);
        }
      }
      reload();
    } catch (e) {
      setError(e?.message || String(e));
      reload();
    }
  };

  if (loading) {
    return <div className={`flex-1 px-7 pt-5 text-sm ${muted}`}>Loading…</div>;
  }

  // Re-key granted.servers from provider INSTANCE LABELS (e.g.
  // "Gmail New", "Filesystem") to provider TYPES (e.g. "gmail",
  // "filesystem") before grouping. The runtime grant store records
  // labels because authorization is per-instance; the manifest scanner
  // emits types because static analysis can't know about user
  // instances. Without this normalization step the WidgetGrantRow
  // server-name comparison thinks every grant is on a different
  // server than the manifest declares and paints them all stale.
  const { widgetRows, botGrants } = splitBotGrants(rows, bots);
  const normalizedRows = normalizeGrantsByProviderType(widgetRows, providers);
  const packageGroups = groupRowsByPackage(normalizedRows);
  const isSettingsSelected = selectedPackageKey === "__settings__";
  const isHelpSelected = selectedPackageKey === "__help__";
  const selectedBot =
    botGrants.find((b) => botKey(b.botId) === selectedPackageKey) || null;
  const selectedGroup =
    selectedPackageKey == null || isSettingsSelected || isHelpSelected
      ? null
      : packageGroups.find((g) =>
          g.packageId == null
            ? selectedPackageKey === "__ungrouped__"
            : g.packageId === selectedPackageKey,
        ) || null;

  // The picked item's view: the switches, how it works, a bot or a
  // package — flat, in the detail column.
  let detail = null;
  if (isSettingsSelected) {
    detail = (
      <>
        <h1 className="text-xl font-semibold pb-1">Settings</h1>
        <p className={`text-sm pb-4 max-w-prose ${muted}`}>
          A widget&apos;s grant is a trust signal about the widget — not a
          per-dashboard switch. A bot&apos;s is what it may use without asking,
          the same as on its page.
        </p>
        <EnforcementSettings draft={enforcement} />
      </>
    );
  } else if (isHelpSelected) {
    detail = (
      <>
        <h1 className="text-xl font-semibold pb-4">
          How widget MCP permissions work
        </h1>
        <HowItWorks />
      </>
    );
  } else if (selectedBot) {
    detail = <BotGrantDetail grant={selectedBot} onChanged={reload} />;
  } else if (selectedGroup) {
    detail = (
      <WidgetPackageDetail
        packageGroup={selectedGroup}
        onRevokeWidget={revokeWidget}
        onRevokeServer={revokeServer}
        onGrantManually={(widgetId) => setManualGrantWidgetId(widgetId)}
        onRevokePackage={revokePackage}
        onToggleTool={toggleTool}
        onToggleAllForServer={toggleAllForServer}
        onDeletePath={deletePath}
        onDeleteDomainItem={deleteDomainItem}
        workspaces={workspaces}
      />
    );
  } else {
    detail = (
      <span className={`text-sm ${muted}`}>Select an item from the list.</span>
    );
  }

  return (
    <ManageLayout
      layout="columns"
      testId="privacy-security-page"
      heading="Permissions & approvals"
      toolbar={
        <PrivacySecurityToolbar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />
      }
      listLabel="Permissions"
      list={
        <PrivacySecurityList
          packageGroups={packageGroups}
          selectedPackageKey={selectedPackageKey}
          onSelectPackage={selectItem}
          searchQuery={searchQuery}
          viewMode={viewMode}
          botGrants={botGrants}
        />
      }
      detailLabel="Permissions detail"
      detailTestId="privacy-security-detail"
      detail={
        <>
          {error ? (
            <div className="pb-3">
              <AlertBanner variant="error" size="compact" message={error} />
            </div>
          ) : null}
          {detail}
        </>
      }
    >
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
      {pendingSelect ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setPendingSelect(null)}
          title="Discard unsaved changes?"
          message="Your changes to the security switches haven't been saved."
          confirmLabel="Discard"
          variant="danger"
          onConfirm={() => {
            enforcement.reset();
            setSelectedPackageKey(pendingSelect);
            setPendingSelect(null);
          }}
          onCancel={() => setPendingSelect(null)}
        />
      ) : null}
    </ManageLayout>
  );
};
