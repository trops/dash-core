import {
  groupBySender,
  whenText,
  needsLook,
  listEvents,
  listenersFor,
  removedSenderName,
  removedText,
  sendersText,
} from "./eventWiring";

const tickets = {
  component: "trops.jira.OpenTickets",
  itemId: "1",
  label: "Open tickets",
  events: ["ticketSelected", "readComplete"],
};
const prs = {
  component: "trops.github.PullRequests",
  itemId: "2",
  label: "Pull requests",
  events: ["prSelected"],
};
const reviewer = {
  component: "bot:local/reviewer",
  itemId: "bot_r",
  label: "Reviewer (bot)",
  events: ["completed"],
};
const receivers = [
  {
    component: "trops.github.PullRequests",
    itemId: "2",
    label: "Pull requests",
    eventHandlers: ["onTicketSelected", "refresh"],
  },
  {
    component: "trops.jira.OpenTickets",
    itemId: "1",
    label: "Open tickets",
    eventHandlers: ["onSprintSelected"],
  },
];
const wire = (src, ev, rc, ri, h) => ({
  sourceComponent: src.component || src,
  sourceItemId: src.itemId || "9",
  eventName: ev,
  receiverComponent: rc,
  receiverItemId: ri,
  handlerName: h,
});

describe("listEvents", () => {
  it("one row per sender and event: wired first, declared, then every widget's own", () => {
    const saved = [
      wire(
        prs,
        "prSelected",
        "trops.jira.OpenTickets",
        "1",
        "onSprintSelected",
      ),
    ];
    const rows = listEvents({
      emitters: [tickets, prs, reviewer],
      wiring: saved,
      persisted: saved,
    });
    expect(rows.map((r) => [r.eventName, r.sender, r.count])).toEqual([
      ["prSelected", "Pull requests", 1],
      ["ticketSelected", "Open tickets", 0],
      ["completed", "Reviewer (bot)", 0],
      ["readComplete", "Open tickets", 0],
    ]);
  });

  it("keeps rows in place while staged changes come and go", () => {
    const staged = [
      wire(
        tickets,
        "ticketSelected",
        "trops.github.PullRequests",
        "2",
        "refresh",
      ),
    ];
    const rows = listEvents({
      emitters: [tickets, prs],
      wiring: staged,
      persisted: [],
    });
    expect(rows[0].eventName).toBe("ticketSelected");
    expect(rows[0].count).toBe(1);
  });

  it("lists a wired event whose sender is gone, saying why", () => {
    const gone = wire(
      "trops.jira.SprintChart",
      "sprintSelected",
      "trops.jira.OpenTickets",
      "1",
      "onSprintSelected",
    );
    const rows = listEvents({
      emitters: [tickets],
      wiring: [gone],
      persisted: [gone],
      orphans: [{ ...gone, reason: "source-missing" }],
    });
    expect(rows[0]).toMatchObject({
      eventName: "sprintSelected",
      sender: "Sprint chart",
      removed: "source-missing",
      count: 1,
    });
  });

  it("a sender that stopped sending an event keeps its name", () => {
    const old = wire(prs, "prMerged", "trops.jira.OpenTickets", "1", "x");
    const rows = listEvents({
      emitters: [prs],
      wiring: [old],
      persisted: [old],
      orphans: [{ ...old, reason: "event-not-emitted" }],
    });
    const row = rows.find((r) => r.eventName === "prMerged");
    expect(row.sender).toBe("Pull requests");
    expect(removedText(row)).toBe("Pull requests no longer sends this.");
  });
});

describe("listenersFor", () => {
  const event = {
    key: "trops.jira.OpenTickets|1|ticketSelected",
    component: "trops.jira.OpenTickets",
    itemId: "1",
    eventName: "ticketSelected",
  };

  it("every other widget's handlers, the wired ones first and ticked", () => {
    const w = wire(
      tickets,
      "ticketSelected",
      "trops.github.PullRequests",
      "2",
      "refresh",
    );
    const rows = listenersFor(event, {
      receivers,
      wiring: [w],
      persisted: [w],
    });
    expect(rows.map((r) => [r.label, r.handlerName, !!r.entry])).toEqual([
      ["Pull requests", "refresh", true],
      ["Pull requests", "onTicketSelected", false],
    ]);
  });

  it("marks what's wired as saved (Tell these lists those first, DASH-333)", () => {
    const w = wire(
      tickets,
      "ticketSelected",
      "trops.github.PullRequests",
      "2",
      "refresh",
    );
    const staged = wire(
      tickets,
      "ticketSelected",
      "trops.github.PullRequests",
      "2",
      "onTicketSelected",
    );
    const rows = listenersFor(event, {
      receivers,
      wiring: [w, staged],
      persisted: [w],
    });
    expect(rows.map((r) => [r.handlerName, r.saved, !!r.entry])).toEqual([
      ["refresh", true, true],
      ["onTicketSelected", false, true],
    ]);
  });

  it("keeps a listener whose handler is gone, marked stale, after unticking", () => {
    const w = wire(
      tickets,
      "ticketSelected",
      "trops.github.PullRequests",
      "2",
      "onOldThing",
    );
    const wired = listenersFor(event, {
      receivers,
      wiring: [w],
      persisted: [w],
    });
    expect(wired[0]).toMatchObject({
      handlerName: "onOldThing",
      stale: "handler-not-declared",
    });
    expect(wired[0].entry).toBeTruthy();
    const unticked = listenersFor(event, {
      receivers,
      wiring: [],
      persisted: [w],
    });
    expect(unticked[0]).toMatchObject({
      handlerName: "onOldThing",
      entry: null,
    });
  });

  it("nothing picked: no rows", () => {
    expect(listenersFor(null, { receivers })).toEqual([]);
  });
});

