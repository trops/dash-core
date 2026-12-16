import React from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  InputText,
  Switch,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { DetailSection } from "../../AppPages/ManageLayout";
import { ProviderSettingField } from "./ProviderSettingField";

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
        <Switch
          label={defaultAccount.label}
          checked={!!defaultAccount.checked}
          onChange={defaultAccount.onChange}
        />
      ) : null}
    </DetailSection>
  );
};

/**
 * How it connects: its technical rows. Edit… (screen map 41) turns the
 * editable ones into fields in place, Done ends it; the page's Save
 * applies them. `values` holds the edited text by row `field`.
 */
export const HowItConnectsSection = ({
  rows = [],
  editing = false,
  values = {},
  onEditChange = null,
  onToggleEdit = null,
}) => {
  const { muted } = useConfigTokens();
  if (!rows.length) return null;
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
      <dl className="grid grid-cols-4 gap-x-3 gap-y-1.5 text-sm items-center">
        {rows.map((r) => (
          <React.Fragment key={r.label}>
            <dt className={muted}>{r.label}</dt>
            <dd
              className={`col-span-3 min-w-0 break-all ${
                r.mono ? "font-mono text-xs" : ""
              }`}
            >
              {editing && r.field ? (
                <InputText
                  ariaLabel={r.label}
                  value={
                    values[r.field] !== undefined ? values[r.field] : r.value
                  }
                  onChange={(v) => onEditChange && onEditChange(r.field, v)}
                />
              ) : r.field && values[r.field] !== undefined ? (
                values[r.field]
              ) : (
                r.value
              )}
            </dd>
          </React.Fragment>
        ))}
      </dl>
    </DetailSection>
  );
};
