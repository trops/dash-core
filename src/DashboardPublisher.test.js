/**
 * DashboardPublisher.test.js
 *
 * Tests for the core pub/sub event system that powers inter-widget communication.
 * Covers: subscribe, publish, listener dedup, multi-subscriber, registerListeners,
 * cross-provider isolation, and payload shape.
 */

import { DashboardPublisher } from "./DashboardPublisher";

// Silence console.log output from DashboardPublisher internals
beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  // Clear all listeners between tests
  DashboardPublisher.listeners().clear();
  // Stub window.mainApi so pub() doesn't throw
  delete window.mainApi;
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("DashboardPublisher — basic pub/sub", () => {
  test("sub registers a handler and pub delivers the payload", () => {
    const handler = jest.fn();
    const uuid = "widget-aaa";
    const eventType = "SlackListChannels[1].channelSelected";

    DashboardPublisher.sub(eventType, handler, uuid);
    DashboardPublisher.pub(eventType, {
      id: "C123",
      name: "#general",
    });

    expect(handler).toHaveBeenCalledTimes(1);
    const call = handler.mock.calls[0][0];
    expect(call.message).toEqual({ id: "C123", name: "#general" });
    expect(call.event).toBe(eventType);
    expect(call.uuid).toBe(uuid);
  });

  test("pub with no subscribers does not throw", () => {
    expect(() => {
      DashboardPublisher.pub("NoWidget[99].noEvent", { id: "x" });
    }).not.toThrow();
  });

  test("multiple subscribers receive the same event", () => {
    const handlerA = jest.fn();
    const handlerB = jest.fn();
    const eventType = "GDriveFileList[2].fileSelected";

    DashboardPublisher.sub(eventType, handlerA, "widget-aaa");
    DashboardPublisher.sub(eventType, handlerB, "widget-bbb");

    DashboardPublisher.pub(eventType, { id: "file-1", name: "doc.pdf" });

    expect(handlerA).toHaveBeenCalledTimes(1);
    expect(handlerB).toHaveBeenCalledTimes(1);
  });

  test("duplicate sub from same uuid replaces (not duplicates) handler", () => {
    const handler1 = jest.fn();
    const handler2 = jest.fn();
    const uuid = "widget-aaa";
    const eventType = "GmailInbox[3].emailSelected";

    DashboardPublisher.sub(eventType, handler1, uuid);
    DashboardPublisher.sub(eventType, handler2, uuid);

    DashboardPublisher.pub(eventType, { id: "msg-1" });

    // Only the latest handler should fire
    expect(handler1).not.toHaveBeenCalled();
    expect(handler2).toHaveBeenCalledTimes(1);

    // Only one entry for this uuid
    const entries = DashboardPublisher.listeners().get(eventType);
    expect(entries.length).toBe(1);
  });
});

