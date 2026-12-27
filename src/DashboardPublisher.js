/**
 * DashboardPublisher
 * - Pub/Sub for the Dashboard
 */
import { isObject } from "@trops/dash-react";

const event = {
  list: new Map(),

  //  Map(1) { '<widget-UUID>' => { 'CustomSearchbar[10].searchQueryChanged': [] } }

  /**
   * on
   *
   * Register a unique event to a unique widget
   * Widgets can ONLY listen to an event ONCE, you cannot have
   * multiple handlers in the same widget.
   *
   * @param {string} eventType the unique event type for a widget
   * @param {*} eventAction the handler for the event type
   * @param {*} uuid the UUID of the widget listening
   * @returns
   */
  on(eventType, eventAction, uuid = null) {
    this.list.has(eventType) || this.list.set(eventType, []);
    // this.list.has(uuid) || this.list.set(uuid, {});
    if (this.list.get(eventType)) {
      // this is key:value pair mapping
      // each key is a widget UUID
      let currentActionsForEvent = this.list.get(eventType);

      // lets check to see if the UUID is available for the event type...
      let hasEvent = false;
      currentActionsForEvent.forEach((e, index) => {
        if (e.uuid === uuid) {
          hasEvent = index;
        }
      });

      // if we have a match at the index, lets remove it
      // and replace with the new one
      if (hasEvent !== false) currentActionsForEvent.splice(hasEvent, 1);

      // if (hasEvent === false) {
      const eventObject = {
        uuid: uuid,
        action: eventAction,
      };
      currentActionsForEvent.push(eventObject);
      this.list.set(eventType, currentActionsForEvent);
      // }
    }
    return this;
  },

  // publish events...
  /**
   * Every handler a widget registered, on every event (DASH-262). A widget
   * that unmounts — a dashboard switched, a save remounting it, a remix
   * swapping its copy — left its handlers (and the closures holding its
   * whole component) here for as long as Dash ran.
   */
  offWidget(uuid) {
    if (uuid == null) return this;
    for (const [eventType, subscribers] of this.list) {
      const kept = subscribers.filter((s) => s.uuid !== uuid);
      if (kept.length) this.list.set(eventType, kept);
      else this.list.delete(eventType);
    }
    return this;
  },

  emit(eventType, ...args) {
    const subscriptionsToEvent = this.list.get(eventType);
    if (subscriptionsToEvent && subscriptionsToEvent.length > 0) {
      subscriptionsToEvent.forEach((subscriber) => {
        console.log("calling handler ", subscriber["uuid"], args, subscriber);
        const objectToSend = {
          message: args[0],
          event: eventType,
          uuid: subscriber["uuid"],
        };
        console.log("SEND ", objectToSend);
        if ("action" in subscriber && subscriber.action !== undefined) {
          subscriber["action"]({ ...objectToSend });
        }
      });
    }
  },

  clear() {
    this.list = new Map();
  },
};

let ipcBridgeListener = null;
const monitorCallbacks = new Set();

// Cache of last-seen event payloads by eventType. Used to replay the most
// recent value to late subscribers in popout windows — so a widget rendered
// in a popout can hydrate from current state without requiring the event to
// re-fire. Populated on-demand by enableIpcBridge({ replay: true }) and kept
// current via pub() and the broadcast listener.
const lastEventCache = new Map();
// Replay is opt-in per window to avoid resurrecting stale or command-style
// events when the main dashboard is reopened. Popout windows set this true;
// the main window leaves it false.
let replayEnabled = false;

// A bot's results (`bot:<ref>[<botId>].result.<name>`, team-dashboards
// TD-002) are state, not commands: every window replays the latest saved one
// to a widget that subscribes, so a dashboard opened after the bot ran still
// shows it. A bot's last finished answer (`….completed`, TD-009) replays the
// same way to a widget showing its answers. When each one last arrived live,
// so a fetch that resolves late never overwrites a newer live one.
const BOT_RESULT_EVENT =
  /^bot:.+\]\.(result\.[A-Za-z][A-Za-z0-9_]*|completed)$/;
const resultSeenAt = new Map();

// Events their sender marked as worth keeping (layout-builder-hybrid US-013
// AC13): "this project is open", not "send this". The latest of each, per
// dashboard (copies of a dashboard reuse widget ids), for a widget that
// starts listening later, such as one just swapped in.
const remembered = new Map();
let rememberedCount = 0;
// uuid -> (event key -> the last remembered one that widget has had).
const rememberedHad = new Map();

