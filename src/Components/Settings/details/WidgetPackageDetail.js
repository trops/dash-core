/**
 * WidgetPackageDetail
 *
 * Settings › Privacy & Security, a package picked (DASH-305: flat): every
 * widget in it with its grants, and:
 *   - "Revoke all in package" — revokes every sibling widget's grants,
 *     after asking.
 *   - per-widget "Revoke all" / "Grant manually" (via WidgetGrantRow).
 *   - per-server "Revoke server" (via WidgetGrantRow).
 *
 * Doesn't fetch anything itself; the parent passes the loaded
 * packageGroup and the actions.
 */
import React, { useState } from "react";
import { Button3, ConfirmationModal } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { WidgetGrantRow } from "../sections/WidgetGrantRow";
import { PlacedWidgetGrants } from "./PlacedWidgetGrants";
import { SettingsSection } from "../AppSettingsPage";

export const WidgetPackageDetail = ({
  packageGroup,
  onRevokeWidget,
  onRevokeServer,
  onGrantManually,
  onRevokePackage,
  onToggleTool,
  onToggleAllForServer,
  onDeletePath,
  onDeleteDomainItem,
  workspaces = [],
}) => {
  const { muted, hairline } = useConfigTokens();
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  if (!packageGroup) return null;

  const { displayName, widgets, grantCount, hasAnyGrant } = packageGroup;

  return (
    <>
      <div className="flex flex-row items-start justify-between gap-4 pb-4">
        <div className="flex flex-col gap-0.5 min-w-0">
          <h1 className="text-xl font-semibold break-all">{displayName}</h1>
          <span className={`text-sm ${muted}`}>
            {widgets.length} widget{widgets.length === 1 ? "" : "s"} installed
            {hasAnyGrant ? ` · ${grantCount} with grants` : " · no grants"}
          </span>
        </div>
        {hasAnyGrant ? (
          <Button3
            title="Revoke all in package"
            danger
            onClick={() => setConfirmRevokeAll(true)}
          />
        ) : null}
      </div>

      <SettingsSection title="Widgets" testId="package-widgets">
        <div className="flex flex-col">
          {widgets.map((row) => (
            <div
              key={row.widgetId}
              className={`flex flex-col gap-2 border-b last:border-b-0 ${hairline}`}
            >
              <WidgetGrantRow
                variant="page"
                widgetId={row.widgetId}
                declared={row.declared}
                granted={row.granted}
                hasManifest={row.hasManifest}
                grantOrigin={row.grantOrigin}
                onRevokeWidget={() => onRevokeWidget(row.widgetId)}
                onRevokeServer={(serverName) =>
                  onRevokeServer(row.widgetId, serverName)
                }
                onGrantManually={() => onGrantManually(row.widgetId)}
                onToggleTool={onToggleTool}
                onToggleAllForServer={onToggleAllForServer}
                onDeletePath={onDeletePath}
                onDeleteDomainItem={onDeleteDomainItem}
              />
              {/* Placed widgets of this type with their own grant (DASH-46). */}
              <PlacedWidgetGrants
                instances={row.instances}
                workspaces={workspaces}
                onRevoke={(key) => onRevokeWidget(key)}
              />
            </div>
          ))}
        </div>
      </SettingsSection>

      {confirmRevokeAll ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirmRevokeAll(false)}
          title={`Revoke grants in ${displayName}?`}
          message={`Revoke grants for all ${grantCount} widget${
            grantCount === 1 ? "" : "s"
          } in ${displayName}? This cannot be undone — affected widgets will re-prompt next time they call a gated API.`}
          confirmLabel="Revoke all"
          variant="danger"
          onConfirm={() => {
            setConfirmRevokeAll(false);
            if (onRevokePackage) onRevokePackage(packageGroup);
          }}
          onCancel={() => setConfirmRevokeAll(false)}
        />
      ) : null}
    </>
  );
};