describe("DashboardPublisher — registerListeners", () => {
  test("registers listeners from a handler map and listener config", () => {
    const handler = jest.fn();
    const uuid = "widget-ccc";
    const listeners = {
      handleChannelSelected: ["SlackListChannels[1].channelSelected"],
    };
    const handlerMap = { handleChannelSelected: handler };

    DashboardPublisher.registerListeners(listeners, handlerMap, uuid);
    DashboardPublisher.pub("SlackListChannels[1].channelSelected", {
      id: "C456",
      name: "#random",
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].message.id).toBe("C456");
  });

  test("registers multiple events for a single handler", () => {
    const handler = jest.fn();
    const uuid = "widget-ddd";
    const listeners = {
      handleEmail: ["GmailInbox[3].emailSelected", "GmailSearch[4].emailFound"],
    };

    DashboardPublisher.registerListeners(
      listeners,
      { handleEmail: handler },
      uuid,
    );

    DashboardPublisher.pub("GmailInbox[3].emailSelected", {
      id: "msg-1",
    });
    DashboardPublisher.pub("GmailSearch[4].emailFound", {
      id: "msg-2",
    });

    expect(handler).toHaveBeenCalledTimes(2);
  });

  test("handles undefined listeners gracefully", () => {
    expect(() => {
      DashboardPublisher.registerListeners(undefined, {}, "uuid");
    }).not.toThrow();
  });

  test("handles non-object listeners gracefully", () => {
    expect(() => {
      DashboardPublisher.registerListeners("not-object", {}, "uuid");
    }).not.toThrow();
  });

  test("does not throw when listener value is an object instead of array", () => {
    expect(() => {
      DashboardPublisher.registerListeners(
        { customEvent: { EventSenderWidget: "customEvent" } },
        { customEvent: jest.fn() },
        "uuid",
      );
    }).not.toThrow();
  });

  test("does not throw when listener value is a string instead of array", () => {
    expect(() => {
      DashboardPublisher.registerListeners(
        { customEvent: "EventSenderWidget[11].customEvent" },
        { customEvent: jest.fn() },
        "uuid",
      );
    }).not.toThrow();
  });

  test("registers only valid array entries when mixed with invalid ones", () => {
    const validHandler = jest.fn();
    const invalidHandler = jest.fn();
    const uuid = "widget-mixed";

    DashboardPublisher.registerListeners(
      {
        validKey: ["EventSenderWidget[11].customEvent"],
        invalidKey: { EventSenderWidget: "customEvent" },
      },
      { validKey: validHandler, invalidKey: invalidHandler },
      uuid,
    );

    DashboardPublisher.pub("EventSenderWidget[11].customEvent", {
      data: "test",
    });

    expect(validHandler).toHaveBeenCalledTimes(1);
    expect(invalidHandler).not.toHaveBeenCalled();
  });
});

describe("DashboardPublisher — payload shape", () => {
  test("payload arrives with { message, event, uuid } wrapper", () => {
    const handler = jest.fn();
    const eventType = "GCalUpcoming[5].eventSelected";

    DashboardPublisher.sub(eventType, handler, "widget-eee");
    DashboardPublisher.pub(eventType, {
      id: "evt-1",
      name: "Team Standup",
      startTime: "2026-03-19T10:00:00Z",
    });

    const received = handler.mock.calls[0][0];
    expect(received).toHaveProperty("message");
    expect(received).toHaveProperty("event", eventType);
    expect(received).toHaveProperty("uuid", "widget-eee");
    expect(received.message).toEqual({
      id: "evt-1",
      name: "Team Standup",
      startTime: "2026-03-19T10:00:00Z",
    });
  });

  test("payload with minimal { id, name } shape is delivered intact", () => {
    const handler = jest.fn();
    const eventType = "GitHubRepoList[6].repoSelected";

    DashboardPublisher.sub(eventType, handler, "widget-fff");
    DashboardPublisher.pub(eventType, { id: "repo-1", name: "dash-core" });

    expect(handler.mock.calls[0][0].message).toEqual({
      id: "repo-1",
      name: "dash-core",
    });
  });
});

describe("DashboardPublisher — cross-provider event isolation", () => {
  test("Slack events do not trigger Gmail handlers", () => {
    const slackHandler = jest.fn();
    const gmailHandler = jest.fn();

    DashboardPublisher.sub(
      "SlackListChannels[1].channelSelected",
      slackHandler,
      "slack-widget",
    );
    DashboardPublisher.sub(
      "GmailInbox[3].emailSelected",
      gmailHandler,
      "gmail-widget",
    );

    DashboardPublisher.pub("SlackListChannels[1].channelSelected", {
      id: "C123",
      name: "#general",
    });

    expect(slackHandler).toHaveBeenCalledTimes(1);
    expect(gmailHandler).not.toHaveBeenCalled();
  });

  test("GitHub events do not trigger Google Calendar handlers", () => {
    const githubHandler = jest.fn();
    const gcalHandler = jest.fn();

    DashboardPublisher.sub(
      "GitHubRepoList[6].repoSelected",
      githubHandler,
      "gh-widget",
    );
    DashboardPublisher.sub(
      "GCalUpcoming[5].eventSelected",
      gcalHandler,
      "gcal-widget",
    );

    DashboardPublisher.pub("GitHubRepoList[6].repoSelected", {
      id: "repo-1",
    });

    expect(githubHandler).toHaveBeenCalledTimes(1);
    expect(gcalHandler).not.toHaveBeenCalled();
  });

  test("Google Drive events do not trigger Slack handlers", () => {
    const driveHandler = jest.fn();
    const slackHandler = jest.fn();

    DashboardPublisher.sub(
      "GDriveFileList[2].fileSelected",
      driveHandler,
      "drive-widget",
    );
    DashboardPublisher.sub(
      "SlackChannelMessages[10].messageSelected",
      slackHandler,
      "slack-widget",
    );

    DashboardPublisher.pub("GDriveFileList[2].fileSelected", {
      id: "file-1",
    });

    expect(driveHandler).toHaveBeenCalledTimes(1);
    expect(slackHandler).not.toHaveBeenCalled();
  });
});