const hasDashboard = (id) => id != null && id !== "";
const rememberKey = (workspaceId, eventType) => `${workspaceId}|${eventType}`;

function markHad(uuid, key, seq) {
  if (!rememberedHad.has(uuid)) rememberedHad.set(uuid, new Map());
  rememberedHad.get(uuid).set(key, seq);
}

function noteRemembered(eventType, content, meta) {
  const workspaceId = meta && meta.workspaceId;
  if (!hasDashboard(workspaceId)) return;
  const key = rememberKey(workspaceId, eventType);
  if (!meta.remember) {
    // The newest one isn't to be kept, so an older one is out of date.
    remembered.delete(key);
    return;
  }
  rememberedCount += 1;
  remembered.set(key, { content, seq: rememberedCount });
  // Whoever is listening gets it live.
  (event.list.get(eventType) || []).forEach((s) =>
    markHad(s.uuid, key, rememberedCount),
  );
}

function replayRemembered(eventType, action, uuid, workspaceId) {
  const key = rememberKey(workspaceId, eventType);
  // Deferred, so the caller finishes wiring up before its handler runs.
  setTimeout(() => {
    const last = remembered.get(key);
    if (!last || !isSubscribed(eventType, action, uuid)) return;
    if (rememberedHad.get(uuid)?.get(key) === last.seq) return;
    markHad(uuid, key, last.seq);
    try {
      action({ message: last.content, event: eventType, uuid, replay: true });
    } catch (_) {
      // Replay must not break subscription
    }
  }, 0);
}

function noteLiveResult(eventType) {
  if (BOT_RESULT_EVENT.test(eventType)) resultSeenAt.set(eventType, Date.now());
}

function isSubscribed(eventType, action, uuid) {
  return (event.list.get(eventType) || []).some(
    (s) => s.uuid === uuid && s.action === action,
  );
}

// A bot's last answer replays once per widget and event in this window
// (TD-009): a widget's listen effect re-subscribes as it re-renders, and a
// widget that acts on an answer shouldn't act again each time.
const answersReplayed = new Set();
const BOT_ANSWER_EVENT = /\]\.completed$/;

function replayLatestResult(eventType, action, uuid) {
  const getLatestResult = window.mainApi?.bots?.getLatestResult;
  if (typeof getLatestResult !== "function") return;
  const onceKey = BOT_ANSWER_EVENT.test(eventType)
    ? `${uuid}|${eventType}`
    : null;
  if (onceKey && answersReplayed.has(onceKey)) return;
  const subscribedAt = Date.now();
  Promise.resolve()
    .then(() => getLatestResult(eventType))
    .then((content) => {
      if (!content) return;
      if ((resultSeenAt.get(eventType) || 0) >= subscribedAt) return;
      if (!isSubscribed(eventType, action, uuid)) return;
      if (onceKey) {
        if (answersReplayed.has(onceKey)) return;
        answersReplayed.add(onceKey);
      }
      action({ message: content, event: eventType, uuid, replay: true });
    })
    .catch(() => {
      // No saved result to show — the widget waits for the next live one.
    });
}

