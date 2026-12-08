import React from "react";
import { Button3, Caption, Card, ListRow } from "@trops/dash-react";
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
  const { muted, hairline } = useConfigTokens();
  if (widgets.length === 0) {
    return (
      <span className={`text-sm ${muted}`} data-testid="notifications-list">
        No widget on this dashboard sends notifications.
      </span>
    );
  }
  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-hidden"
      testId="notifications-list"
    >
      {widgets.map((w, i) => (
        <ListRow
          key={`${w.component}|${w.uuid || w.itemId}`}
          className={`rounded-none px-3.5 ${i ? `border-t ${hairline}` : ""}`}
          title={w.title}
          meta={
            <Caption>
              {(w.notifications || [])
                .map((n) => n.displayName || n.key)
                .join(" · ")}
            </Caption>
          }
          control={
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
          }
        />
      ))}
    </Card>
  );
};