describe("DashboardPublisher — multiple instances of same widget type", () => {
  test("two instances of the same widget type can subscribe independently", () => {
    const handler1 = jest.fn();
    const handler2 = jest.fn();

    // Instance 1 subscribes to instance 1's events
    DashboardPublisher.sub(
      "SlackListChannels[1].channelSelected",
      handler1,
      "instance-1",
    );
    // Instance 2 subscribes to instance 2's events
    DashboardPublisher.sub(
      "SlackListChannels[2].channelSelected",
      handler2,
      "instance-2",
    );

    DashboardPublisher.pub("SlackListChannels[1].channelSelected", {
      id: "C1",
    });

    expect(handler1).toHaveBeenCalledTimes(1);
    expect(handler2).not.toHaveBeenCalled();
  });

  test("two instances subscribing to the same event both receive it", () => {
    const handler1 = jest.fn();
    const handler2 = jest.fn();

    // Both instances listen to the same source event
    DashboardPublisher.sub(
      "GitHubRepoList[6].repoSelected",
      handler1,
      "issue-list-a",
    );
    DashboardPublisher.sub(
      "GitHubRepoList[6].repoSelected",
      handler2,
      "pr-list-b",
    );

    DashboardPublisher.pub("GitHubRepoList[6].repoSelected", {
      id: "repo-1",
      name: "dash-core",
    });

    expect(handler1).toHaveBeenCalledTimes(1);
    expect(handler2).toHaveBeenCalledTimes(1);
  });
});

describe("DashboardPublisher — IPC bridge", () => {
  test("enableIpcBridge does not throw when mainApi is absent", () => {
    expect(() => DashboardPublisher.enableIpcBridge()).not.toThrow();
  });

  test("disableIpcBridge does not throw when no listener registered", () => {
    expect(() => DashboardPublisher.disableIpcBridge()).not.toThrow();
  });

  test("pub forwards to mainApi.widgetEvent.publish when available", () => {
    const publishSpy = jest.fn();
    window.mainApi = { widgetEvent: { publish: publishSpy } };

    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "1" });

    expect(publishSpy).toHaveBeenCalledWith("TestWidget[1].testEvent", {
      id: "1",
    });
  });

  test("pub forwards the publishing dashboard (workspaceId) over IPC", () => {
    const publishSpy = jest.fn();
    window.mainApi = { widgetEvent: { publish: publishSpy } };

    DashboardPublisher.pub(
      "TestWidget[1].testEvent",
      { id: "1" },
      {
        workspaceId: 7,
      },
    );

    expect(publishSpy).toHaveBeenCalledWith(
      "TestWidget[1].testEvent",
      { id: "1" },
      { workspaceId: "7" },
    );
  });
});

