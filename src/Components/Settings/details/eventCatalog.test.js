import {
  buildWidgetEventCatalog,
  widgetSubscription,
  describeSubscription,
  buildBotEventCatalog,
  botSubscription,
  buildTriggerOptions,
  getBotEmitters,
  getLeadSources,
  groupBotEvents,
} from "./eventCatalog";

// Bot events — derived from each bot's providers (by TYPE) + selected tools.
describe("buildBotEventCatalog", () => {
  const gmailBot = {
    id: "bot_9",
    name: "Gmail Email Check",
    ref: "local/gmail-email-check",
    mcpServers: ["Gmail New"],
    toolSelections: { "Gmail New": ["search_emails"] },
  };
  const sources = [
    {
      name: "Gmail New",
      type: "gmail",
      tools: ["read_email", "search_emails"],
    },
  ];

  it("leaves out team leads — their answers never go on the event bus", () => {
    const lead = { id: "bot_l", name: "Lead", ref: "local/lead", role: "lead" };
    expect(buildBotEventCatalog([lead, gmailBot], sources)).toHaveLength(1);
  });

  it("lists Completed, Failed and one event per allowed provider tool", () => {
    const [entry] = buildBotEventCatalog([gmailBot], sources);
    expect(entry).toMatchObject({
      botId: "bot_9",
      ref: "local/gmail-email-check",
      name: "Gmail Email Check",
    });
    expect(entry.events).toEqual([
      { event: "completed", label: "Completed" },
      { event: "failed", label: "Failed" },
      // Narrowed by the bot's selection; named by provider TYPE.
      { event: "tool.gmail.search_emails", label: "Gmail New › search_emails" },
    ]);
  });

  it("uses all of the provider's tools when the bot has no selection", () => {
    const [entry] = buildBotEventCatalog(
      [{ ...gmailBot, toolSelections: {} }],
      sources,
    );
    expect(entry.events.map((e) => e.event)).toEqual([
      "completed",
      "failed",
      "tool.gmail.read_email",
      "tool.gmail.search_emails",
    ]);
  });

  it("excludes the bot being edited (it can't trigger itself)", () => {
    expect(buildBotEventCatalog([gmailBot], sources, "bot_9")).toEqual([]);
  });

  it("skips tool events for providers with unknown type or tools", () => {
    const [entry] = buildBotEventCatalog(
      [{ ...gmailBot, mcpServers: ["Gone"] }],
      sources,
    );
    expect(entry.events.map((e) => e.event)).toEqual(["completed", "failed"]);
  });

  it("botSubscription builds bot:<ref>[<botId>].<event> + source + label", () => {
    const [entry] = buildBotEventCatalog([gmailBot], sources);
    const sub = botSubscription(entry, entry.events[2]);
    expect(sub).toEqual({
      eventType: "bot:local/gmail-email-check[bot_9].tool.gmail.search_emails",
      source: {
        kind: "bot",
        ref: "local/gmail-email-check",
        instanceId: "bot_9",
        event: "tool.gmail.search_emails",
      },
      label: "Gmail Email Check › Gmail New › search_emails",
    });
  });

  it("describeSubscription labels a bot subscription and flags a deleted bot", () => {
    const cat = buildBotEventCatalog([gmailBot], sources);
    const sub = botSubscription(cat[0], cat[0].events[0]);
    expect(describeSubscription(sub, [], cat)).toEqual({
      label: "Gmail Email Check › Completed",
      missing: false,
      kind: "bot",
    });
    expect(describeSubscription(sub, [], [])).toEqual({
      label: "Gmail Email Check › Completed",
      missing: true,
      kind: "bot",
    });
  });
});

const cfg = (map) => (name) => map[name] || null;

const kitchenSink = {
  id: 7,
  name: "Kitchen Sink",
  layout: [
    {
      component: "trops.samples.EventSender",
      id: 3,
      dashboardId: 7,
      title: "Event Sender",
    },
    // Declares no events → still sends Dash's own three.
    { component: "trops.samples.Notepad", id: 4, dashboardId: 7 },
  ],
};
const empty = { id: 8, name: "Empty", layout: [] };

const widgetConfigs = cfg({
  "trops.samples.EventSender": {
    name: "Event Sender",
    events: ["buttonClicked", "messageSent"],
  },
  "trops.samples.Notepad": { name: "Notepad", events: [] },
});

