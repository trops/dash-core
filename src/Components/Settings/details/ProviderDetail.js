import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertBanner,
  Button2,
  ButtonIcon3,
  ChatAvatar,
  InputText,
  SectionLabel,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { avatarFamily } from "../../AppPages/botSummary";
import { signsInWithCommand } from "../../Issues/issueActions";
import { openBotSettings } from "../../Jobs/NeedsYouCards";
import {
  defaultAccountLabel,
  defaultAccountNote,
  providerUsedByRows,
} from "../../AppPages/providerSummary";
import { WhereFromSection } from "./WhereFromSection";
import { SettingsSaveBar } from "../SettingsSaveBar";
import { ToolSelector } from "./ToolSelector";
import {
  ConnectorToolList,
  ConnectorWhy,
  connectorLabel,
} from "./ClaudeConnectorDetail";
import {
  FinishSetupSection,
  HowItConnectsSection,
  SignInSection,
  ToolsSection,
  UsedBySection,
} from "./ProviderSections";
import {
  apiAppHasKey,
  isApiApp,
  kindLabelOf,
  applyConnection,
  badgeState,
  classOfProvider,
  connectionRows,
  draftChanges,
  draftOf,
  isDirty,
  signInFields,
  toolsText,
  waitingText,
} from "./providerDraft";
import { useProviderActions } from "./useProviderActions";

const SAVE_NOTE =
  "Edit any field in place. Save applies it: a running connection restarts with it.";

/**
 * A provider's initials as the board draws them (DASH-342): its words'
 * first letters, two at most, without "(Claude)" — "trops" → "T",
 * "trops-reviewer" → "TR", "Gmail (Claude)" → "G".
 */
export const providerInitials = (name) =>
  String(name || "")
    .replace(/\(.*\)/, "")
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

/** A provider's mark: its initials on a filled circle (the mockup's). */
export const ProviderIcon = ({ name, large = false }) => (
  <ChatAvatar
    color={avatarFamily({ name })}
    className={
      large ? "h-10 w-10 rounded-full text-sm" : "h-6 w-6 rounded-full text-xs"
    }
  >
    {providerInitials(name)}
  </ChatAvatar>
);

/**
 * ProviderDetail — one provider on Settings › Providers (DASH-298, the
 * mockup): a header (its icon, kind, name, status, Test connection and its
 * icon buttons)
 * over flat sections, every field edited in place and saved by the page's
 * one Save / Discard:
 *
 *   Finish setting it up  only while something's missing or it couldn't
 *                         start: what waits on it, the missing fields,
 *                         Allow, Sign in / Reconnect
 *   Sign-in               its credentials, secrets masked (Show / Hide);
 *                         Authorize when it has a sign-in command
 *   Tools it may use      the limit in words; Change… picks them
 *   Used by               each dashboard it's the account of and each bot
 *                         that picked it, with Open (screen map 39); the
 *                         switch that makes it its service's default (40)
 *   How it connects       command, transport, env vars, endpoint, headers,
 *                         subprotocols; Edit… edits them in place (41)
 *
 * The name is renamed in place (click it). Beside Test connection, its icon
 * buttons: Reconnect on claude.ai (an LLM connector) and Delete provider
 * (its confirm). How it connects' Edit… edits every connection field in
 * place (screen map 41, John 2026-12-16); the header's plug (Edit
 * connection) went with it (DASH-342).
 *
 * @param {(draft) => Promise<boolean>} onSave  saves { name, type,
 *   credentials, allowedTools }; true when it's saved
 * @param {(dirty: boolean) => void} onDirtyChange
 * @param {{ current }} controlRef  gets { save(), discard() } for the page
 */
