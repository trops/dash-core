import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertBanner,
  Button2,
  ButtonIcon,
  ChatAvatar,
  InputText,
  SectionLabel,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { OverflowMenu } from "../../AppPages/ManageLayout";
import { avatarFamily, initialsOf } from "../../AppPages/botSummary";
import { signsInWithCommand } from "../../Issues/issueActions";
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
  KIND_LABEL,
  badgeState,
  classOfProvider,
  connectionRows,
  draftOf,
  isDirty,
  signInFields,
  toolsText,
  waitingText,
} from "./providerDraft";
import { useProviderActions } from "./useProviderActions";

const SAVE_NOTE =
  "Edit any field in place. Save applies it: a running provider restarts with it.";

/** A provider's mark: its initials on a filled circle (the mockup's). */
export const ProviderIcon = ({ name, large = false }) => (
  <ChatAvatar
    color={avatarFamily({ name })}
    className={
      large ? "h-10 w-10 rounded-full text-sm" : "h-6 w-6 rounded-full text-xs"
    }
  >
    {initialsOf(name)}
  </ChatAvatar>
);

/** The detail header's ···: a menu, or one icon button when it's one item. */
const MoreActions = ({ items }) => {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  if (shown.length === 1) {
    const [item] = shown;
    return (
      <ButtonIcon
        icon={item.icon || "ellipsis"}
        ariaLabel={item.label}
        tooltip={item.label}
        onClick={item.onClick}
      />
    );
  }
  return <OverflowMenu items={shown} />;
};