describe("buildWidgetEventCatalog", () => {
  it("lists dashboards → widgets → their events and the three every widget sends", () => {
    const cat = buildWidgetEventCatalog([kitchenSink, empty], widgetConfigs);
    expect(cat).toHaveLength(1);
    expect(cat[0]).toMatchObject({ workspaceId: "7", name: "Kitchen Sink" });
    expect(cat[0].widgets).toHaveLength(2);
    expect(cat[0].widgets[0]).toMatchObject({
      ref: "trops.samples.EventSender",
      instanceId: "3",
      events: [
        "buttonClicked",
        "messageSent",
        "readComplete",
        "renderComplete",
        "readFailed",
      ],
    });
    expect(cat[0].widgets[1]).toMatchObject({
      ref: "trops.samples.Notepad",
      events: ["readComplete", "renderComplete", "readFailed"],
    });
    expect(cat[0].widgets[0].label).toBeTruthy();
  });

  it("numbers dashboards that share a name so they can be told apart", () => {
    const twin = {
      ...kitchenSink,
      id: 9,
      layout: [{ ...kitchenSink.layout[0], dashboardId: 9 }],
    };
    const names = buildWidgetEventCatalog(
      [kitchenSink, twin],
      widgetConfigs,
    ).map((w) => w.name);
    expect(names).toEqual(["Kitchen Sink (1)", "Kitchen Sink (2)"]);
  });

  it("tolerates bad input", () => {
    expect(buildWidgetEventCatalog(null, widgetConfigs)).toEqual([]);
    expect(buildWidgetEventCatalog([null, {}], widgetConfigs)).toEqual([]);
  });
});

describe("widgetSubscription", () => {
  it("builds the runtime eventType plus a portable structured source", () => {
    const [ws] = buildWidgetEventCatalog([kitchenSink], widgetConfigs);
    const sub = widgetSubscription(ws, ws.widgets[0], "buttonClicked");
    // Exactly the string the widget publishes on the bus.
    expect(sub.eventType).toBe("trops.samples.EventSender[3].buttonClicked");
    expect(sub.source).toEqual({
      kind: "widget",
      ref: "trops.samples.EventSender",
      instanceId: "3",
      event: "buttonClicked",
      workspaceId: "7",
    });
    expect(sub.label).toBe(
      `Kitchen Sink › ${ws.widgets[0].label} › buttonClicked`,
    );
  });
});

describe("describeSubscription", () => {
  const catalog = buildWidgetEventCatalog([kitchenSink], widgetConfigs);

  it("labels a picked subscription from the live catalog", () => {
    const sub = widgetSubscription(
      catalog[0],
      catalog[0].widgets[0],
      "messageSent",
    );
    expect(describeSubscription(sub, catalog)).toEqual({
      label: sub.label,
      missing: false,
    });
  });

  it("flags a subscription whose widget was removed", () => {
    const sub = {
      eventType: "trops.samples.Gone[9].x",
      label: "Kitchen Sink › Gone › x",
      source: {
        kind: "widget",
        ref: "trops.samples.Gone",
        instanceId: "9",
        event: "x",
        workspaceId: "7",
      },
    };
    expect(describeSubscription(sub, catalog)).toEqual({
      label: "Kitchen Sink › Gone › x",
      missing: true,
    });
  });

  it("gives a legacy typed eventType a friendly label when it resolves", () => {
    expect(
      describeSubscription(
        { eventType: "trops.samples.EventSender[3].buttonClicked" },
        catalog,
      ),
    ).toEqual({
      label: `Kitchen Sink › ${catalog[0].widgets[0].label} › buttonClicked`,
      missing: false,
    });
  });

  it("shows an unresolvable legacy eventType as-is (not flagged)", () => {
    expect(describeSubscription({ eventType: "pr.opened" }, catalog)).toEqual({
      label: "pr.opened",
      missing: false,
    });
  });
});