describe("DashboardPublisher — monitor callbacks", () => {
  test("onMonitor callback is called when pub fires", () => {
    const monitor = jest.fn();
    const unsub = DashboardPublisher.onMonitor(monitor);

    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "1" });

    expect(monitor).toHaveBeenCalledTimes(1);
    const data = monitor.mock.calls[0][0];
    expect(data.eventType).toBe("TestWidget[1].testEvent");
    expect(data.content).toEqual({ id: "1" });
    expect(typeof data.timestamp).toBe("number");
    expect(typeof data.subscriberCount).toBe("number");

    unsub();
  });

  test("unsubscribe stops monitor callbacks", () => {
    const monitor = jest.fn();
    const unsub = DashboardPublisher.onMonitor(monitor);

    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "1" });
    expect(monitor).toHaveBeenCalledTimes(1);

    unsub();

    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "2" });
    expect(monitor).toHaveBeenCalledTimes(1);
  });

  test("monitor receives correct subscriber count", () => {
    const monitor = jest.fn();
    const unsub = DashboardPublisher.onMonitor(monitor);

    // Wire two subscribers
    DashboardPublisher.sub("TestWidget[1].testEvent", jest.fn(), "widget-aaa");
    DashboardPublisher.sub("TestWidget[1].testEvent", jest.fn(), "widget-bbb");

    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "1" });

    expect(monitor.mock.calls[0][0].subscriberCount).toBe(2);

    unsub();
  });

  test("multiple monitor callbacks all fire", () => {
    const monitor1 = jest.fn();
    const monitor2 = jest.fn();
    const unsub1 = DashboardPublisher.onMonitor(monitor1);
    const unsub2 = DashboardPublisher.onMonitor(monitor2);

    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "1" });

    expect(monitor1).toHaveBeenCalledTimes(1);
    expect(monitor2).toHaveBeenCalledTimes(1);

    unsub1();
    unsub2();
  });

  test("throwing monitor callback does not break event delivery", () => {
    const badMonitor = jest.fn(() => {
      throw new Error("Monitor error");
    });
    const handler = jest.fn();
    const unsub = DashboardPublisher.onMonitor(badMonitor);

    DashboardPublisher.sub("TestWidget[1].testEvent", handler, "widget-aaa");
    DashboardPublisher.pub("TestWidget[1].testEvent", { id: "1" });

    // Event delivery still works despite monitor error
    expect(handler).toHaveBeenCalledTimes(1);
    expect(badMonitor).toHaveBeenCalledTimes(1);

    unsub();
  });
});