export const ProviderDetail = ({
  providerName,
  provider,
  status = null,
  usage = null,
  workspaces = [],
  catalogAuthCommand = null,
  catalogCredentialSchema = {},
  onSave,
  onDelete,
  onEditConnection = null,
  onApproveRun = null,
  // Used by's Open on a dashboard: its settings at this service
  // (workspace, providerType). A bot's Open opens its window.
  onOpenDashboard = null,
  // The service's name ("GitHub"), for Used by and the default switch.
  service = "",
  onDirtyChange = null,
  controlRef = null,
  // A Claude connector: its tools in the account, and why it can't be used.
  connector = null,
  claude = null,
  signInIssue = null,
  onRebind = null,
  error = null,
}) => {
  const { muted } = useConfigTokens();
  const cls = classOfProvider(provider);
  const isMcp = cls === "mcp";
  const isApi = isApiApp(provider);
  const isWs = cls === "websocket";
  const isConnector = cls === "connector";
  const authCommand =
    (provider && provider.mcpConfig && provider.mcpConfig.authCommand) ||
    catalogAuthCommand ||
    null;
  const actions = useProviderActions({ providerName, provider, authCommand });

  // What's saved, and the draft edited in place until Save (or Discard).
  const saved = useMemo(
    () => draftOf(providerName, provider),
    [providerName, provider],
  );
  const savedKey = JSON.stringify(saved);
  const [baseline, setBaseline] = useState(saved);
  const [draft, setDraft] = useState(saved);
  // Secrets the user typed into or asked to see. A saved secret is never put
  // in a field (the DOM) until then: its field is empty, "Saved · type to
  // replace", and the draft keeps the saved value (DASH-298 review).
  const [touched, setTouched] = useState(() => new Set());
  useEffect(() => {
    setBaseline(saved);
    setDraft(saved);
    setTouched(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const schema = catalogCredentialSchema || {};
  const fields = signInFields(provider, schema);
  const secretKeys = new Set(fields.filter((f) => f.secret).map((f) => f.key));
  const [renaming, setRenaming] = useState(false);
  const [choosingTools, setChoosingTools] = useState(false);
  // Everything an API app can do, read once Change… or a test asks for it.
  const [apiTools, setApiTools] = useState(null);
  const [apiToolsError, setApiToolsError] = useState(null);
  const apiService = isApi ? provider.mcpConfig.service : null;
  const wantsApiTools = isApi && (choosingTools || !!actions.tools);
  useEffect(() => {
    if (!wantsApiTools || apiTools) return undefined;
    let off = false;
    const failed = (why) =>
      !off && setApiToolsError(`Couldn't read its tools: ${why}`);
    setApiToolsError(null);
    Promise.resolve()
      .then(() => window.mainApi.connectors.actions(apiService))
      .then((res) => {
        if (!res || !res.ok) return failed((res && res.error) || "no answer");
        return off ? undefined : setApiTools(res.tools || []);
      })
      .catch((err) => failed(err.message));
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsApiTools, apiService]);
  // How it connects' Edit… (41): its rows are fields until Done.
  const [editingConnection, setEditingConnection] = useState(false);
  const [saving, setSaving] = useState(false);
  const [approveError, setApproveError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const dirty = isDirty(draft, baseline);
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

  const savedCreds = baseline.credentials || {};
  const hasSaved = (key) =>
    savedCreds[key] !== undefined &&
    savedCreds[key] !== null &&
    String(savedCreds[key]) !== "";
  const setCredential = (key, value) => {
    // A saved secret emptied again keeps what's saved ("type to replace").
    const keep = value === "" && hasSaved(key) && secretKeys.has(key);
    setTouched((t) => {
      const next = new Set(t);
      if (keep) next.delete(key);
      else next.add(key);
      return next;
    });
    setDraft((d) => ({
      ...d,
      credentials: { ...d.credentials, [key]: keep ? savedCreds[key] : value },
    }));
  };
  // An API app's key is with OpenConnector, which never gives it back: what
  // it asked for shows as saved, and a new key needs all of it again.
  const apiFields = isApi ? fields : [];
  const apiTyped = apiFields.some((f) => draft.credentials[f.key]);
  const apiIncomplete =
    apiTyped && apiFields.some((f) => f.required && !draft.credentials[f.key]);
  const reveal = (key) => setTouched((t) => new Set(t).add(key));
  const save = async () => {
    if (!onSave) return false;
    setSaving(true);
    try {
      setSaveError(null);
      const res = await onSave(draft);
      const ok = !!res && !res.error;
      if (res && res.error) setSaveError(res.error);
      if (ok) {
        const kept = isApi ? { ...draft, credentials: {} } : draft;
        setDraft(kept);
        setBaseline(kept);
        setTouched(new Set());
        setRenaming(false);
        setChoosingTools(false);
        setEditingConnection(false);
      }
      return ok;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setSaveError(null);
    setDraft(baseline);
    setTouched(new Set());
    setRenaming(false);
    setChoosingTools(false);
    setEditingConnection(false);
  };
  if (controlRef) controlRef.current = { save, discard };

  if (!providerName || !provider) return null;

  // A saved secret not typed into or shown yet: an empty field.
  const masked = new Set(
    fields
      .filter((f) =>
        // Its key is OpenConnector's; one from a profile has none yet.
        isApi
          ? !draft.credentials[f.key] && !provider.needsSetup
          : f.secret && hasSaved(f.key) && !touched.has(f.key),
      )
      .map((f) => f.key),
  );
  const needsSetup = !!status && status.key === "needsSetup";
  const problem = !!status && status.key === "problem";
  // The fields its status says are missing go in Finish setting it up.
  const missingNames = new Set((status && status.missing) || []);
  const named = needsSetup
    ? fields.filter((f) => missingNames.has(f.displayName))
    : [];
  // "Needs your key" with nothing named missing (a profile's provider whose
  // key is optional in the catalog): its empty secrets are what it waits
  // on, so they go in Finish setting it up (the board's
  // Algolia, DASH-342).
  const missingFields =
    named.length || !needsSetup || status.label !== "Needs your key"
      ? named
      : fields.filter(
          (f) =>
            f.secret &&
            !String(
              (baseline.credentials || {})[f.key] == null
                ? ""
                : baseline.credentials[f.key],
            ).trim(),
        );
  // A connector the account calls connected, but a bot's call to it was
  // refused: why, and Reconnect (DASH-298 review).
  const connectorRefused = isConnector && !!signInIssue;
  const restFields = fields.filter((f) => !missingFields.includes(f));
  const name = isConnector
    ? connectorLabel(providerName, provider)
    : providerName;

  // Test connection tries what's typed here and saves nothing.
  const changes = draftChanges(draft, baseline);
  const test = () =>
    actions.test(draft.credentials, {
      ...applyConnection(provider, draft.connection),
      unsaved: changes.credentials || changes.connection,
    });
  const signInHere =
    isMcp &&
    !!authCommand &&
    ((problem && status.signIn && signsInWithCommand(provider, authCommand)) ||
      (needsSetup && status.label === "Sign in on this Mac"));

  // Tools: an MCP server's come from a test; a connector's from the account.
  // An API app's own server lists only what it's allowed, so its come from
  // everything the app can do: an unticked one can be ticked again.
  const knownTools = isConnector
    ? (connector && connector.tools) || null
    : isApi
      ? apiTools
      : actions.tools;
  const toolNames = (knownTools || []).map((t) => t.name);
  const picked = Array.isArray(draft.allowedTools)
    ? draft.allowedTools
    : toolNames;
  const setPicked = (list) =>
    setDraft((d) => ({
      ...d,
      // Every tool ticked is "all tools" (no limit), as before.
      allowedTools:
        list.length === toolNames.length &&
        !Array.isArray(baseline.allowedTools)
          ? null
          : toolNames.filter((n) => list.includes(n)),
    }));
  const changeTools = () => {
    if (choosingTools) return setChoosingTools(false);
    if (isMcp && !isApi && !actions.tools) test();
    setChoosingTools(true);
  };

  // The header's secondary actions (John's rule: one or two are icon buttons
  // with tooltips; a ··· only for three or more).
  const openClaude = () =>
    window.mainApi &&
    window.mainApi.shell &&
    window.mainApi.shell.openExternal("https://claude.ai/settings/connectors");
  const headerIcons = [
    isConnector && claude
      ? {
          label: "Reconnect on claude.ai",
          icon: "arrow-up-right-from-square",
          onClick: openClaude,
        }
      : null,
    onDelete
      ? {
          label: isConnector ? "Remove from Dash" : "Delete connection",
          icon: "trash",
          onClick: () => onDelete(providerName),
        }
      : null,
  ].filter(Boolean);
  const result = actions.authResult || actions.testResult;

  // Used by (39): a dashboard's Open goes to its settings at this service;
  // a bot's opens its window.
  const wsById = (id) =>
    (workspaces || []).find((w) => String(w.id) === String(id)) || null;
  const usedByRows = usage
    ? providerUsedByRows(usage, {
        service,
        workspaces,
        isDefault: !isConnector && !!baseline.isDefault,
      }).map((r) => {
        if (r.kind === "Bot") {
          return { ...r, onOpen: () => openBotSettings(r.botId) };
        }
        const ws = wsById(r.workspaceId);
        return {
          ...r,
          openTip: `${r.name} settings › Connections`,
          onOpen:
            ws && onOpenDashboard
              ? () => onOpenDashboard(ws, provider.type)
              : null,
        };
      })
    : null;
  const connRows = connectionRows(provider, { connection: draft.connection });
  const canEditConnection = !!draft.connection;
  // Env vars take one of its sign-in fields (Edit…, screen map 41).
  const credentialOptions = fields.map((f) => ({
    value: f.key,
    label: `${f.key} (${f.displayName})`,
  }));
  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid="provider-settings"
    >
      <div className="flex-1 min-h-0 overflow-y-auto pl-7 pr-4 pt-3 pb-2">
        <div
          className="flex flex-row items-center gap-3 pb-4 min-w-0"
          data-testid="provider-header"
        >
          <ProviderIcon name={name} large />
          <div className="flex-1 min-w-0 flex flex-col">
            <SectionLabel text={kindLabelOf(provider)} />
            {renaming ? (
              <div
                className="flex flex-row gap-2"
                data-testid="provider-rename"
              >
                <InputText
                  ariaLabel="Connection name"
                  value={draft.name}
                  autoFocus
                  onChange={(v) => setDraft((d) => ({ ...d, name: v }))}
                />
                {cls === "credential" ? (
                  <InputText
                    ariaLabel="Type"
                    placeholder="Type (e.g. algolia)"
                    value={draft.type}
                    onChange={(v) => setDraft((d) => ({ ...d, type: v }))}
                  />
                ) : null}
              </div>
            ) : isConnector ? (
              <button
                type="button"
                aria-label={name}
                disabled
                className="text-left min-w-0"
              >
                <SubHeading as="span" title={name} padding={false} />
              </button>
            ) : (
              // Rename in place: the name becomes its field, saved with Save.
              <button
                type="button"
                title="Click to rename"
                aria-label={`Rename ${name}`}
                onClick={() => setRenaming(true)}
                className="text-left min-w-0"
              >
                <SubHeading as="span" title={name} padding={false} />
              </button>
            )}
          </div>
          {status ? (
            <StatusBadge state={badgeState(status.key)} label={status.label} />
          ) : null}
          {isMcp || isWs ? (
            <Button2
              title={actions.testing ? "Testing…" : "Test connection"}
              disabled={actions.testing}
              onClick={test}
            />
          ) : null}
          {headerIcons.map((b) => (
            <ButtonIcon3
              key={b.label}
              icon={b.icon}
              variant="outline"
              ariaLabel={b.label}
              tooltip={b.label}
              danger={!!b.danger}
              onClick={b.onClick}
            />
          ))}
        </div>
        {result ? (
          <div className="pb-3" data-testid="provider-test-result">
            <AlertBanner
              variant={result.success ? "success" : "error"}
              size="compact"
              message={result.message}
            />
          </div>
        ) : null}
        {saveError ? (
          <div className="pb-3">
            <AlertBanner variant="error" size="compact" message={saveError} />
          </div>
        ) : null}
        {error ? (
          <div className="pb-3">
            <AlertBanner variant="error" size="compact" message={error} />
          </div>
        ) : null}

        {needsSetup || problem || connectorRefused ? (
          <FinishSetupSection
            title={
              connectorRefused && !needsSetup && !problem
                ? "Bots couldn't sign in"
                : null
            }
            providerName={providerName}
            provider={provider}
            status={status}
            waiting={waitingText(usage)}
            missingFields={missingFields}
            values={draft.credentials}
            masked={masked}
            onReveal={reveal}
            onChange={setCredential}
            approve={
              status.runApproval && onApproveRun
                ? {
                    onApprove: async () =>
                      setApproveError(
                        (await onApproveRun(providerName)) || null,
                      ),
                    error: approveError,
                  }
                : null
            }
            signIn={
              signInHere
                ? {
                    busy: actions.authorizing,
                    onClick: () => actions.authorize(draft.credentials),
                  }
                : null
            }
            reconnect={
              problem && isMcp && !signInHere
                ? {
                    busy: actions.reconnecting,
                    note: actions.reconnectNote,
                    onClick: actions.reconnect,
                  }
                : null
            }
            extra={
              isConnector && claude && provider.mcpConfig ? (
                <ConnectorWhy
                  providerName={name}
                  server={provider.mcpConfig.server}
                  claude={claude}
                  signInIssue={signInIssue}
                  onRebind={onRebind}
                />
              ) : isWs &&
                !(provider.wsConfig && provider.wsConfig.url) &&
                onEditConnection ? (
                <div>
                  <Button2
                    title="Add its address…"
                    size="sm"
                    onClick={() => onEditConnection(providerName)}
                  />
                </div>
              ) : null
            }
          />
        ) : null}

        <SignInSection
          fields={restFields}
          values={draft.credentials}
          masked={masked}
          onReveal={isApi ? null : reveal}
          canShow={!isApi || apiTyped}
          help={
            isApi
              ? "Kept on this Mac. Dash can't show what's saved: to change any of it, fill in all of it again."
              : undefined
          }
          onChange={setCredential}
          authorize={
            isMcp && authCommand && !signInHere
              ? {
                  busy: actions.authorizing,
                  onClick: () => actions.authorize(draft.credentials),
                }
              : null
          }
          empty={
            isConnector
              ? "Signs in with the main LLM's account (Claude). Bots can use it when they run on that subscription; widgets and bots on an API key can't."
              : missingFields.length
                ? "Its key goes in Finish setting it up, above."
                : authCommand ||
                    (isMcp &&
                      (provider.mcpConfig.auth === "oauth" ||
                        provider.mcpConfig.oauth))
                  ? "It signs in through its own sign-in page."
                  : apiAppHasKey(provider)
                    ? "Signed in with the key you gave it."
                    : "Nothing to sign in to."
          }
        />

        {isMcp || isConnector ? (
          <ToolsSection
            summary={toolsText(draft.allowedTools, knownTools)}
            choosing={choosingTools}
            busy={
              choosingTools &&
              (isApi ? !apiTools && !apiToolsError : isMcp && actions.testing)
            }
            // Its tools show once it's set up (the board: no Change… yet).
            onChange={needsSetup ? null : changeTools}
          >
            {!knownTools || !knownTools.length ? (
              <span className={`text-sm ${muted}`}>
                {isConnector
                  ? "Its tools show here once it's connected in your Claude account."
                  : isApi && apiToolsError
                    ? apiToolsError
                    : actions.testing || (isApi && !apiTools)
                      ? "Starting it to find its tools…"
                      : "It didn't list any tools. Test connection says why."}
              </span>
            ) : isConnector ? (
              <ConnectorToolList
                tools={knownTools}
                picked={new Set(picked)}
                onChange={(set) => setPicked(Array.from(set))}
              />
            ) : (
              <ToolSelector
                tools={knownTools}
                selectedTools={picked}
                onSelectionChange={setPicked}
              />
            )}
          </ToolsSection>
        ) : null}

        <WhereFromSection provider={provider} />

        <UsedBySection
          rows={usedByRows}
          defaultAccount={
            isConnector
              ? null
              : {
                  label: defaultAccountLabel(service || provider.type || ""),
                  note: defaultAccountNote(service || provider.type || ""),
                  checked: draft.isDefault,
                  onChange: (on) =>
                    setDraft((d) => ({ ...d, isDefault: !!on })),
                }
          }
        />

        <HowItConnectsSection
          rows={connRows}
          editing={editingConnection}
          connection={draft.connection}
          kind={isWs ? "websocket" : "mcp"}
          credentialOptions={credentialOptions}
          onConnectionChange={(next) =>
            setDraft((d) => ({ ...d, connection: next }))
          }
          onToggleEdit={
            canEditConnection ? () => setEditingConnection((on) => !on) : null
          }
        />
      </div>
      <SettingsSaveBar
        note={SAVE_NOTE}
        dirty={dirty}
        saving={saving}
        canSave={!!draft.name.trim() && !apiIncomplete}
        onSave={save}
        onDiscard={discard}
        testId="provider-save-bar"
        statusTestId="provider-changes"
      />
    </div>
  );
};

export default ProviderDetail;