describe("buildTriggerOptions (one 'Runs when…' picker, TEAM-012)", () => {
  const twoSenders = {
    ...kitchenSink,
    layout: [
      ...kitchenSink.layout,
      { component: "trops.samples.EventSender", id: 5, dashboardId: 7 },
    ],
  };
  const other = {
    id: 9,
    name: "Daily Brief",
    layout: [{ component: "trops.samples.EventSender", id: 2, dashboardId: 9 }],
  };
  const bots = [
    {
      id: "bot_a",
      name: "Agenda",
      ref: "local/agenda",
      workspaceId: "7",
      mcpServers: [],
    },
    {
      id: "bot_i",
      name: "Inbox",
      ref: "local/inbox",
      workspaceId: "7",
      mcpServers: ["Gmail 3"],
      toolSelections: { "Gmail 3": ["search_emails"] },
    },
    {
      id: "bot_x",
      name: "Elsewhere",
      ref: "local/elsewhere",
      workspaceId: "9",
      mcpServers: [],
    },
    {
      id: "bot_me",
      name: "Me",
      ref: "local/me",
      workspaceId: "7",
      mcpServers: [],
    },
  ];
  const toolSources = [
    { name: "Gmail 3", type: "gmail", tools: ["search_emails"] },
  ];
  const base = {
    workspaces: [twoSenders, other],
    getWidgetConfig: widgetConfigs,
    bots,
    toolSources,
    botId: "bot_me",
  };
  const labels = (opts) => opts.map((o) => `${o.group} | ${o.label}`);

  it("a team bot sees its own dashboard's widgets and its teammates", () => {
    const opts = buildTriggerOptions({ ...base, team: "7" });
    expect(labels(opts)).toEqual([
      "Widgets on Kitchen Sink | Event Sender › buttonClicked",
      "Widgets on Kitchen Sink | Event Sender › messageSent",
      "Widgets on Kitchen Sink | Event Sender › readComplete",
      "Widgets on Kitchen Sink | Event Sender › renderComplete",
      "Widgets on Kitchen Sink | Event Sender › readFailed",
      "Widgets on Kitchen Sink | Notepad › readComplete",
      "Widgets on Kitchen Sink | Notepad › renderComplete",
      "Widgets on Kitchen Sink | Notepad › readFailed",
      "Widgets on Kitchen Sink | Event Sender (2) › buttonClicked",
      "Widgets on Kitchen Sink | Event Sender (2) › messageSent",
      "Widgets on Kitchen Sink | Event Sender (2) › readComplete",
      "Widgets on Kitchen Sink | Event Sender (2) › renderComplete",
      "Widgets on Kitchen Sink | Event Sender (2) › readFailed",
      "Bots on this team | Agenda › Completed",
      "Bots on this team | Agenda › Failed",
      "Bots on this team | Inbox › Completed",
      "Bots on this team | Inbox › Failed",
      "Bots on this team | Inbox › uses search_emails (Gmail 3)",
    ]);
  });

  it("each option carries the subscription it adds, keyed by its eventType", () => {
    const opts = buildTriggerOptions({ ...base, team: "7" });
    const w = opts[0];
    expect(w.value).toBe("trops.samples.EventSender[3].buttonClicked");
    expect(w.subscription.eventType).toBe(w.value);
    expect(w.subscription.source.kind).toBe("widget");
    const b = opts.find((o) => o.label === "Agenda › Completed");
    expect(b.value).toBe("bot:local/agenda[bot_a].completed");
    expect(b.subscription.source).toMatchObject({
      kind: "bot",
      instanceId: "bot_a",
    });
  });

  it("an unassigned bot sees every dashboard's widgets and every bot", () => {
    const opts = buildTriggerOptions({ ...base, team: null });
    const groups = [...new Set(opts.map((o) => o.group))];
    expect(groups).toEqual([
      "Widgets on Kitchen Sink",
      "Widgets on Daily Brief",
      "Bots",
    ]);
    expect(
      opts.some((o) => o.label === "Elsewhere (Daily Brief) › Completed"),
    ).toBe(true);
    expect(
      opts.some((o) => o.label === "Agenda (Kitchen Sink) › Completed"),
    ).toBe(true);
  });

  it("never offers the bot itself, or triggers it already has", () => {
    const opts = buildTriggerOptions({
      ...base,
      team: "7",
      existing: ["bot:local/agenda[bot_a].completed"],
    });
    expect(opts.some((o) => o.label.startsWith("Me "))).toBe(false);
    expect(opts.some((o) => o.label === "Agenda › Completed")).toBe(false);
    expect(opts.some((o) => o.label === "Agenda › Failed")).toBe(true);
  });

  it("is empty when nothing on the dashboard can trigger the bot", () => {
    expect(
      buildTriggerOptions({
        ...base,
        team: "8",
        workspaces: [empty],
        bots: [],
      }),
    ).toEqual([]);
  });
});