describe("names", () => {
  it("a removed sender is named from what the wiring kept", () => {
    expect(removedSenderName("trops.jira.SprintChart")).toBe("Sprint chart");
    expect(removedSenderName("bot:local/inbox-watch")).toBe(
      "Inbox watch (bot)",
    );
  });

  it("removedText says why nothing sends an event", () => {
    expect(removedText({ sender: "A", removed: "source-missing" })).toBe(
      "A was removed, so nothing sends this.",
    );
    expect(removedText({ sender: "A", removed: "bot-missing" })).toBe(
      "A was removed, so nothing sends this.",
    );
    expect(
      removedText({ sender: "A", removed: "source-component-mismatch" }),
    ).toBe("A was replaced, so nothing sends this.");
    expect(removedText({ sender: "A", removed: "lead-silent" })).toMatch(
      /^A is the lead\./,
    );
    expect(removedText({ sender: "A", removed: null })).toBeNull();
  });

  it("sendersText counts widgets and bots apart", () => {
    expect(
      sendersText([tickets, reviewer, { ...reviewer, itemId: "b2" }]),
    ).toBe("1 widget and 2 bots");
    expect(sendersText([])).toBe("");
  });
});

describe("review fixes (DASH-289)", () => {
  const goneEvent = {
    key: "trops.jira.SprintChart|5|sprintSelected",
    component: "trops.jira.SprintChart",
    itemId: "5",
    eventName: "sprintSelected",
    removed: "source-missing",
  };
  it("a removed event lists only what's wired or saved, not new listeners", () => {
    const w = wire(
      "trops.jira.SprintChart",
      "sprintSelected",
      "trops.jira.OpenTickets",
      "1",
      "onSprintSelected",
    );
    w.sourceItemId = "5";
    const rows = listenersFor(goneEvent, {
      receivers,
      wiring: [w],
      persisted: [w],
    });
    expect(rows.map((r) => [r.label, r.handlerName])).toEqual([
      ["Open tickets", "onSprintSelected"],
    ]);
  });

  it("an event with a listener whose handler is gone needs a look", () => {
    const w = wire(
      tickets,
      "ticketSelected",
      "trops.github.PullRequests",
      "2",
      "onGone",
    );
    const rows = listEvents({
      emitters: [tickets],
      wiring: [w],
      persisted: [w],
      orphans: [{ ...w, reason: "handler-not-declared" }],
    });
    const row = rows.find((r) => r.eventName === "ticketSelected");
    expect(row.removed).toBeNull();
    expect(row.staleListeners).toBe(1);
    expect(needsLook(row)).toBe(true);
    // Unwired (staged): no longer needs a look.
    const after = listEvents({
      emitters: [tickets],
      wiring: [],
      persisted: [w],
      orphans: [{ ...w, reason: "handler-not-declared" }],
    }).find((r) => r.eventName === "ticketSelected");
    expect(needsLook(after)).toBe(false);
  });
});

describe("groupBySender (John 2026-12-25)", () => {
  it("bots, then widgets, each by name with what's wired", () => {
    const e = (component, itemId, sender, eventName, count = 0) => ({
      key: `${component}|${itemId}|${eventName}`,
      component,
      itemId,
      sender,
      eventName,
      count,
      staleListeners: 0,
    });
    const events = [
      e("x.List", 1, "List 10", "picked", 2),
      e("bot:local/m", "b1", "Merchandiser (bot)", "completed", 1),
      e("x.List", 2, "List 2", "picked"),
      e("bot:local/m", "b1", "Merchandiser (bot)", "failed"),
    ];
    const [bots, widgets] = groupBySender(events);
    expect(bots.senders).toHaveLength(1);
    expect(bots.senders[0]).toMatchObject({ name: "Merchandiser", wired: 1 });
    expect(bots.senders[0].events).toHaveLength(2);
    expect(widgets.senders.map((s) => s.name)).toEqual(["List 2", "List 10"]);
    expect(whenText(events[1])).toBe("When Merchandiser completes");
    expect(whenText(events[3])).toBe("When Merchandiser fails");
    expect(whenText(events[0])).toBe('When List 10 sends "Picked"');
  });
});