describe("DashboardPublisher — latest bot results (team-dashboards TD-002)", () => {
  const RESULT = "bot:local/triage[bot_a].result.importantEmails";
  const saved = { name: "importantEmails", items: [{ title: "a" }] };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  afterEach(() => DashboardPublisher.disableIpcBridge());

  test("a widget subscribing to a result gets the saved latest one", async () => {
    const getLatestResult = jest.fn().mockResolvedValue(saved);
    window.mainApi = { bots: { getLatestResult } };
    const handler = jest.fn();

    DashboardPublisher.sub(RESULT, handler, "w1");
    await flush();

    expect(getLatestResult).toHaveBeenCalledWith(RESULT);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0]).toEqual({
      message: saved,
      event: RESULT,
      uuid: "w1",
      replay: true,
    });
  });

  test("nothing is replayed when there is no saved result", async () => {
    window.mainApi = {
      bots: { getLatestResult: jest.fn().mockResolvedValue(null) },
    };
    const handler = jest.fn();
    DashboardPublisher.sub(RESULT, handler, "w1");
    await flush();
    expect(handler).not.toHaveBeenCalled();
  });

  test("a widget showing a bot's answers gets its last one (TD-009)", async () => {
    const COMPLETED = "bot:local/triage[bot_a].completed";
    const answer = { botId: "bot_a", output: "- Oat milk" };
    const getLatestResult = jest.fn().mockResolvedValue(answer);
    window.mainApi = { bots: { getLatestResult } };
    const handler = jest.fn();
    DashboardPublisher.sub(COMPLETED, handler, "w1");
    await flush();
    expect(getLatestResult).toHaveBeenCalledWith(COMPLETED);
    expect(handler.mock.calls[0][0]).toEqual({
      message: answer,
      event: COMPLETED,
      uuid: "w1",
      replay: true,
    });
  });

  test("a bot's last answer replays once per widget, however often it re-subscribes", async () => {
    const COMPLETED = "bot:local/once[bot_once].completed";
    const getLatestResult = jest.fn().mockResolvedValue({ output: "x" });
    window.mainApi = { bots: { getLatestResult } };
    const first = jest.fn();
    DashboardPublisher.sub(COMPLETED, first, "w-once");
    await flush();
    const again = jest.fn();
    DashboardPublisher.sub(COMPLETED, again, "w-once");
    await flush();
    expect(first).toHaveBeenCalledTimes(1);
    expect(again).not.toHaveBeenCalled();
    // Another widget still gets it.
    const other = jest.fn();
    DashboardPublisher.sub(COMPLETED, other, "w-other");
    await flush();
    expect(other).toHaveBeenCalledTimes(1);
  });

  test("other events are never fetched", async () => {
    const getLatestResult = jest.fn().mockResolvedValue(saved);
    window.mainApi = { bots: { getLatestResult } };
    DashboardPublisher.sub("bot:local/triage[bot_a].failed", jest.fn(), "w1");
    DashboardPublisher.sub(
      "bot:local/triage[bot_a].tool.gmail.search",
      jest.fn(),
      "w1",
    );
    DashboardPublisher.sub("Widget[1].clicked", jest.fn(), "w2");
    await flush();
    expect(getLatestResult).not.toHaveBeenCalled();
  });

  test("a live result that arrives first wins over the saved one", async () => {
    let resolve;
    const getLatestResult = jest.fn(() => new Promise((r) => (resolve = r)));
    let broadcast;
    window.mainApi = {
      bots: { getLatestResult },
      on: (_channel, fn) => (broadcast = fn),
      removeListener: jest.fn(),
    };
    DashboardPublisher.enableIpcBridge();
    const handler = jest.fn();
    DashboardPublisher.sub(RESULT, handler, "w1");
    await flush();

    const live = { name: "importantEmails", items: [] };
    broadcast(null, { eventType: RESULT, content: live });
    resolve(saved);
    await flush();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].message).toEqual(live);
  });

  test("a widget that unsubscribed before the fetch returns gets nothing", async () => {
    let resolve;
    window.mainApi = {
      bots: { getLatestResult: () => new Promise((r) => (resolve = r)) },
    };
    const handler = jest.fn();
    DashboardPublisher.sub(RESULT, handler, "w1");
    await flush();
    DashboardPublisher.listeners().clear();
    resolve(saved);
    await flush();
    expect(handler).not.toHaveBeenCalled();
  });

  test("a failed fetch is ignored", async () => {
    window.mainApi = {
      bots: { getLatestResult: jest.fn().mockRejectedValue(new Error("x")) },
    };
    const handler = jest.fn();
    expect(() => DashboardPublisher.sub(RESULT, handler, "w1")).not.toThrow();
    await flush();
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("a widget's handlers go when it unmounts (DASH-262)", () => {
  test("unsubWidget removes that widget's handlers from every event", () => {
    const a = jest.fn();
    const b = jest.fn();
    DashboardPublisher.sub("Clock[1].tick", a, "w-a");
    DashboardPublisher.sub("Clock[1].tick", b, "w-b");
    DashboardPublisher.sub("Clock[1].tock", a, "w-a");
    DashboardPublisher.unsubWidget("w-a");
    const list = DashboardPublisher.listeners();
    expect((list.get("Clock[1].tick") || []).map((s) => s.uuid)).toEqual([
      "w-b",
    ]);
    expect(list.has("Clock[1].tock")).toBe(false);
    DashboardPublisher.unsubWidget("w-b");
  });
});

describe("events their sender asks to remember (layout-builder-hybrid US-013 AC13)", () => {
  const EVENT = "Projects[1].projectOpened";
  const KEEP = { workspaceId: 7, remember: true };
  const here = { workspaceId: 7 };
  const listen = (handler, uuid, meta = here) =>
    DashboardPublisher.registerListeners(
      { onProjectOpened: [EVENT] },
      { onProjectOpened: handler },
      uuid,
      meta,
    );
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    ["r-a", "r-b"].forEach(DashboardPublisher.unsubWidget);
    // An ordinary event drops the remembered one.
    DashboardPublisher.pub(EVENT, null, { workspaceId: 7 });
    DashboardPublisher.pub(EVENT, null, { workspaceId: 8 });
    jest.useRealTimers();
  });

  test("a widget that listens later gets the last one, marked replay", () => {
    DashboardPublisher.pub(EVENT, { name: "Dog House" }, KEEP);
    DashboardPublisher.pub(EVENT, { name: "Bath Vanity" }, KEEP);
    const late = jest.fn();
    listen(late, "r-a");
    jest.runAllTimers();
    expect(late.mock.calls).toEqual([
      [
        {
          message: { name: "Bath Vanity" },
          event: EVENT,
          uuid: "r-a",
          replay: true,
        },
      ],
    ]);
  });

  test("an event that isn't marked is never repeated", () => {
    DashboardPublisher.pub(EVENT, { send: 1 }, here);
    const late = jest.fn();
    listen(late, "r-a");
    jest.runAllTimers();
    expect(late).not.toHaveBeenCalled();
  });

  test("a newer unmarked one drops the remembered one", () => {
    DashboardPublisher.pub(EVENT, 1, KEEP);
    DashboardPublisher.pub(EVENT, 2, here);
    const late = jest.fn();
    listen(late, "r-a");
    jest.runAllTimers();
    expect(late).not.toHaveBeenCalled();
  });

  test("listening again as it re-renders doesn't repeat it, live or replayed", () => {
    const live = jest.fn();
    listen(live, "r-a");
    DashboardPublisher.pub(EVENT, 1, KEEP);
    const late = jest.fn();
    listen(late, "r-b");
    jest.runAllTimers();
    const again = jest.fn();
    listen(again, "r-a");
    listen(again, "r-b");
    jest.runAllTimers();
    expect(live).toHaveBeenCalledTimes(1);
    expect(late).toHaveBeenCalledTimes(1);
    expect(again).not.toHaveBeenCalled();
  });

  test("re-rendering before it arrives still gives it, once, to the new handler", () => {
    DashboardPublisher.pub(EVENT, 1, KEEP);
    const first = jest.fn();
    const second = jest.fn();
    listen(first, "r-a");
    listen(second, "r-a");
    jest.runAllTimers();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  test("a live one that arrives first isn't followed by a repeat", () => {
    DashboardPublisher.pub(EVENT, 1, KEEP);
    const h = jest.fn();
    listen(h, "r-a");
    DashboardPublisher.pub(EVENT, 2, KEEP);
    jest.runAllTimers();
    expect(h.mock.calls.map(([e]) => e.message)).toEqual([2]);
  });

  test("a widget that comes back gets it again", () => {
    DashboardPublisher.pub(EVENT, 1, KEEP);
    listen(jest.fn(), "r-a");
    jest.runAllTimers();
    DashboardPublisher.unsubWidget("r-a");
    const back = jest.fn();
    listen(back, "r-a");
    jest.runAllTimers();
    expect(back).toHaveBeenCalledTimes(1);
  });

  test("one that left before it arrived isn't called", () => {
    DashboardPublisher.pub(EVENT, 1, KEEP);
    const gone = jest.fn();
    listen(gone, "r-a");
    DashboardPublisher.unsubWidget("r-a");
    jest.runAllTimers();
    expect(gone).not.toHaveBeenCalled();
  });

  test("another dashboard's copy of the sender isn't mixed in", () => {
    DashboardPublisher.pub(EVENT, "theirs", { workspaceId: 8, remember: true });
    const late = jest.fn();
    listen(late, "r-a");
    listen(late, "r-b", null);
    jest.runAllTimers();
    expect(late).not.toHaveBeenCalled();
  });

  test("a newer one from another window replaces it", () => {
    let bridge;
    window.mainApi = { on: (_n, fn) => (bridge = fn) };
    DashboardPublisher.enableIpcBridge();
    DashboardPublisher.pub(EVENT, 1, KEEP);
    bridge(null, { eventType: EVENT, content: 2, workspaceId: "7" });
    const late = jest.fn();
    listen(late, "r-a");
    jest.runAllTimers();
    DashboardPublisher.disableIpcBridge();
    expect(late.mock.calls.map(([e]) => e.message)).toEqual([2]);
  });
});