/**
 * ProviderDetail — one provider on Settings › Providers (DASH-298, the
 * mockup): a header (its icon, kind, name, status, Test connection and ···)
 * over flat sections, every field edited in place and saved by the page's
 * one Save / Discard:
 *
 *   Finish setting it up  only while something's missing or it couldn't
 *                         start: what waits on it, the missing fields with
 *                         Connect, Allow, Sign in / Reconnect
 *   Sign-in               its credentials, secrets masked (Show / Hide);
 *                         Authorize when it has a sign-in command
 *   Tools it may use      the limit in words; Change… picks them
 *   Used by               dashboards and bots with Open; Choose where to
 *                         use…; default for its type
 *   How it connects       command, transport, env vars, endpoint, headers,
 *                         subprotocols — read-only
 *
 * The ··· holds Rename… (in place), Edit connection… (the MCP / WebSocket
 * form, for what it runs or reaches) and Delete.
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
  onToggleDefaultForType = null,
  onApproveRun = null,
  onChooseWhereToUse = null,
  onOpenWorkspace = null,
  onOpenBotInBotsView = null,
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
  const [saving, setSaving] = useState(false);
  const [approveError, setApproveError] = useState(null);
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
  const reveal = (key) => setTouched((t) => new Set(t).add(key));
  const save = async () => {
    if (!onSave) return false;
    setSaving(true);
    try {
      const ok = await onSave(draft);
      if (ok) {
        setBaseline(draft);
        setTouched(new Set());
        setRenaming(false);
        setChoosingTools(false);
      }
      return ok;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(baseline);
    setTouched(new Set());
    setRenaming(false);
    setChoosingTools(false);
  };
  if (controlRef) controlRef.current = { save, discard };

  if (!providerName || !provider) return null;

  // A saved secret not typed into or shown yet: an empty field.
  const masked = new Set(
    fields
      .filter((f) => f.secret && hasSaved(f.key) && !touched.has(f.key))
      .map((f) => f.key),
  );
  const needsSetup = !!status && status.key === "needsSetup";
  const problem = !!status && status.key === "problem";
  // The fields its status says are missing go in Finish setting it up.
  const missingNames = new Set((status && status.missing) || []);
  const missingFields = needsSetup
    ? fields.filter((f) => missingNames.has(f.displayName))
    : [];
  // A connector the account calls connected, but a bot's call to it was
  // refused: why, and Reconnect (DASH-298 review).
  const connectorRefused = isConnector && !!signInIssue;
  const restFields = fields.filter((f) => !missingFields.includes(f));
  const name = isConnector
    ? connectorLabel(providerName, provider)
    : providerName;

  // Connect: save what's typed, then test it with those values.
  const connect = async () => {
    const ok = await save();
    if (ok && (isMcp || isWs)) actions.test(draft.credentials);
  };
  const signInHere =
    isMcp &&
    !!authCommand &&
    ((problem && status.signIn && signsInWithCommand(provider, authCommand)) ||
      (needsSetup && status.label === "Sign in on this Mac"));

  // Tools: an MCP server's come from a test; a connector's from the account.
  const knownTools = isConnector
    ? (connector && connector.tools) || null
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
    if (isMcp && !actions.tools) actions.test(draft.credentials);
    setChoosingTools(true);
  };

  const menu = [
    isConnector
      ? null
      : {
          label: "Rename…",
          icon: "pen",
          onClick: () => setRenaming(true),
        },
    onEditConnection && (isMcp || isWs)
      ? {
          label: "Edit connection…",
          icon: "sliders",
          onClick: () => onEditConnection(providerName),
        }
      : null,
    isConnector && claude
      ? {
          label: "Reconnect on claude.ai",
          icon: "arrow-up-right-from-square",
          onClick: () =>
            window.mainApi &&
            window.mainApi.shell &&
            window.mainApi.shell.openExternal(
              "https://claude.ai/settings/connectors",
            ),
        }
      : null,
    onDelete
      ? {
          label: isConnector ? "Remove from Dash" : "Delete",
          icon: "trash",
          onClick: () => onDelete(providerName),
        }
      : null,
  ];
  const result = actions.authResult || actions.testResult;

  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid="provider-settings"
    >
      <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
        <div
          className="flex flex-row items-center gap-3 pb-4 min-w-0"
          data-testid="provider-header"
        >
          <ProviderIcon name={name} large />
          <div className="flex-1 min-w-0 flex flex-col">
            <SectionLabel text={KIND_LABEL[cls]} />
            {renaming ? (
              <div
                className="flex flex-row gap-2"
                data-testid="provider-rename"
              >
                <InputText
                  ariaLabel="Name"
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
            ) : (
              <h1 className="text-xl font-semibold truncate">{name}</h1>
            )}
          </div>
          {status ? (
            <StatusBadge state={badgeState(status.key)} label={status.label} />
          ) : null}
          {isMcp || isWs ? (
            <Button2
              title={actions.testing ? "Testing…" : "Test connection"}
              disabled={actions.testing}
              // What's typed, saved or not (DASH-298 review).
              onClick={() => actions.test(draft.credentials)}
            />
          ) : null}
          <MoreActions items={menu} />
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
            onConnect={connect}
            connecting={saving || actions.testing}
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
          onReveal={reveal}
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
              ? "Signs in with your Claude account. Bots can use it when they run on your Claude subscription; widgets and bots on an API key can't yet."
              : missingFields.length
                ? "Its key goes in Finish setting it up, above."
                : authCommand ||
                    (isMcp &&
                      provider.mcpConfig.transport === "streamable_http")
                  ? "It signs in through its own sign-in page."
                  : "Nothing to sign in to."
          }
        />

        {isMcp || isConnector ? (
          <ToolsSection
            summary={toolsText(draft.allowedTools, knownTools)}
            choosing={choosingTools}
            busy={choosingTools && isMcp && actions.testing}
            onChange={changeTools}
          >
            {!knownTools || !knownTools.length ? (
              <span className={`text-sm ${muted}`}>
                {isConnector
                  ? "Its tools show here once it's connected in your Claude account."
                  : actions.testing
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

        <UsedBySection
          usage={usage}
          workspaces={workspaces}
          onOpenWorkspace={onOpenWorkspace}
          onOpenBotInBotsView={onOpenBotInBotsView}
          onChooseWhereToUse={
            onChooseWhereToUse && provider.type
              ? () => onChooseWhereToUse(providerName)
              : null
          }
          defaultForType={
            provider.type && onToggleDefaultForType && !isConnector
              ? {
                  type: provider.type,
                  checked: !!provider.isDefaultForType,
                  onChange: (on) =>
                    onToggleDefaultForType(providerName, provider, on),
                }
              : null
          }
        />

        <HowItConnectsSection rows={connectionRows(provider)} />
      </div>
      <SettingsSaveBar
        note={SAVE_NOTE}
        dirty={dirty}
        saving={saving}
        canSave={!!draft.name.trim()}
        onSave={save}
        onDiscard={discard}
        testId="provider-save-bar"
        statusTestId="provider-changes"
      />
    </div>
  );
};

export default ProviderDetail;