describe("getBotEmitters (bots as Listeners sources, TEAM-012)", () => {
  const bots = [
    {
      id: "bot_i",
      name: "Inbox",
      ref: "local/inbox",
      workspaceId: "7",
      mcpServers: ["Gmail 3"],
      toolSelections: { "Gmail 3": ["search_emails"] },
    },
    {
      id: "bot_l",
      name: "Kitchen Lead",
      ref: "local/lead",
      role: "lead",
      workspaceId: "7",
    },
    {
      id: "bot_x",
      name: "Elsewhere",
      ref: "local/elsewhere",
      workspaceId: "9",
    },
  ];
  const toolSources = [
    { name: "Gmail 3", type: "gmail", tools: ["search_emails"] },
  ];

  it("lists this dashboard's bots as sources shaped like widget emitters", () => {
    const out = getBotEmitters(bots, toolSources, 7);
    expect(out).toEqual([
      {
        key: "bot:local/inbox|bot_i",
        component: "bot:local/inbox",
        itemId: "bot_i",
        label: "Inbox (bot)",
        name: "Inbox",
        events: ["completed", "failed", "tool.gmail.search_emails"],
        eventLabels: {
          completed: "Completed",
          failed: "Failed",
          "tool.gmail.search_emails": "uses search_emails (Gmail 3)",
        },
      },
    ]);
  });

  it("leaves out the team lead — its answers never go on the event bus", () => {
    const out = getBotEmitters(bots, toolSources, 7);
    expect(out.map((b) => b.itemId)).not.toContain("bot_l");
  });

  it("getLeadSources names the dashboard's lead, with no events to pick", () => {
    expect(getLeadSources(bots, 7)).toEqual([
      {
        component: "bot:local/lead",
        itemId: "bot_l",
        label: "Kitchen Lead (bot)",
        events: [],
        lead: true,
      },
    ]);
    expect(getLeadSources(bots, 9)).toEqual([]);
  });

  it("their events are exactly what the bus carries", () => {
    const [inbox] = getBotEmitters(bots, toolSources, "7");
    expect(`${inbox.component}[${inbox.itemId}].${inbox.events[0]}`).toBe(
      "bot:local/inbox[bot_i].completed",
    );
  });

  it("is empty without a dashboard or bots", () => {
    expect(getBotEmitters(bots, toolSources, null)).toEqual([]);
    expect(getBotEmitters(null, toolSources, 7)).toEqual([]);
  });
});

describe("bot results as events (team-dashboards TD-001)", () => {
  const triage = {
    id: "bot_t",
    name: "Triage",
    ref: "local/triage",
    workspaceId: "7",
    publishes: [
      { name: "importantEmails", label: "Important emails" },
      { name: "digest" },
      { name: "bad.name" },
    ],
  };

  it("lists each declared result after Completed and Failed", () => {
    const [entry] = buildBotEventCatalog([triage], []);
    expect(entry.events).toEqual([
      { event: "completed", label: "Completed" },
      { event: "failed", label: "Failed" },
      { event: "result.importantEmails", label: "Important emails" },
      { event: "result.digest", label: "digest" },
    ]);
  });

  it("offers results in Listeners as '<label> (result)'", () => {
    const [src] = getBotEmitters([triage], [], 7);
    expect(src.events).toContain("result.importantEmails");
    expect(src.eventLabels["result.importantEmails"]).toBe(
      "Important emails (result)",
    );
    expect(`${src.component}[${src.itemId}].result.importantEmails`).toBe(
      "bot:local/triage[bot_t].result.importantEmails",
    );
  });

  it("offers results as triggers in 'Runs when…'", () => {
    const options = buildTriggerOptions({ team: "7", bots: [triage] });
    const opt = options.find(
      (o) => o.value === "bot:local/triage[bot_t].result.importantEmails",
    );
    expect(opt.label).toBe("Triage › Important emails (result)");
    expect(opt.subscription.source).toEqual({
      kind: "bot",
      ref: "local/triage",
      instanceId: "bot_t",
      event: "result.importantEmails",
    });
  });
});

describe("groupBotEvents (Listeners: when it runs / its results / tools)", () => {
  it("splits a bot's events into run, result and tool groups, in that order", () => {
    expect(
      groupBotEvents([
        "completed",
        "tool.gmail.search",
        "result.importantEmails",
        "failed",
      ]),
    ).toEqual([
      { key: "run", title: "When it runs", events: ["completed", "failed"] },
      {
        key: "results",
        title: "Its results",
        events: ["result.importantEmails"],
      },
      { key: "tools", title: "Tools it uses", events: ["tool.gmail.search"] },
    ]);
  });

  it("leaves out empty groups", () => {
    expect(groupBotEvents(["completed", "failed"])).toEqual([
      { key: "run", title: "When it runs", events: ["completed", "failed"] },
    ]);
    expect(groupBotEvents([])).toEqual([]);
    expect(groupBotEvents(undefined)).toEqual([]);
  });
});
