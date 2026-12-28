import { useContext, useCallback } from "react";
import { DashboardContext } from "../Context/DashboardContext";
import { WidgetContext } from "../Context/WidgetContext";
import { showListener } from "../utils/showListener";

/**
 * useWidgetEvents Hook
 *
 * Provides pub/sub event methods for inter-widget communication.
 * Replaces the prop-injected publishEvent/listen pattern from WidgetFactory.
 *
 * @returns {Object}
 *   - publishEvent(eventName, payload, { remember }) — publish an event.
 *     remember: true for what is true now ("this project is open"): a widget
 *     that starts listening later gets the last one, marked replay: true.
 *     Never for a command ("send this").
 *     show: true when a click opens something: if no widget on this page
 *     listens, the dashboard goes to the page with one that does.
 *   - listen(listeners, handlers) — register listener subscriptions
 *   - widgetEventNames — array of event names from widget config
 *   - listeners — current listener configuration from layout
 */
export const useWidgetEvents = () => {
  const dashboard = useContext(DashboardContext);
  const widgetContext = useContext(WidgetContext);

  if (!dashboard || !widgetContext) {
    throw new Error(
      "useWidgetEvents must be used within a Widget component. " +
        "Make sure your component is rendered inside <Widget> and within a DashboardWrapper.",
    );
  }

  const { pub: publisher } = dashboard;
  const {
    componentName,
    id,
    uuid,
    events,
    listeners: listenerConfig,
    dashboardId,
  } = widgetContext.widgetData || {};

  const publishEvent = useCallback(
    (eventName, payload, options) => {
      console.log("in publisher", {
        eventName,
        payload,
        publisher,
        componentName,
        id,
      });
      if (publisher && componentName && id != null) {
        const formattedName = `${componentName}[${id}].${eventName}`;
        console.log("publishing event", { formattedName, payload });
        // Stamp the dashboard so bots can tell copies of a dashboard apart.
        publisher.pub(formattedName, payload, {
          workspaceId: dashboardId,
          ...(options && options.remember === true ? { remember: true } : {}),
        });
        if (options && options.show === true)
          showListener(dashboardId, formattedName);
      }
    },
    [publisher, componentName, id, dashboardId],
  );

  const listen = useCallback(
    (listeners, handlers) => {
      if (publisher && uuid) {
        publisher.registerListeners(listeners, handlers, uuid, {
          workspaceId: dashboardId,
        });
      }
    },
    [publisher, uuid, dashboardId],
  );

  return {
    publishEvent,
    listen,
    widgetEventNames: events || [],
    listeners: listenerConfig || {},
  };
};
