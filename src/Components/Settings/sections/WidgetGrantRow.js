/**
 * WidgetGrantRow + supporting components — pure extraction from
 * PrivacySecuritySection.js. No behavior change. Lifted into its own
 * file so the new package-detail panel can import the same row
 * renderer used elsewhere in the section.
 */
import React, { createContext, useContext, useState } from "react";
import {
  Button,
  Button3,
  Switch,
  FontAwesomeIcon,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { computeStaleItems, isServerEntirelyStale } from "./grantStaleness";
import { describeServerGrant, describeWidgetGrant } from "./grantSummary";

// "page" (Dashboard settings › Permissions, DASH-289): 14px text and
// sentence-case labels, no box of its own (the page's list draws the
// edges). The default keeps Settings › Privacy as it was.
const GrantRowVariant = createContext("default");
const useGrantText = () => useGrantTextFor(useContext(GrantRowVariant));
function useGrantTextFor(variant) {
  const page = variant === "page";
  return {
    page,
    tx: page ? "text-sm" : "text-xs",
    lab: page ? "text-sm font-semibold" : "text-xs uppercase tracking-wider",
  };
}

export const GrantOriginBadge = ({ origin }) => {
  const { tx, lab } = useGrantText();
  const styles = {
    declared: { label: "declared", color: "text-green-400" },
    discovered: { label: "discovered", color: "text-amber-400" },
    manual: { label: "manual", color: "text-blue-400" },
    live: { label: "live", color: "text-purple-400" },
  };
  const style = styles[origin];
  if (!style) return null;
  return (
    <span className={`${lab} ${style.color}`} title={`Origin: ${origin}`}>
      {style.label}
    </span>
  );
};

/**
 * Tools-row variant with a per-tool Switch so the user can revoke a
 * single tool without going nuclear ("Revoke server" or "Revoke all").
 * Toggling OFF a granted tool calls onToggleTool(serverName, tool, false).
 * Toggling ON a declared-but-not-granted tool calls (..., true) to add
 * it to the existing grant — only enabled when the server already has
 * at least one granted tool (so the renderer knows which provider
 * instance label to write under). For pure declared-only servers the
 * toggle stays disabled; the runtime JIT prompt is the entry point.
 */
const ToolToggleList = ({
  declaredTools,
  grantedTools,
  serverName,
  onToggleTool,
  hasAnyGrantOnServer,
}) => {
  const { tx, lab } = useGrantText();
  const { muted } = useConfigTokens();
  if (declaredTools.length === 0 && grantedTools.length === 0) return null;
  const grantedSet = new Set(grantedTools);
  const staleSet = computeStaleItems(declaredTools, grantedTools, true);
  const all = Array.from(new Set([...declaredTools, ...grantedTools]));
  return (
    <div className="flex flex-col space-y-1">
      <span className={`${tx} ${muted}`}>Tools</span>
      {all.map((tool) => {
        const isGranted = grantedSet.has(tool);
        const isStale = staleSet.has(tool);
        // Disable toggling ON when there's no existing grant on the
        // server — the renderer would have nowhere to write the
        // change without a provider instance label. Toggling OFF is
        // always allowed when the tool IS granted.
        const disabled = !isGranted && !hasAnyGrantOnServer;
        return (
          <div
            key={tool}
            className="flex flex-row items-center justify-between gap-2 py-1 px-2 -mx-2 rounded-lg"
          >
            <span
              className={`${tx} font-mono break-all ${
                isStale
                  ? "text-amber-400"
                  : isGranted
                    ? "opacity-100"
                    : "opacity-50"
              }`}
            >
              {tool}
              {isStale && (
                <span className="ml-2 not-italic font-sans normal-case tracking-normal text-amber-400">
                  (stale — widget no longer requests this)
                </span>
              )}
            </span>
            <Switch
              checked={isGranted}
              onChange={(next) => onToggleTool(serverName, tool, next)}
              disabled={disabled}
            />
          </div>
        );
      })}
    </div>
  );
};

const PermsList = ({
  label,
  declaredItems,
  grantedItems,
  validatesStale,
  onDeleteItem,
}) => {
  const { tx, lab } = useGrantText();
  const { muted } = useConfigTokens();
  if (declaredItems.length === 0 && grantedItems.length === 0) return null;
  const grantedSet = new Set(grantedItems);
  const staleSet = computeStaleItems(
    declaredItems,
    grantedItems,
    validatesStale,
  );
  const all = Array.from(new Set([...declaredItems, ...grantedItems]));
  return (
    <div className="flex flex-col space-y-1">
      <span className={`${tx} ${muted}`}>{label}</span>
      {all.map((item) => {
        const isGranted = grantedSet.has(item);
        const isStale = staleSet.has(item);
        const showTrash = isGranted && typeof onDeleteItem === "function";
        return (
          <div
            key={item}
            className="flex flex-row items-start justify-between gap-2 py-1 px-2 -mx-2 rounded-lg"
          >
            <span
              className={`${tx} font-mono break-all ${
                isStale
                  ? "text-amber-400"
                  : isGranted
                    ? "opacity-100"
                    : "opacity-50 line-through"
              }`}
            >
              {item}
              {isStale && (
                <span className="ml-2 not-italic font-sans normal-case tracking-normal text-amber-400">
                  (stale — widget no longer requests this; consider revoking)
                </span>
              )}
            </span>
            {showTrash && (
              <button
                type="button"
                onClick={() => onDeleteItem(item)}
                title={`Remove ${item}`}
                aria-label={`Remove ${item}`}
                className={`${tx} opacity-50 hover:opacity-100 hover:text-red-400 flex-shrink-0 px-1`}
              >
                <FontAwesomeIcon icon="trash" className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

/**
 * Inline confirmation banner for destructive actions. Reuses the
 * amber-warning visual language of `ConfirmDisableInline` in
 * PrivacySecuritySection so the user sees a consistent "are you
 * sure?" pattern across the panel.
 */
const RevokeConfirmInline = ({ title, body, onCancel, onConfirm }) => {
  const { tx, lab } = useGrantText();
  const { muted, strong } = useConfigTokens();
  return (
    <div className="flex flex-col gap-2 border border-amber-500 rounded-lg p-2 mt-1">
      <div className="flex flex-row items-center gap-2">
        <FontAwesomeIcon
          icon="triangle-exclamation"
          className="h-3 w-3 text-amber-500"
        />
        <span className={`${tx} font-semibold ${strong}`}>{title}</span>
      </div>
      <div className={`${tx} leading-relaxed ${muted}`}>{body}</div>
      <div className="flex justify-end gap-2">
        <Button3 title="Cancel" onClick={onCancel} size="sm" />
        <Button title="Confirm" onClick={onConfirm} size="sm" />
      </div>
    </div>
  );
};

export const WidgetGrantRow = ({
  widgetId,
  declared,
  granted,
  hasManifest,
  grantOrigin,
  onRevokeWidget,
  onRevokeServer,
  onGrantManually,
  onToggleTool,
  onToggleAllForServer,
  onDeletePath,
  onDeleteDomainItem,
  // "page": Dashboard settings › Permissions (DASH-289).
  variant = "default",
}) => {
  const { tx, lab, page } = useGrantTextFor(variant);
  const declaredServers = (declared && declared.servers) || {};
  const grantedServers = (granted && granted.servers) || {};
  const allServerNames = Array.from(
    new Set([...Object.keys(declaredServers), ...Object.keys(grantedServers)]),
  );
  // Pending revoke state — null, "widget", or { type: "server", serverName }.
  const [pendingRevoke, setPendingRevoke] = useState(null);

  const widgetSummary = describeWidgetGrant(grantedServers);
  const { muted, hairline } = useConfigTokens();

  return (
    <GrantRowVariant.Provider value={variant}>
      <div
        data-testid="widget-grant-row"
        className={
          page
            ? "flex flex-col space-y-3 px-3.5 py-3"
            : `flex flex-col space-y-3 rounded-lg border px-3 py-2 ${hairline}`
        }
      >
        <div className="flex flex-row items-center justify-between gap-2">
          <div className="flex flex-row items-center gap-2 min-w-0">
            <span className="text-sm font-mono break-all">{widgetId}</span>
            {grantOrigin && <GrantOriginBadge origin={grantOrigin} />}
            {!hasManifest && !granted ? (
              page ? (
                <StatusBadge
                  variant="outline"
                  state="warning"
                  label="No manifest"
                />
              ) : (
                <span className={`${lab} text-amber-400`}>no manifest</span>
              )
            ) : null}
          </div>
          <div className="flex flex-row gap-2">
            {!hasManifest && !granted && (
              <Button3
                title="Grant manually"
                onClick={onGrantManually}
                size="sm"
              />
            )}
            {Object.keys(grantedServers).length > 0 && (
              <Button3
                title="Revoke all"
                onClick={() => setPendingRevoke("widget")}
                size="sm"
              />
            )}
          </div>
        </div>

        {pendingRevoke === "widget" && (
          <RevokeConfirmInline
            title={`Revoke all grants for ${widgetId}?`}
            body={`This will remove ${widgetSummary}. The widget will need to re-prompt for consent the next time it tries to use any of these.`}
            onCancel={() => setPendingRevoke(null)}
            onConfirm={() => {
              setPendingRevoke(null);
              onRevokeWidget && onRevokeWidget();
            }}
          />
        )}

        {!declared && !granted && (
          <span className={`${tx} ${muted}`}>
            This widget did not declare MCP permissions and the install-time
            scanner found nothing. Use Grant manually if you trust it.
          </span>
        )}

        {allServerNames.map((serverName) => {
          const decl = declaredServers[serverName] || {};
          const grant = grantedServers[serverName];
          const allStale = isServerEntirelyStale(decl, grant);
          return (
            <div
              key={serverName}
              data-testid={`grant-server-${serverName}`}
              className={`flex flex-col space-y-2 border-t pt-2 ${hairline}`}
            >
              <div className="flex flex-row items-center justify-between gap-2">
                <span className={`${lab} ${muted}`}>
                  {serverName}
                  {grant?._labels && grant._labels.length > 0 && (
                    <span className="ml-2 normal-case tracking-normal opacity-60">
                      ({grant._labels.join(", ")})
                    </span>
                  )}
                  {!grant && (
                    <span className="ml-2 text-amber-400 normal-case tracking-normal">
                      (declared, not granted)
                    </span>
                  )}
                </span>
                <div className="flex flex-row items-center gap-2">
                  {(decl.tools || []).length > 0 && onToggleAllForServer && (
                    <div className="flex flex-row items-center gap-2">
                      <span
                        className={`${tx} normal-case tracking-normal ${muted}`}
                      >
                        Allow all
                      </span>
                      <Switch
                        checked={
                          (decl.tools || []).length > 0 &&
                          (decl.tools || []).every((t) =>
                            (grant?.tools || []).includes(t),
                          )
                        }
                        onChange={(next) =>
                          onToggleAllForServer(widgetId, serverName, next)
                        }
                      />
                    </div>
                  )}
                  {grant && (
                    <Button3
                      title="Revoke server"
                      onClick={() =>
                        setPendingRevoke({ type: "server", serverName })
                      }
                      size="sm"
                    />
                  )}
                </div>
              </div>

              {pendingRevoke?.type === "server" &&
                pendingRevoke.serverName === serverName && (
                  <RevokeConfirmInline
                    title={`Revoke all ${serverName} grants?`}
                    body={`This will remove ${describeServerGrant(grant)} from this widget. Tool toggles you flipped off and any path entries will be wiped. Use the per-tool toggles or the trash icon next to a path if you only want to remove specific items.`}
                    onCancel={() => setPendingRevoke(null)}
                    onConfirm={() => {
                      setPendingRevoke(null);
                      onRevokeServer && onRevokeServer(serverName);
                    }}
                  />
                )}
              {allStale && (
                <div
                  className={`${tx} text-amber-400 border border-amber-400 rounded-lg px-2 py-1.5`}
                >
                  All grants on this server are no longer in the manifest — the
                  widget likely no longer uses this server. Consider revoking.
                </div>
              )}
              <ToolToggleList
                declaredTools={decl.tools || []}
                grantedTools={grant?.tools || []}
                serverName={serverName}
                hasAnyGrantOnServer={!!grant}
                onToggleTool={(srv, tool, next) =>
                  onToggleTool && onToggleTool(widgetId, srv, tool, next)
                }
              />
              <PermsList
                label="Read paths"
                declaredItems={decl.readPaths || []}
                grantedItems={grant?.readPaths || []}
                validatesStale={false}
                onDeleteItem={
                  onDeletePath
                    ? (p) => onDeletePath(widgetId, serverName, "readPaths", p)
                    : undefined
                }
              />
              <PermsList
                label="Write paths"
                declaredItems={decl.writePaths || []}
                grantedItems={grant?.writePaths || []}
                validatesStale={false}
                onDeleteItem={
                  onDeletePath
                    ? (p) => onDeletePath(widgetId, serverName, "writePaths", p)
                    : undefined
                }
              />
            </div>
          );
        })}

        {/* Phase 2 — fs domain grants. */}
        {granted?.domains?.fs &&
          ((granted.domains.fs.readPaths || []).length > 0 ||
            (granted.domains.fs.writePaths || []).length > 0) && (
            <div
              className={`flex flex-col space-y-2 border-t pt-2 ${hairline}`}
            >
              <span className={`${lab} ${muted}`}>filesystem</span>
              {Array.isArray(granted.domains.fs.actions) &&
                granted.domains.fs.actions.length > 0 && (
                  <PermsList
                    label="Actions"
                    declaredItems={[]}
                    grantedItems={granted.domains.fs.actions}
                    validatesStale={false}
                    onDeleteItem={
                      onDeleteDomainItem
                        ? (a) =>
                            onDeleteDomainItem(widgetId, "fs", "actions", a)
                        : undefined
                    }
                  />
                )}
              <PermsList
                label="Read filenames"
                declaredItems={[]}
                grantedItems={granted.domains.fs.readPaths || []}
                validatesStale={false}
                onDeleteItem={
                  onDeleteDomainItem
                    ? (p) => onDeleteDomainItem(widgetId, "fs", "readPaths", p)
                    : undefined
                }
              />
              <PermsList
                label="Write filenames"
                declaredItems={[]}
                grantedItems={granted.domains.fs.writePaths || []}
                validatesStale={false}
                onDeleteItem={
                  onDeleteDomainItem
                    ? (p) => onDeleteDomainItem(widgetId, "fs", "writePaths", p)
                    : undefined
                }
              />
            </div>
          )}

        {/* Phase 3 — network domain grants. */}
        {granted?.domains?.network &&
          (granted.domains.network.hosts || []).length > 0 && (
            <div
              className={`flex flex-col space-y-2 border-t pt-2 ${hairline}`}
            >
              <span className={`${lab} ${muted}`}>network</span>
              {Array.isArray(granted.domains.network.actions) &&
                granted.domains.network.actions.length > 0 && (
                  <PermsList
                    label="Actions"
                    declaredItems={[]}
                    grantedItems={granted.domains.network.actions}
                    validatesStale={false}
                    onDeleteItem={
                      onDeleteDomainItem
                        ? (a) =>
                            onDeleteDomainItem(
                              widgetId,
                              "network",
                              "actions",
                              a,
                            )
                        : undefined
                    }
                  />
                )}
              <PermsList
                label="Allowed hosts"
                declaredItems={[]}
                grantedItems={granted.domains.network.hosts || []}
                validatesStale={false}
                onDeleteItem={
                  onDeleteDomainItem
                    ? (h) => onDeleteDomainItem(widgetId, "network", "hosts", h)
                    : undefined
                }
              />
            </div>
          )}
      </div>
    </GrantRowVariant.Provider>
  );
};
