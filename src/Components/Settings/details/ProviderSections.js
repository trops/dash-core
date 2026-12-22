import React from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  InputText,
  SelectInput,
  Switch,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { DetailSection } from "../../AppPages/ManageLayout";
import { ProviderSettingField } from "./ProviderSettingField";
import { AUTH_LABEL } from "./providerDraft";

/**
 * The Providers detail's flat sections (DASH-298, the Settings › Providers
 * mockup): Finish setting it up, Sign-in, Tools it may use, Used by and How
 * it connects. Each is a DetailSection — a thin line above, no box.
 */

/** Its sign-in fields, edited in place: two to a row, secrets masked. */
export const CredentialFields = ({
  fields = [],
  values = {},
  onChange,
  masked = new Set(),
  onReveal = null,
  // One field to a row (Finish setting it up's key, the board).
  wide = false,
}) => {
  const { strong } = useConfigTokens();
  // Secrets shown as text (the board's Show / Hide beside the field).
  const [shown, setShown] = React.useState(() => new Set());
  const toggle = (key) => {
    if (!shown.has(key) && onReveal) onReveal(key);
    setShown((was) => {
      const next = new Set(was);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  return (
    <div
      className={`grid ${wide ? "grid-cols-1" : "grid-cols-2"} gap-x-4 gap-y-3`}
      data-testid="sign-in-fields"
    >
      {fields.map((f) => {
        const hidden = masked.has(f.key);
        // A list of values needs the whole row.
        const wide = f.type === "text-list" || f.type === "directory-list";
        return (
          <div
            key={f.key}
            className={`flex flex-col gap-1.5 min-w-0 ${wide ? "col-span-2" : ""}`}
          >
            {/* The mockup's small label over its field. */}
            <span className={`text-xs font-medium ${strong}`}>
              {f.displayName}
            </span>
            <div className="flex flex-row items-center gap-2 min-w-0">
              <div className="flex-1 min-w-0">
                <ProviderSettingField
                  // A saved secret: an empty field until it's typed into or
                  // shown; a shown secret is plain text.
                  field={{
                    ...f,
                    // The board's fields carry no catalog help under them.
                    instructions: undefined,
                    secret: !!f.secret && !shown.has(f.key),
                    ...(hidden
                      ? { placeholder: "Saved · type to replace" }
                      : {}),
                  }}
                  value={hidden ? "" : values[f.key]}
                  onChange={(v) => onChange(f.key, v)}
                  showLabel={false}
                />
              </div>
              {f.secret ? (
                <Button3
                  size="sm"
                  title={shown.has(f.key) ? "Hide" : "Show"}
                  ariaLabel={`${shown.has(f.key) ? "Hide" : "Show"} ${f.displayName}`}
                  onClick={() => toggle(f.key)}
                />
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** A "came with your profile" program or address, and Allow. */
const RunApproval = ({ providerName, provider, onApprove, error }) => {
  const { muted, strong, hairline } = useConfigTokens();
  const mc = (provider && provider.mcpConfig) || {};
  const runsProgram = !!mc.command;
  return (
    <div
      className="flex flex-col gap-2 text-sm"
      data-testid="provider-run-approval"
    >
      <span className={strong}>
        {`"${providerName}" came with your profile${
          provider.fromProfile ? ` "${provider.fromProfile}"` : ""
        }. ${
          runsProgram
            ? "To connect, it runs this program on this Mac:"
            : "It connects to this address — the key you add is sent there:"
        }`}
      </span>
      <code
        className={`block rounded-md border px-3 py-2 font-mono text-xs break-all ${hairline}`}
      >
        {runsProgram
          ? [mc.command, ...(mc.args || [])].filter(Boolean).join(" ")
          : mc.url || ""}
      </code>
      <span className={muted}>
        {`Only allow it if you know this profile — you made it, or someone you trust did. It won't ${
          runsProgram ? "run" : "connect"
        } until you do.`}
      </span>
      {onApprove ? (
        <span className="flex flex-row flex-wrap items-center gap-3">
          <Button title="Allow" size="sm" onClick={onApprove} />
          {error ? <span role="alert">{error}</span> : null}
        </span>
      ) : null}
    </div>
  );
};

/**
 * Finish setting it up — only while something's missing (or it couldn't
 * start): what waits on it, the program to allow, the missing fields with
 * Connect, Sign in / Reconnect, and their help.
 */
export const FinishSetupSection = ({
  providerName,
  provider,
  status,
  waiting = "",
  missingFields = [],
  values = {},
  masked,
  onReveal,
  onChange,
  onConnect,
  connecting = false,
  approve = null,
  signIn = null,
  reconnect = null,
  extra = null,
  title = null,
}) => {
  const { muted } = useConfigTokens();
  const problem = status && status.key === "problem";
  return (
    <DetailSection
      heading
      title={title || (problem ? status.label : "Finish setting it up")}
      testId="provider-finish-setup"
    >
      {waiting ? <span className="text-sm">{waiting}</span> : null}
      {problem && status.detail ? (
        <div data-testid="provider-health">
          <AlertBanner variant="error" size="compact" message={status.detail} />
        </div>
      ) : null}
      {problem && status.issue && status.issue.hint ? (
        <span className={`text-sm ${muted}`}>{status.issue.hint}</span>
      ) : null}
      {status && status.runApproval && approve ? (
        <RunApproval
          providerName={providerName}
          provider={provider}
          onApprove={approve.onApprove}
          error={approve.error}
        />
      ) : null}
      {missingFields.length ? (
        <div className="flex flex-col gap-3" data-testid="provider-missing">
          <CredentialFields
            wide
            fields={missingFields}
            values={values}
            masked={masked}
            onReveal={onReveal}
            onChange={onChange}
          />
          {onConnect ? (
            <div>
              <Button
                title={connecting ? "Connecting…" : "Connect"}
                size="sm"
                disabled={
                  connecting ||
                  missingFields.some((f) => !String(values[f.key] || "").trim())
                }
                onClick={onConnect}
              />
            </div>
          ) : null}
        </div>
      ) : status && status.missing && status.missing.length ? (
        <span className={`text-sm ${muted}`}>
          {`Missing: ${status.missing.join(", ")}`}
        </span>
      ) : null}
      {signIn || reconnect ? (
        <span className="flex flex-row flex-wrap items-center gap-3">
          {signIn ? (
            <Button
              title={signIn.busy ? "Signing in…" : "Sign in"}
              size="sm"
              onClick={signIn.onClick}
            />
          ) : null}
          {reconnect ? (
            <Button
              title={reconnect.busy ? "Reconnecting…" : "Reconnect"}
              size="sm"
              disabled={reconnect.busy}
              onClick={reconnect.onClick}
            />
          ) : null}
          {reconnect && reconnect.note ? (
            <span role="status" className="text-sm">
              {reconnect.note}
            </span>
          ) : null}
        </span>
      ) : null}
      {extra}
    </DetailSection>
  );
};

/** Sign-in: its credentials in place, or how it signs in. */
export const SignInSection = ({
  fields = [],
  values = {},
  masked,
  onReveal,
  onChange,
  authorize = null,
  empty = null,
  help = "Secrets stay on this Mac, in the keychain.",
}) => {
  const { muted } = useConfigTokens();
  return (
    <DetailSection
      heading
      title="Sign-in"
      testId="provider-sign-in"
      action={
        authorize ? (
          <Button2
            title={authorize.busy ? "Authorizing…" : "Authorize"}
            size="sm"
            onClick={authorize.onClick}
          />
        ) : null
      }
    >
      {fields.length ? (
        <CredentialFields
          fields={fields}
          values={values}
          masked={masked}
          onReveal={onReveal}
          onChange={onChange}
        />
      ) : (
        <span className={`text-sm ${muted}`}>{empty}</span>
      )}
      {fields.some((f) => f.secret) && help ? (
        <span className={`text-xs ${muted}`}>{help}</span>
      ) : null}
    </DetailSection>
  );
};

/** Tools it may use: the limit in words, Change…, and the picker. */
export const ToolsSection = ({
  summary,
  choosing = false,
  onChange,
  busy = false,
  children = null,
}) => (
  <DetailSection
    heading
    title="Tools it may use"
    testId="provider-tools"
    action={
      onChange ? (
        <Button2
          title={busy ? "Finding its tools…" : choosing ? "Done" : "Change…"}
          ariaLabel={choosing ? "Done choosing tools" : "Change allowed tools"}
          size="sm"
          disabled={busy}
          onClick={onChange}
        />
      ) : null
    }
  >
    <span className="text-sm">{summary}</span>
    {choosing ? children : null}
  </DetailSection>
);

/**
 * Used by (screen map 39): each dashboard it's the account of, and each
 * bot that picked it, with Open (a dashboard's opens its settings at this
 * service; a bot's, its window). Below, the switch that makes it its
 * service's default account (40). `rows` from providerUsedByRows; null
 * while it isn't known.
 */
export const UsedBySection = ({ rows = null, defaultAccount = null }) => {
  const { muted, hairline } = useConfigTokens();
  return (
    <DetailSection heading title="Used by" testId="provider-used-by">
      {!rows ? (
        <span className={`text-sm ${muted}`}>Checking…</span>
      ) : rows.length ? (
        <div className="flex flex-col">
          {rows.map((r) => (
            <div
              key={r.key}
              data-testid="provider-used-by-row"
              className={`flex flex-row items-center gap-3 py-2 border-b text-sm ${hairline}`}
            >
              <span className={`w-20 flex-shrink-0 text-xs ${muted}`}>
                {r.kind}
              </span>
              <span className="flex-1 min-w-0 flex flex-row items-baseline gap-2">
                <span className="truncate">{r.name}</span>
                {r.meta ? (
                  <span className={`text-xs ${muted}`}>{r.meta}</span>
                ) : null}
              </span>
              <Button3
                title="Open"
                size="sm"
                ariaLabel={`Open ${r.name}`}
                tooltip={r.openTip || undefined}
                disabled={!r.onOpen}
                onClick={r.onOpen || undefined}
              />
            </div>
          ))}
        </div>
      ) : (
        <span className={`text-sm ${muted}`}>
          No dashboards or bots use it yet.
        </span>
      )}
      {defaultAccount ? (
        <div className="flex flex-col gap-1">
          <Switch
            label={defaultAccount.label}
            checked={!!defaultAccount.checked}
            onChange={defaultAccount.onChange}
          />
          <span className={`text-sm ${muted}`}>{defaultAccount.note}</span>
        </div>
      ) : null}
    </DetailSection>
  );
};

/**
 * How it connects: its rows, read-only. Edit… (screen map 41) turns the
 * section into ConnectionEditor in place, Done ends it; the page's Save
 * applies it (providerDraft.applyConnection).
 */
export const HowItConnectsSection = ({
  rows = [],
  editing = false,
  connection = null,
  kind = "mcp",
  credentialOptions = [],
  onConnectionChange = null,
  onToggleEdit = null,
}) => {
  const { muted } = useConfigTokens();
  if (!rows.length && !(editing && connection)) return null;
  return (
    <DetailSection
      heading
      title="How it connects"
      testId="provider-connection"
      action={
        onToggleEdit ? (
          <Button2
            title={editing ? "Done" : "Edit…"}
            ariaLabel={
              editing ? "Done editing how it connects" : "Edit how it connects"
            }
            size="sm"
            onClick={onToggleEdit}
          />
        ) : null
      }
    >
      {editing && connection ? (
        <ConnectionEditor
          value={connection}
          kind={kind}
          credentialOptions={credentialOptions}
          onChange={onConnectionChange || (() => {})}
        />
      ) : (
        <dl className="grid grid-cols-4 gap-x-3 gap-y-1.5 text-sm items-center">
          {rows.map((r) => (
            <React.Fragment key={r.label}>
              <dt className={muted}>{r.label}</dt>
              <dd
                className={`col-span-3 min-w-0 break-all ${
                  r.mono ? "font-mono text-xs" : ""
                }`}
              >
                {r.value}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      )}
    </DetailSection>
  );
};

const AUTH_OPTIONS = Object.entries(AUTH_LABEL).map(([value, label]) => ({
  value,
  label,
}));

/**
 * How it connects at Edit… (screen map 41, the board's two Edit…
 * stories): every field the old Edit connection form had.
 * - A stdio server: Transport, Runs, and env vars — each its name and the
 *   sign-in field it takes (a picker over the provider's fields), + Add
 *   env var.
 * - A remote server: Transport, Endpoint, Sign-in (None / API key
 *   (headers) / OAuth 2.0 with Scopes, Client ID and Client secret); with
 *   API key, its headers — each a name and a value template ("Bearer
 *   {{apiKey}}"), + Add header.
 * - A socket: Endpoint, its headers (the same rows), Subprotocols.
 * `value` is providerDraft.connectionDraftOf's shape.
 */
export const ConnectionEditor = ({
  value,
  kind = "mcp",
  credentialOptions = [],
  onChange,
}) => {
  const { muted } = useConfigTokens();
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  const setRow = (k, i, j) => (v) =>
    onChange({
      ...value,
      [k]: (value[k] || []).map((r, n) =>
        n === i ? r.map((x, m) => (m === j ? v : x)) : r,
      ),
    });
  const drop = (k, i) =>
    onChange({ ...value, [k]: (value[k] || []).filter((_, n) => n !== i) });
  const add = (k) =>
    onChange({ ...value, [k]: [...(value[k] || []), ["", ""]] });
  const label = (text) => <span className={`text-sm ${muted}`}>{text}</span>;
  const pairRows = (k, nameHint, valueOf, addLabel) => (
    <div
      className="flex flex-col gap-2 min-w-0"
      data-testid={`connection-${k}`}
    >
      {(value[k] || []).map((r, i) => (
        <div key={i} className="flex flex-row items-center gap-2 min-w-0">
          <div className="flex-1 min-w-0">
            <InputText
              ariaLabel={`${nameHint} ${i + 1}`}
              placeholder={nameHint}
              value={r[0]}
              onChange={setRow(k, i, 0)}
            />
          </div>
          <span className={muted}>→</span>
          <div className="flex-1 min-w-0">{valueOf(r, i)}</div>
          <ButtonIcon3
            icon="trash"
            variant="outline"
            ariaLabel={`Remove ${r[0] || nameHint}`}
            tooltip="Remove"
            onClick={() => drop(k, i)}
          />
        </div>
      ))}
      <div>
        <Button3 size="sm" title={addLabel} onClick={() => add(k)} />
      </div>
    </div>
  );
  const headerRows = pairRows(
    "headers",
    "Header",
    (r, i) => (
      <InputText
        ariaLabel={`Header ${i + 1} value`}
        placeholder="Bearer {{apiKey}}"
        value={r[1]}
        onChange={setRow("headers", i, 1)}
      />
    ),
    "+ Add header",
  );
  const known = new Set(credentialOptions.map((o) => o.value));
  const credOptions = (current) => [
    ...credentialOptions,
    ...(current && !known.has(current)
      ? [{ value: current, label: current }]
      : []),
  ];
  const remote = kind === "mcp" && value.transport !== "stdio";
  return (
    <div
      className="grid gap-x-3 gap-y-2 items-center"
      style={{ gridTemplateColumns: "96px minmax(0,1fr)" }}
      data-testid="connection-editor"
    >
      {kind === "mcp" ? (
        <>
          {label("Transport")}
          <SelectInput
            ariaLabel="Transport"
            value={value.transport}
            options={[
              { value: "stdio", label: "stdio" },
              { value: "Streamable HTTP", label: "Streamable HTTP" },
            ]}
            onChange={set("transport")}
          />
        </>
      ) : null}
      {kind === "mcp" && !remote ? (
        <>
          {label("Runs")}
          <InputText
            ariaLabel="Runs"
            value={value.runs || ""}
            onChange={set("runs")}
          />
          {label("Env vars")}
          {pairRows(
            "env",
            "ENV_VAR_NAME",
            (r, i) => (
              <SelectInput
                ariaLabel={`${r[0] || `Env var ${i + 1}`} takes`}
                placeholder="Which sign-in field"
                value={r[1]}
                options={credOptions(r[1])}
                onChange={setRow("env", i, 1)}
              />
            ),
            "+ Add env var",
          )}
        </>
      ) : null}
      {remote || kind === "websocket" ? (
        <>
          {label("Endpoint")}
          <InputText
            ariaLabel="Endpoint"
            value={value.endpoint || ""}
            onChange={set("endpoint")}
          />
        </>
      ) : null}
      {remote ? (
        <>
          {label("Sign-in")}
          <SelectInput
            ariaLabel="Sign-in"
            value={value.auth || "none"}
            options={AUTH_OPTIONS}
            onChange={set("auth")}
          />
          {value.auth === "oauth" ? (
            <>
              {label("Scopes")}
              <InputText
                ariaLabel="Scopes"
                placeholder="e.g. read write offline_access"
                value={value.scopes || ""}
                onChange={set("scopes")}
              />
              {label("Client ID")}
              <InputText
                ariaLabel="Client ID"
                placeholder="If the server needs one"
                value={value.clientId || ""}
                onChange={set("clientId")}
              />
              {label("Client secret")}
              <InputText
                ariaLabel="Client secret"
                type="password"
                placeholder="If the server needs one"
                value={value.clientSecret || ""}
                onChange={set("clientSecret")}
              />
            </>
          ) : null}
          {value.auth === "apiKey" ? (
            <>
              {label("Headers")}
              {headerRows}
            </>
          ) : null}
        </>
      ) : null}
      {kind === "websocket" ? (
        <>
          {label("Headers")}
          {headerRows}
          {label("Subprotocols")}
          <InputText
            ariaLabel="Subprotocols"
            placeholder="graphql-ws, json"
            value={value.subprotocols || ""}
            onChange={set("subprotocols")}
          />
        </>
      ) : null}
    </div>
  );
};
