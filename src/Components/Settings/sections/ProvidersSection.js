import React, { useState, useContext, useRef, useEffect } from "react";
import {
  Button,
  ConfirmationModal,
  EmptyState,
  FontAwesomeIcon,
  ListRow,
  SearchInput,
  SegmentedControl,
  useStatusTokens,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import {
  getWidgetRequirements,
  useMcpCatalog,
  useProviderStatus,
} from "../../AppPages/useProviderStatus";
import {
  groupProviders,
  providerDeleteMessage,
  providerRenameMessage,
  providerShort,
} from "../../AppPages/providerSummary";
import { ManageLayout } from "../../AppPages/ManageLayout";
import {
  applyProviderUse,
  planProviderUse,
  providerUseModel,
} from "../../AppPages/providerUsePlan";
import { ProviderUseDialog } from "../../AppPages/ProviderUseDialog";
import { ProviderDetail, ProviderIcon } from "../details/ProviderDetail";
import { NewApiKeyProvider } from "../details/NewApiKeyProvider";
import { McpCatalogDetail } from "../details/McpCatalogDetail";
import { CustomMcpServerForm } from "../details/CustomMcpServerForm";
import { WebSocketProviderForm } from "../details/WebSocketProviderForm";
import { NewProviderPicker } from "../details/NewProviderPicker";
import {
  ClaudeConnectorDetail,
  ClaudeConnectorPicker,
  connectorLabel,
  connectorProviderName,
} from "../details/ClaudeConnectorDetail";
import { saveMcpProvider } from "../../../utils/saveMcpProvider";
import { useOpenIssues } from "../../../hooks/useIssues";
import { useSettingsDirty } from "../settingsLeaveGuard";
import {
  envMappingToRows,
  headerTemplateToRows,
} from "../../../utils/mcpUtils";

// The list's filter (the mockup): everything, what needs the user, what's
// set up.
const SHOW = [
  { value: "all", label: "All" },
  { value: "needs", label: "Needs setup" },
  { value: "connected", label: "Connected" },
];

/**
 * ProvidersSection — Settings › Providers (DASH-298, the mockup; before it
 * app-navigation NAV-007): a narrow list column — "Providers" and "+ New
 * provider", search, All / Needs setup / Connected, then the providers
 * under their kind (Tools (MCP), Claude connectors, API keys, Live data),
 * each with a short status — beside a flat detail (ProviderDetail) edited
 * in place and saved by one Save / Discard. Leaving unsaved edits asks
 * first, here and when Settings closes.
 *
 * Creating one shows the class chooser (NewProviderPicker), then the MCP
 * catalog, a Claude connector, the WebSocket form, or a new API key in the
 * detail's layout (NewApiKeyProvider). "Edit connection…" opens the MCP /
 * WebSocket form for what a provider runs or reaches.
 */
export const ProvidersSection = ({
  dashApi = null,
  credentials = null,
  createRequested = false,
  onCreateAcknowledged = null,
  // Used by: dashboards (Open) and bots (Open in Bots view). Null = not
  // given (Create's Connect dialog), so Delete / Rename can't say who uses one.
  workspaces: workspacesProp = null,
  onOpenWorkspace = null,
  onOpenBotInBotsView = null,
  // Re-reads dashboards (and open tabs) after Choose where to use… saves.
  onReloadWorkspaces = null,
  // Deep links (Bots view "Open Settings › Providers", provider prompts): a
  // provider to select, or a create flow to start. AppPage remounts this
  // section for each new link, so these are read once.
  initialProviderName = null,
  initialCreateRequested = false,
  // Optional: when createRequested fires, pre-route the create flow
  // by class and pre-select the provider type. Used by the
  // cross-modal "Add new <type>" CTA from the Widget Builder.
  initialProviderType = null,
  initialProviderClass = null,
  // With initialProviderName: a profile's provider that needs its key
  // (dash-profiles). Its detail shows Finish setting it up in place.
  initialEdit = false, // eslint-disable-line no-unused-vars
}) => {
  const appContext = useContext(AppContext);
  const providers = appContext?.providers || {};
  const refreshProviders = appContext?.refreshProviders;

  const { muted } = useConfigTokens();
  const statusTokens = useStatusTokens();
  // MCP catalog: authCommand / credentialSchema lookups and status.
  const catalog = useMcpCatalog(dashApi);
  const workspaces = workspacesProp || [];
  const status = useProviderStatus({ providers, workspaces, dashApi, catalog });
  // The Claude account's connectors (Claude connector providers).
  const claude = status.claudeConnectors;
  // Open issues: a connector a bot's call couldn't sign in to says so.
  const openIssues = useOpenIssues();
  // Who uses a provider, or null while that isn't known.
  const knownUsage = (name) =>
    workspacesProp && status.botsLoaded ? status.usageOf(name) : null;

  const [show, setShow] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedName, setSelectedName] = useState(null);
  // A new API key (the detail's "new" state), and its type from a link.
  const [isCreating, setIsCreating] = useState(false);
  const [createType, setCreateType] = useState("");
  // "+ New provider" with no class: the class chooser first.
  const [isShowingClassChooser, setIsShowingClassChooser] = useState(false);
  // Only a flow reached from the chooser has a Back to it.
  const [cameFromClassChooser, setCameFromClassChooser] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  // A rename of a provider something uses waits here for a confirm:
  // { from, to, message, save, cancel }.
  const [renameConfirm, setRenameConfirm] = useState(null);
  const [isAddingMcp, setIsAddingMcp] = useState(false);
  const [isEditingMcp, setIsEditingMcp] = useState(false);
  const [isAddingWs, setIsAddingWs] = useState(false);
  const [isEditingWs, setIsEditingWs] = useState(false);
  // Providers › New › Claude connector: the Claude account's connectors.
  const [isAddingConnector, setIsAddingConnector] = useState(false);
  const [connectorError, setConnectorError] = useState(null);
  // The connector being added: nothing is saved until Add provider.
  const [connectorDraft, setConnectorDraft] = useState(null);
  // NAV-015 "Choose where to use…": the provider whose dialog is open, and
  // the rows worked out when it opened (kept fixed while the user ticks).
  const [useTarget, setUseTarget] = useState(null);
  const [useModel, setUseModel] = useState(null);

  // Unsaved edits in the detail (DASH-298): leaving them asks first, and
  // so does closing Settings or another section.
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

  const openChooseWhereToUse = (name) => {
    setUseModel(
      providerUseModel({
        providerName: name,
        providers,
        workspaces,
        bots: status.bots,
        getWidgetRequirements,
        statusOf: status.statusOf,
      }),
    );
    setUseTarget(name);
  };
  const closeChooseWhereToUse = () => {
    setUseTarget(null);
    setUseModel(null);
  };
  const saveProviderUse = async (picks) => {
    const plan = planProviderUse(useModel, picks);
    const result = await applyProviderUse({
      plan,
      workspaces,
      bots: status.bots,
      dashApi,
      appId: credentials?.appId,
      botsApi: window.mainApi && window.mainApi.bots,
    });
    // Fresh dashboards for Used by, the status and any open dashboard tabs.
    if (result.dashboards && onReloadWorkspaces) onReloadWorkspaces();
    return result;
  };

  // Row ID counter for env/header rows in MCP edit mode
  const nextRowIdRef = useRef(0);
  const nextRowId = () => `prov_row_${++nextRowIdRef.current}`;

  const appId = credentials?.appId;

  function closeFlows() {
    setIsCreating(false);
    setIsShowingClassChooser(false);
    setCameFromClassChooser(false);
    setIsAddingMcp(false);
    setIsAddingWs(false);
    setIsEditingMcp(false);
    setIsEditingWs(false);
    setIsAddingConnector(false);
    setConnectorDraft(null);
    setConnectorError(null);
  }

  // A new API key: saved, then selected.
  function handleCreate({ name, type, credentials: creds }) {
    if (!name || !dashApi || !appId) return Promise.resolve(false);
    return new Promise((resolve) =>
      dashApi.saveProvider(
        appId,
        name,
        { providerType: type, credentials: creds },
        () => {
          resolve(true);
          setDirty(false);
          closeFlows();
          setSelectedName(name);
          refreshProviders && refreshProviders();
        },
        (e, err) => {
          console.error("Save provider error:", err);
          resolve(false);
        },
      ),
    );
  }

  // Widgets and bots find a provider by name: renaming one that's in use
  // asks first (QA 2026-10-22).
  function confirmRename(from, to, save, cancel = () => {}) {
    const message =
      from && to && from !== to
        ? providerRenameMessage(from, to, knownUsage(from))
        : null;
    if (message) setRenameConfirm({ from, to, message, save, cancel });
    else save();
  }

  function handleConfirmDelete() {
    if (!deleteTarget || !dashApi || !appId) return;

    // If it's an MCP provider, stop the server first
    const targetProvider = providers[deleteTarget];
    if (targetProvider?.providerClass === "mcp") {
      dashApi.mcpStopServer(
        deleteTarget,
        () => {},
        () => {},
      );
    }

    // If it's a WebSocket provider, disconnect first
    if (
      targetProvider?.providerClass === "websocket" &&
      dashApi?.api?.webSocket
    ) {
      dashApi.api.webSocket.disconnect(deleteTarget).catch(() => {});
    }

    dashApi.deleteProvider(
      appId,
      deleteTarget,
      () => {
        if (selectedName === deleteTarget) {
          setSelectedName(null);
          closeFlows();
        }
        setDeleteTarget(null);
        refreshProviders && refreshProviders();
      },
      (e, err) => {
        console.error("Delete provider error:", err);
        setDeleteTarget(null);
      },
    );
  }

  // Handle MCP provider creation from catalog picker
  function handleMcpSave(
    providerName,
    providerType,
    mcpCredentials,
    mcpConfig,
    allowedTools = null,
  ) {
    if (!dashApi || !appId) return;
    // Shared with the draft review's Add/Install dialog: a new custom server
    // gets a unique type (the edit path preserves type, so no existing
    // provider is ever renamed), and the save is announced
    // (dash:provider-installed) so open bot forms can turn it on.
    saveMcpProvider({
      dashApi,
      appId,
      providers,
      name: providerName,
      type: providerType,
      credentials: mcpCredentials,
      mcpConfig,
      allowedTools,
    })
      .then(() => {
        setIsAddingMcp(false);
        refreshProviders && refreshProviders();
        setSelectedName(providerName);
      })
      .catch((err) => console.error("Save MCP provider error:", err));
  }

  // Handle MCP provider editing via CustomMcpServerForm (Edit connection…)
  function handleMcpEditSave(...args) {
    if (!dashApi || !appId) return;
    confirmRename(selectedName, args[0], () =>
      saveMcpEdit(selectedName, ...args),
    );
  }

  /**
   * Save an MCP provider: under its new name first when it's renamed
   * (taking its sign-in with it, renamedFrom), then the old name goes. Its
   * server stops so the change takes effect, and starts again only if it
   * was running: a stopped one picks the change up on its next use, and
   * starting a sign-in provider with no sign-in yet would open one (QA
   * 2026-10-24). `done(ok)` reports the save.
   */
  function saveMcpEdit(
    originalName,
    providerName,
    providerType,
    mcpCredentials,
    mcpConfig,
    allowedTools = null,
    done = () => {},
  ) {
    const renamed = !!originalName && originalName !== providerName;
    dashApi.saveProvider(
      appId,
      providerName,
      {
        providerType,
        credentials: mcpCredentials,
        providerClass: "mcp",
        mcpConfig,
        allowedTools,
        renamedFrom: renamed ? originalName : null,
      },
      (event, result) => {
        // The save reports its own failure as a result, not an error: keep
        // the old name (and its sign-in) if nothing was written.
        if (result?.error) {
          console.error("Save MCP provider error:", result.message);
          done(false);
          return;
        }
        if (renamed) {
          dashApi.deleteProvider(
            appId,
            originalName,
            () => {},
            () => {},
          );
        }
        setSelectedName(providerName);
        setIsEditingMcp(false);
        refreshProviders && refreshProviders();
        done(true);
        const bounceName = originalName || providerName;
        const restart = () =>
          dashApi.mcpStartServer(
            providerName,
            mcpConfig,
            mcpCredentials,
            (e, r) => {
              if (r?.error) {
                console.warn(
                  `[ProvidersSection] mcpStartServer after save failed for ${providerName}:`,
                  r.message,
                );
              }
            },
            (e, err) =>
              console.warn(
                `[ProvidersSection] mcpStartServer after save errored for ${providerName}:`,
                err?.message,
              ),
          );
        const stop = (wasRunning) =>
          dashApi.mcpStopServer(
            bounceName,
            () => wasRunning && restart(),
            (e, err) =>
              console.warn(
                `[ProvidersSection] mcpStopServer after save failed for ${bounceName}:`,
                err?.message,
              ),
          );
        dashApi.mcpGetServerStatus(
          bounceName,
          (e, st) => stop(st?.status === "connected"),
          () => stop(false),
        );
      },
      (e, err) => {
        console.error("Save MCP provider error:", err);
        done(false);
      },
    );
  }

  /**
   * A WebSocket or API-key provider: saved under its new name first when
   * renamed (renamedFrom), then the old name is deleted.
   */
  function saveOther(originalName, providerName, data, done = () => {}) {
    const renamed = !!originalName && originalName !== providerName;
    dashApi.saveProvider(
      appId,
      providerName,
      { ...data, renamedFrom: renamed ? originalName : null },
      (event, result) => {
        if (result?.error) {
          console.error("Save provider error:", result.message);
          done(false);
          return;
        }
        if (renamed) {
          dashApi.deleteProvider(
            appId,
            originalName,
            () => {},
            () => {},
          );
        }
        setSelectedName(providerName);
        setIsEditingWs(false);
        refreshProviders && refreshProviders();
        done(true);
      },
      (e, err) => {
        console.error("Save provider error:", err);
        done(false);
      },
    );
  }

  /**
   * The detail's Save (DASH-298): its draft — name, type, credentials and
   * tool limit — saved the way its kind saves. → Promise<boolean>.
   */
  function saveDraft(from, draft) {
    const prov = providers[from];
    if (!prov || !dashApi || !appId) return Promise.resolve(false);
    const to = draft.name.trim() || from;
    const cls = prov.providerClass || "credential";
    return new Promise((resolve) => {
      if (cls === "connector") {
        handleSaveConnectorTools(from, draft.allowedTools).then(resolve);
        return;
      }
      const save = () => {
        if (cls === "mcp") {
          saveMcpEdit(
            from,
            to,
            prov.type,
            draft.credentials,
            prov.mcpConfig,
            draft.allowedTools,
            resolve,
          );
        } else if (cls === "websocket") {
          saveOther(
            from,
            to,
            {
              providerType: prov.type || "websocket",
              credentials: draft.credentials,
              providerClass: "websocket",
              wsConfig: prov.wsConfig,
            },
            resolve,
          );
        } else {
          saveOther(
            from,
            to,
            {
              providerType: draft.type.trim(),
              credentials: draft.credentials,
              providerClass: "credential",
              mcpConfig: null,
            },
            resolve,
          );
        }
      };
      confirmRename(from, to, save, () => resolve(false));
    });
  }

  // Flip the app-wide "default for this type" flag on a provider.
  // Single-winner invariant is enforced in providerController.saveProvider
  // itself (siblings of the same type get their flag cleared in the same
  // save), so this handler just passes the new value through. We forward
  // the provider's full existing config so saveProvider doesn't lose any
  // other field (mcpConfig, wsConfig, allowedTools, etc.).
  function handleToggleDefaultForType(providerName, prov, newDefault) {
    if (!dashApi || !appId || !prov) return;
    dashApi.saveProvider(
      appId,
      providerName,
      {
        providerType: prov.type,
        credentials: prov.credentials,
        providerClass: prov.providerClass || "credential",
        mcpConfig: prov.mcpConfig || null,
        allowedTools: prov.allowedTools || null,
        wsConfig: prov.wsConfig || null,
        isDefaultForType: !!newDefault,
      },
      () => {
        refreshProviders && refreshProviders();
      },
      (e, err) =>
        console.error("Toggle default-for-type failed:", err?.message || err),
    );
  }

  // Handle WebSocket provider creation
  function handleWsSave(providerName, wsConfig, wsCredentials) {
    if (!dashApi || !appId) return;
    dashApi.saveProvider(
      appId,
      providerName,
      {
        providerType: "websocket",
        credentials: wsCredentials,
        providerClass: "websocket",
        wsConfig,
      },
      () => {
        setIsAddingWs(false);
        refreshProviders && refreshProviders();
        setSelectedName(providerName);
      },
      (e, err) => console.error("Save WebSocket provider error:", err),
    );
  }

  // Handle WebSocket provider editing (Edit connection…)
  function handleWsEditSave(providerName, wsConfig, wsCredentials) {
    if (!dashApi || !appId) return;
    const from = selectedName;
    confirmRename(from, providerName, () =>
      saveOther(from, providerName, {
        providerType: "websocket",
        credentials: wsCredentials,
        providerClass: "websocket",
        wsConfig,
      }),
    );
  }

  // A connector from the user's Claude account becomes a provider, named
  // and with its tools picked on the add page: no credentials, just which
  // connector it is.
  function handleConnectorAdd(connector, allowedTools, name) {
    if (!dashApi || !appId || !connector || !name) return Promise.resolve();
    setConnectorError(null);
    const failed = (message) =>
      setConnectorError(
        `Couldn't add ${connector.name}${message ? `: ${message}` : "."}`,
      );
    return new Promise((resolve) =>
      dashApi.saveProvider(
        appId,
        name,
        {
          providerType: "claude-connector",
          credentials: {},
          providerClass: "connector",
          mcpConfig: {
            transport: "claude-connector",
            server: connector.server,
          },
          allowedTools,
        },
        (event, result) => {
          resolve();
          if (result && result.error) {
            failed(result.message);
            return;
          }
          setIsAddingConnector(false);
          setConnectorDraft(null);
          setCameFromClassChooser(false);
          refreshProviders && refreshProviders();
          setSelectedName(name);
        },
        (e, err) => {
          resolve();
          failed(err && err.message);
        },
      ),
    );
  }

  // Which of a Claude connector's tools bots may use.
  /**
   * Use another of the account's connectors for this provider ("This is my
   * Gmail"): its server, keeping the tools both have (else its read-only
   * ones) — the provider's name, and the bots that use it, stay.
   */
  function handleRebindConnector(providerName, server) {
    const prov = providers[providerName];
    if (!dashApi || !appId || !prov) return Promise.resolve();
    const next =
      ((claude.result && claude.result.connectors) || []).find(
        (c) => c.server === server,
      ) || null;
    // Its tools as they were, unless the new one says which it has: then
    // the ones both have — else (none carried over) its read-only ones.
    // "All tools" (no list) stays all tools.
    const nextTools = next ? next.tools : [];
    const was = prov.allowedTools;
    let allowed = was;
    if (Array.isArray(was) && was.length && nextTools.length) {
      const names = nextTools.map((t) => t.name);
      const kept = was.filter((n) => names.includes(n));
      allowed = kept.length
        ? kept
        : nextTools.filter((t) => t.readOnly).map((t) => t.name);
    }
    setConnectorError(null);
    return new Promise((resolve) =>
      dashApi.saveProvider(
        appId,
        providerName,
        {
          providerType: prov.type || "claude-connector",
          credentials: prov.credentials || {},
          providerClass: "connector",
          mcpConfig: { ...(prov.mcpConfig || {}), server },
          ...(allowed !== undefined ? { allowedTools: allowed } : {}),
        },
        (event, result) => {
          resolve();
          if (result && result.error) {
            setConnectorError(
              `Couldn't switch it${result.message ? `: ${result.message}` : "."}`,
            );
            return;
          }
          refreshProviders && refreshProviders();
        },
        (e, err) => {
          resolve();
          setConnectorError(
            `Couldn't switch it${err && err.message ? `: ${err.message}` : "."}`,
          );
        },
      ),
    );
  }

  function handleSaveConnectorTools(providerName, allowedTools) {
    const prov = providers[providerName];
    if (!dashApi || !appId || !prov) return Promise.resolve(false);
    setConnectorError(null);
    const failed = (message) =>
      setConnectorError(
        `Couldn't save its tools${message ? `: ${message}` : "."}`,
      );
    return new Promise((resolve) =>
      dashApi.saveProvider(
        appId,
        providerName,
        {
          providerType: prov.type || "claude-connector",
          credentials: prov.credentials || {},
          providerClass: "connector",
          mcpConfig: prov.mcpConfig,
          allowedTools,
        },
        (event, result) => {
          if (result && result.error) {
            failed(result.message);
            resolve(false);
            return;
          }
          resolve(true);
          refreshProviders && refreshProviders();
        },
        (e, err) => {
          failed(err && err.message);
          resolve(false);
        },
      ),
    );
  }
  // "+ New provider" (no class: the chooser), or a deep link's class and
  // type (the Widget Builder's "Add new <type>", a plan's Connect).
  function startCreate(providerClass, providerType) {
    closeFlows();
    setSelectedName(null);
    if (providerClass === "mcp") {
      // Pre-select happens in McpCatalogDetail (initialSelectedId).
      setIsAddingMcp(true);
    } else if (providerClass === "websocket") {
      setIsAddingWs(true);
    } else if (providerClass === "credential") {
      setCreateType(providerType || "");
      setIsCreating(true);
    } else {
      // A link that named a type but not its kind fills the new API key's
      // type if that's what's chosen.
      chooserType.current = providerType || null;
      setIsShowingClassChooser(true);
    }
  }
  const chooserType = useRef(null);

  const prevCreateRequested = useRef(false);
  useEffect(() => {
    // The header's New Provider always starts at the class chooser — the
    // class / type props belong to a deep link (applied below), not to it.
    if (createRequested && !prevCreateRequested.current) {
      guard(() => startCreate(null, null));
    }
    prevCreateRequested.current = createRequested;
    if (createRequested && onCreateAcknowledged) {
      onCreateAcknowledged();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRequested]);

  // Deep links, once: a provider to select, or a create flow to start.
  // Providers can arrive after mount, so wait until the named one exists.
  const linkApplied = useRef(false);
  useEffect(() => {
    if (linkApplied.current) return;
    if (initialCreateRequested) {
      linkApplied.current = true;
      startCreate(initialProviderClass, initialProviderType);
    } else if (initialProviderName && providers[initialProviderName]) {
      linkApplied.current = true;
      setSelectedName(initialProviderName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCreateRequested, initialProviderName, providers]);

  const groups = groupProviders(providers, {
    query: searchQuery,
    show,
    statusOf: (name) => status.statusOf(name).key,
  });
  const visibleNames = groups.flatMap((g) => g.items.map((i) => i.name));
  const isFlowOpen =
    // A create link not applied yet: don't flash a provider first.
    (initialCreateRequested && !linkApplied.current) ||
    isCreating ||
    isShowingClassChooser ||
    isAddingMcp ||
    isAddingWs ||
    isEditingMcp ||
    isEditingWs ||
    isAddingConnector;
  // The selected provider, else the first one shown (like the other pages).
  const shownName =
    selectedName && providers[selectedName]
      ? selectedName
      : !isFlowOpen
        ? visibleNames[0] || null
        : null;
  const shownProvider = shownName ? providers[shownName] : null;

  // A program that came with a loaded profile: the user's OK lets it run.
  // → an error to show, or null.
  const approveRun = async (name) => {
    const api = window.mainApi && window.mainApi.providers;
    if (!api || !api.approveRun || !appId) return "Couldn't allow it here.";
    const res = await api.approveRun(appId, name).catch((e) => ({
      error: true,
      message: e && e.message,
    }));
    if (res && res.error) return res.message || "Couldn't allow it. Try again.";
    if (refreshProviders) refreshProviders();
    return null;
  };

  // Another provider, or a flow: unsaved edits ask first.
  const selectProvider = (name) =>
    guard(() => {
      closeFlows();
      setSelectedName(name);
    });
  // "Edit connection…": the MCP / WebSocket form for what it runs or reaches.
  const editConnection = (name) =>
    guard(() => {
      const p = providers[name];
      closeFlows();
      setSelectedName(name);
      if (p && p.providerClass === "websocket") setIsEditingWs(true);
      else setIsEditingMcp(true);
    });

  const toneClass = (tone) =>
    tone === "warning"
      ? `${statusTokens.warning.text} font-semibold`
      : tone === "error"
        ? statusTokens.error.text
        : tone === "success"
          ? statusTokens.success.text
          : muted;

  const listContent = (
    <>
      {groups.map((g) => (
        <div
          key={g.cls}
          className="flex flex-col gap-px mb-2"
          data-testid="provider-group-items"
        >
          <div
            className={`flex flex-row items-center gap-2 px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
          >
            <span data-testid="provider-group" className="flex-1 truncate">
              {g.label}
            </span>
            <span className="font-medium tracking-normal">
              {g.items.length}
            </span>
          </div>
          {g.items.map(({ name, provider, cls }) => {
            const st = status.statusOf(name);
            const short = providerShort(st);
            const label =
              cls === "connector" ? connectorLabel(name, provider) : name;
            return (
              <ListRow
                key={name}
                size="sm"
                icon={<ProviderIcon name={label} />}
                title={<span data-name>{label}</span>}
                ariaLabel={`${label}: ${st.label}`}
                selected={!isFlowOpen && name === shownName}
                onClick={() => selectProvider(name)}
                control={
                  <span
                    className={`text-xs whitespace-nowrap pr-2 ${toneClass(short.tone)}`}
                    title={st.detail || st.label}
                    data-testid="provider-row-status"
                  >
                    {short.text}
                  </span>
                }
              />
            );
          })}
        </div>
      ))}
      {!visibleNames.length ? (
        <span className={`text-sm px-2 ${muted}`}>
          No providers match these filters.
        </span>
      ) : null}
    </>
  );

  // Closes whichever create-flow detail is open and re-opens the
  // class chooser. Only attached to the detail's onBack prop when
  // the user reached it via the chooser (cameFromClassChooser).
  const goBackToClassChooser = () => {
    closeFlows();
    setIsShowingClassChooser(true);
  };

  // A Claude connector is removed from Dash (it stays in the Claude
  // account), and goes by its connector's name.
  const deleteIsConnector =
    !!deleteTarget && providers[deleteTarget]?.providerClass === "connector";
  const deleteLabel = deleteIsConnector
    ? connectorLabel(deleteTarget, providers[deleteTarget])
    : deleteTarget;

  let detailContent = null;
  if (isAddingWs) {
    detailContent = (
      <WebSocketProviderForm
        onSave={handleWsSave}
        onCancel={() => setIsAddingWs(false)}
        onBack={cameFromClassChooser ? goBackToClassChooser : null}
      />
    );
  } else if (isEditingWs && selectedName && providers[selectedName]) {
    const p = providers[selectedName];
    const wc = p.wsConfig || {};
    const editHeaderRows = wc.headers
      ? Object.entries(wc.headers).map(([key, value], i) => ({
          id: `ws_edit_${i}`,
          key,
          value,
        }))
      : [];
    detailContent = (
      <WebSocketProviderForm
        key={selectedName}
        isEditMode={true}
        initialName={selectedName}
        initialUrl={wc.url || ""}
        initialHeaderRows={editHeaderRows}
        initialSubprotocols={wc.subprotocols || []}
        initialCredentials={p.credentials || {}}
        onSave={handleWsEditSave}
        onCancel={() => setIsEditingWs(false)}
      />
    );
  } else if (isShowingClassChooser) {
    detailContent = (
      <NewProviderPicker
        onSelect={(cls) => {
          setIsShowingClassChooser(false);
          setCameFromClassChooser(true);
          if (cls === "mcp") {
            setIsAddingMcp(true);
          } else if (cls === "connector") {
            setConnectorDraft(null);
            setConnectorError(null);
            setIsAddingConnector(true);
            claude.refresh();
          } else if (cls === "websocket") {
            setIsAddingWs(true);
          } else {
            setCreateType(chooserType.current || "");
            setIsCreating(true);
          }
        }}
      />
    );
  } else if (isAddingConnector && connectorDraft) {
    detailContent = (
      <ClaudeConnectorDetail
        key={connectorDraft.server}
        adding
        providerName={connectorDraft.name}
        connector={connectorDraft}
        status={connectorDraft.status}
        error={connectorError}
        onBack={() => {
          setConnectorError(null);
          setConnectorDraft(null);
        }}
        onSave={(allowed) =>
          handleConnectorAdd(
            connectorDraft,
            allowed,
            connectorProviderName(connectorDraft, providers),
          )
        }
      />
    );
  } else if (isAddingConnector) {
    detailContent = (
      <ClaudeConnectorPicker
        connectors={claude}
        providers={providers}
        onAdd={(c) => {
          setConnectorError(null);
          setConnectorDraft(c);
        }}
        error={connectorError}
        onOpen={selectProvider}
        onBack={cameFromClassChooser ? goBackToClassChooser : null}
      />
    );
  } else if (isAddingMcp) {
    detailContent = (
      <McpCatalogDetail
        onSave={handleMcpSave}
        onCancel={() => setIsAddingMcp(false)}
        initialSelectedId={initialProviderType}
        onBack={cameFromClassChooser ? goBackToClassChooser : null}
      />
    );
  } else if (isCreating) {
    detailContent = (
      <NewApiKeyProvider
        initialType={createType}
        onCreate={handleCreate}
        onCancel={() => {
          setDirty(false);
          closeFlows();
        }}
        onBack={cameFromClassChooser ? goBackToClassChooser : null}
        onDirtyChange={setDirty}
      />
    );
  } else if (isEditingMcp && selectedName && providers[selectedName]) {
    const p = providers[selectedName];
    const mc = p.mcpConfig || {};
    const editCatalogEntry = catalog.find((entry) => entry.id === p.type);
    detailContent = (
      <CustomMcpServerForm
        key={selectedName}
        isEditMode={true}
        initialName={selectedName}
        initialProviderType={p.type || "custom"}
        initialCredentialSchema={editCatalogEntry?.credentialSchema || {}}
        initialTransport={mc.transport || "stdio"}
        initialCommand={mc.command || ""}
        initialArgs={(mc.args || []).join(" ")}
        initialEnvMappingRows={envMappingToRows(mc.envMapping, nextRowId)}
        initialUrl={mc.url || ""}
        initialHeaderRows={headerTemplateToRows(mc.headerTemplate, nextRowId)}
        initialCredentials={p.credentials || {}}
        initialAllowedTools={p.allowedTools || null}
        initialAuthCommand={editCatalogEntry?.authCommand || null}
        initialMcpConfig={mc}
        initialSignedIn={!!p.signedIn}
        onSave={handleMcpEditSave}
        onBack={() => setIsEditingMcp(false)}
      />
    );
  } else if (shownName && shownProvider) {
    const catalogEntry = catalog.find(
      (entry) => entry.id === shownProvider.type,
    );
    const isConnector = shownProvider.providerClass === "connector";
    const server = isConnector
      ? shownProvider.mcpConfig && shownProvider.mcpConfig.server
      : null;
    const listed = isConnector
      ? (claude.result &&
          (claude.result.connectors || []).find((c) => c.server === server)) ||
        null
      : null;
    detailContent = (
      <ProviderDetail
        key={shownName}
        providerName={shownName}
        provider={shownProvider}
        status={status.statusOf(shownName)}
        usage={status.usageOf(shownName)}
        workspaces={workspaces}
        catalogAuthCommand={catalogEntry?.authCommand || null}
        catalogCredentialSchema={catalogEntry?.credentialSchema || {}}
        onSave={(draft) => saveDraft(shownName, draft)}
        onDelete={(name) => setDeleteTarget(name)}
        onEditConnection={editConnection}
        onToggleDefaultForType={handleToggleDefaultForType}
        onApproveRun={approveRun}
        onChooseWhereToUse={openChooseWhereToUse}
        onOpenWorkspace={onOpenWorkspace}
        onOpenBotInBotsView={onOpenBotInBotsView}
        onDirtyChange={(d) => {
          setDirty(d);
          // Edits pin it (DASH-298 review): search or the filter then
          // can't swap it for another provider and drop them.
          if (d && selectedName !== shownName) setSelectedName(shownName);
        }}
        controlRef={detailControl}
        connector={listed}
        claude={isConnector ? claude : null}
        signInIssue={
          isConnector
            ? (openIssues || []).find(
                (i) =>
                  i &&
                  i.cause === "sign-in" &&
                  ((i.related && i.related.provider === shownName) ||
                    (i.call && i.call.provider === shownName)),
              ) || null
            : null
        }
        onRebind={
          isConnector ? (next) => handleRebindConnector(shownName, next) : null
        }
        error={isConnector ? connectorError : null}
      />
    );
  } else if (!isFlowOpen) {
    detailContent = (
      <span className={`p-7 text-sm ${muted}`}>
        No providers match these filters.
      </span>
    );
  }

  // No providers at all (and no create flow open): one empty state instead
  // of search, filters and two "nothing here" lines.
  const isEmpty = !Object.keys(providers).length && !isFlowOpen;

  return (
    <ManageLayout
      layout="columns"
      testId="providers-page"
      heading="Providers"
      headingAction={
        <Button
          title="+ New provider"
          size="sm"
          onClick={() => guard(() => startCreate(null, null))}
        />
      }
      listLabel="Providers"
      detailLabel="Provider"
      detailTestId="provider-detail"
      // The detail and the create / edit forms scroll inside themselves
      // (with their own footers), so this pane only clips.
      detailFlush
      empty={
        isEmpty ? (
          <EmptyState
            testId="providers-empty"
            icon={<FontAwesomeIcon icon="plug" className="h-6 w-6" />}
            title="No providers yet"
            description="Providers connect your widgets and bots to services like Slack or GitHub — add your first one to get started."
          >
            <Button
              title="New provider"
              size="sm"
              onClick={() => startCreate(null, null)}
            />
          </EmptyState>
        ) : null
      }
      toolbar={
        <>
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search providers"
          />
          <SegmentedControl
            ariaLabel="Show"
            options={SHOW}
            value={show}
            onChange={setShow}
            size="compact"
            block
          />
        </>
      }
      list={listContent}
      detail={detailContent}
    >
      {/* Mounted only while open: inside Create's Connect Modal, a confirm
          mounted closed opens beneath it. */}
      {deleteTarget ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setDeleteTarget(null)}
          title={
            deleteIsConnector
              ? `Remove ${deleteLabel} from Dash?`
              : `Delete ${deleteTarget}?`
          }
          message={providerDeleteMessage(deleteLabel, knownUsage(deleteTarget))}
          confirmLabel={deleteIsConnector ? "Remove" : "Delete"}
          variant="danger"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
      {renameConfirm ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => {
            renameConfirm.cancel();
            setRenameConfirm(null);
          }}
          title={`Rename ${renameConfirm.from}?`}
          message={renameConfirm.message}
          confirmLabel="Rename"
          variant="danger"
          onConfirm={() => {
            const { save } = renameConfirm;
            setRenameConfirm(null);
            save();
          }}
          onCancel={() => {
            renameConfirm.cancel();
            setRenameConfirm(null);
          }}
        />
      ) : null}
      {pendingLeave ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setPendingLeave(null)}
          title="Discard unsaved changes?"
          message="Your changes to this provider haven't been saved."
          confirmLabel="Discard"
          variant="danger"
          onConfirm={discardAndLeave}
          onCancel={() => setPendingLeave(null)}
        />
      ) : null}
      <ProviderUseDialog
        isOpen={!!useTarget}
        model={useModel}
        onSave={saveProviderUse}
        onClose={closeChooseWhereToUse}
      />
    </ManageLayout>
  );
};