export const DashboardPublisher = {
  // meta.workspaceId — the listening widget's dashboard, for the events its
  // senders asked to remember.
  sub: (eventType, action, uuid, meta = null) => {
    event.on(eventType, action, uuid);

    // Replay last known payload to this subscriber so popouts can hydrate
    // from current state without needing the event to re-fire. Only active
    // in windows that opted in via enableIpcBridge({ replay: true }).
    if (
      replayEnabled &&
      lastEventCache.has(eventType) &&
      typeof action === "function"
    ) {
      const cached = lastEventCache.get(eventType);
      // Defer so the caller finishes wiring up before the handler runs.
      setTimeout(() => {
        try {
          action({
            message: cached.content,
            event: eventType,
            uuid,
            replay: true,
          });
        } catch (_) {
          // Replay must not break subscription
        }
      }, 0);
    } else if (
      typeof action === "function" &&
      BOT_RESULT_EVENT.test(eventType)
    ) {
      replayLatestResult(eventType, action, uuid);
    } else if (
      typeof action === "function" &&
      uuid != null &&
      hasDashboard(meta && meta.workspaceId)
    ) {
      replayRemembered(eventType, action, uuid, meta.workspaceId);
    }
  },
  // meta.workspaceId — the publishing widget's dashboard. Forwarded over IPC
  // so bots subscribed to one dashboard's widget ignore copies of it.
  // meta.remember — give this one to widgets that start listening later.
  pub: (eventType, content, meta = null) => {
    lastEventCache.set(eventType, { content, timestamp: Date.now() });
    noteLiveResult(eventType);
    noteRemembered(eventType, content, meta);
    event.emit(eventType, content);

    // Notify monitor callbacks (debugger)
    if (monitorCallbacks.size > 0) {
      const subscriberCount = (event.list.get(eventType) || []).length;
      const monitorData = {
        eventType,
        content,
        timestamp: Date.now(),
        subscriberCount,
      };
      monitorCallbacks.forEach((cb) => {
        try {
          cb(monitorData);
        } catch (_) {
          // Monitor callbacks must not break event delivery
        }
      });
    }

    // Forward to other windows via IPC bridge
    if (window.mainApi?.widgetEvent) {
      const workspaceId = meta && meta.workspaceId;
      if (workspaceId != null && workspaceId !== "") {
        window.mainApi.widgetEvent.publish(eventType, content, {
          workspaceId: String(workspaceId),
        });
      } else {
        window.mainApi.widgetEvent.publish(eventType, content);
      }
    }
  },

  onMonitor: (callback) => {
    monitorCallbacks.add(callback);
    return () => monitorCallbacks.delete(callback);
  },

  enableIpcBridge: (options = {}) => {
    if (ipcBridgeListener) return;
    if (!window.mainApi?.on) return;

    const { replay = false } = options;
    replayEnabled = replay;

    ipcBridgeListener = (_e, message) => {
      if (message && message.eventType) noteLiveResult(message.eventType);
      // Another window sent a newer one: a remembered one follows it.
      if (message && hasDashboard(message.workspaceId)) {
        noteRemembered(message.eventType, message.content, {
          workspaceId: message.workspaceId,
          remember: remembered.has(
            rememberKey(message.workspaceId, message.eventType),
          ),
        });
      }
      if (replayEnabled && message && message.eventType) {
        lastEventCache.set(message.eventType, {
          content: message.content,
          timestamp: Date.now(),
        });
      }
      event.emit(message.eventType, message.content);
    };
    window.mainApi.on("widget-event:broadcast", ipcBridgeListener);

    // Hydrate this window's cache from the main-process cache so that
    // widgets mounted in a fresh window (popout) can replay events that
    // fired before this window existed. Only for windows that opted in.
    if (replayEnabled && window.mainApi?.widgetEvent?.getLastEvents) {
      window.mainApi.widgetEvent
        .getLastEvents()
        .then((events) => {
          if (events && typeof events === "object") {
            for (const [eventType, entry] of Object.entries(events)) {
              const existing = lastEventCache.get(eventType);
              if (!existing || existing.timestamp < (entry.timestamp || 0)) {
                lastEventCache.set(eventType, entry);
              }
            }
          }
        })
        .catch(() => {});
    }
  },

  disableIpcBridge: () => {
    if (!ipcBridgeListener) return;
    if (window.mainApi?.removeListener) {
      window.mainApi.removeListener(
        "widget-event:broadcast",
        ipcBridgeListener,
      );
    }
    ipcBridgeListener = null;
    replayEnabled = false;
  },

  listeners: () => event.list,

  registerListeners: (listeners, handlerMap, uuid, meta = null) => {
    if (listeners !== undefined) {
      if (isObject(listeners) === true) {
        Object.keys(listeners).forEach((handlerKey) => {
          if (handlerKey in listeners) {
            const events = listeners[handlerKey];
            if (!Array.isArray(events)) return;
            events.forEach((event) => {
              // subscribe our listeners
              DashboardPublisher.sub(event, handlerMap[handlerKey], uuid, meta);
            });
          }
        });
      }
    }
  },

  /** A widget unmounted: its handlers go (DASH-262). */
  unsubWidget: (uuid) => {
    event.offWidget(uuid);
    rememberedHad.delete(uuid);
  },

  removeAllListeners: () => {
    // we want to begin fresh when we switch workspaces...
    // event = new Map();
    //event.clear();
  },

  clearAllMessage: () => {
    event.emit("clearAllMessage");
  },
};
