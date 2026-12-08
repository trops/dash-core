import React from "react";
import { Button3 } from "@trops/dash-react";
import { useConfigTokens } from "./ConfigListRow";

/**
 * Dashboard settings' whole-dashboard lists (consolidation Phase 3P): one
 * widget is edited in the edit panel, so these show what's set across the
 * dashboard and hand a widget to the panel with "Edit in panel". (Listeners
 * are edited by event on their page in both modes since DASH-289; the
 * read-only ListenersMap is gone.)
 */

/**
 * The widgets that have notifications, each with what it can notify about
 * and "Edit in panel" (its switches are in the panel, and wait for Save).
 * @param {Array} widgets  { uuid, component, itemId, title, notifications }
 */
export const NotificationsList = ({ widgets = [], onEditInPanel }) => {
  const { muted, strong, hairline } = useConfigTokens();
  return (
    <div className="flex flex-col gap-3" data-testid="notifications-list">
      {widgets.length === 0 ? (
        <span className={`text-sm ${muted}`}>
          No widget on this dashboard sends notifications.
        </span>
      ) : (
        widgets.map((w) => (
          <div
            key={`${w.component}|${w.uuid || w.itemId}`}
            className={`flex flex-row items-center gap-3 border rounded-lg px-4 py-3 ${hairline}`}
          >
            <div className="flex flex-col flex-1 min-w-0">
              <span className={`text-sm font-medium ${strong}`}>{w.title}</span>
              <span className={`text-sm ${muted}`}>
                {(w.notifications || [])
                  .map((n) => n.displayName || n.key)
                  .join(" · ")}
              </span>
            </div>
            <Button3
              title="Edit in panel"
              size="sm"
              ariaLabel={`Edit ${w.title} in panel`}
              onClick={() =>
                onEditInPanel &&
                onEditInPanel({
                  uuid: w.uuid,
                  component: w.component,
                  itemId: w.itemId,
                  section: "notifications",
                })
              }
            />
          </div>
        ))
      )}
    </div>
  );
};
