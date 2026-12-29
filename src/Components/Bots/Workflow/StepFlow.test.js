/**
 * bot-teams TEAM-018 AC28–AC33: a step opens on the line with its whole
 * flow, ‹ › in its panel, what happens when it passes or fails, where Dash
 * asks and tells you, and what each If it fails does.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { WorkflowView } from "./WorkflowView";
import { whatItDoes } from "./stepFlowModel";

jest.mock("../BotPageModal", () => ({ BotPageModal: () => null }));
jest.mock("../BotChecksModal", () => ({ BotChecksModal: () => null }));
jest.mock("../../Settings/sections/ProvidersSection", () => ({
  ProvidersSection: () => <div data-testid="connections-page" />,
}));
jest.mock("../../../ComponentManager", () => ({
  ComponentManager: {
    config: (c) =>
      c === "Board"
        ? { displayName: "Board", eventHandlers: ["onItems"] }
        : c === "Log"
          ? { displayName: "Log", eventHandlers: ["onItems"] }
          : null,
  },
}));
jest.mock("../TeamBudgetDialog", () => ({ TeamBudgetDialog: () => null }));
jest.mock("../useTeamSetup", () => ({
  useTeamSetup: () => ({ ready: true, untested: null }),
}));
const mockShow = jest.fn(async () => ({ added: true }));
const mockAddBot = jest.fn();
jest.mock("./useTeamActions", () => ({
  useTeamActions: () => ({
    showOnDashboard: mockShow,
    addBot: mockAddBot,
    dialogs: null,
  }),
}));

const after = (id) => ({
  eventType: `bot:local/${id}[${id}].completed`,
  source: {
    kind: "bot",
    ref: `local/${id}`,
    instanceId: id,
    event: "completed",
  },
});
const bot = (id, extra = {}) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  ref: `local/${id}`,
  subscriptions: [],
  schedules: [],
  checks: null,
  ...extra,
});
const check = (id, name, extra = {}) => ({
  id,
  kind: "check",
  name,
  check: { kind: "rules", rules: [] },
  ...extra,
});

let bots;
let prefs;
let settings;
beforeEach(() => {
  mockShow.mockClear();
  mockAddBot.mockClear();
  bots = [
    bot("planner", {
      checks: {
        steps: [
          check("c1", "Plan names the files"),
          check("c2", "Plan is short", { onFail: "you" }),
          { id: "c3", kind: "you", name: "Approve the plan" },
        ],
      },
    }),
    bot("coder", { subscriptions: [after("planner")] }),
    bot("tester", { subscriptions: [after("coder")] }),
  ];
  prefs = {
    ways: [
      { id: "mac", kind: "mac", name: "This Mac" },
      { id: "way_t", kind: "connection", name: "Telegram", to: {} },
      { id: "way_s", kind: "connection", name: "Slack", to: {} },
    ],
    defaultWay: "way_t",
    when: { approval: true, failed: true, finished: false, budget: true },
  };
  settings = { workflowName: "Fix bugs" };
  window.mainApi = {
    notifications: { getPreferences: jest.fn(async () => prefs) },
    bots: {
      save: jest.fn(async ({ id, ...p }) => {
        bots = bots.map((b) => (b.id === id ? { ...b, ...p } : b));
      }),
      get: jest.fn(async (id) => bots.find((b) => b.id === id)),
      list: jest.fn(async () => bots),
      getTeamSettings: jest.fn(async () => settings),
      setEndActions: jest.fn(async (_id, a) => {
        settings = { ...settings, endActions: a };
      }),
      checkSetup: jest.fn(async () => ({ ok: true, problems: [], off: [] })),
      listToolSources: jest.fn(async () => [
        { name: "My Discord" },
        { name: "Claude Gmail", connector: true },
      ]),
      describeMessageWay: jest.fn(async () => ({
        tool: "send_message",
        fields: [{ key: "channel_id", type: "string", description: "" }],
      })),
      addMessageWay: jest.fn(async () => {
        const way = { id: "way_d", kind: "connection", name: "My Discord" };
        prefs = { ...prefs, ways: [...prefs.ways, way] };
        return { way, ways: prefs.ways };
      }),
    },
  };
});

const LAYOUT = [
  { id: "7", component: "Board", dashboardId: 1 },
  { id: "8", component: "Log", dashboardId: 1 },
];
function Host({ layout = LAYOUT, onOpenSettings }) {
  const [, again] = React.useState(0);
  const team = {
    bots,
    members: bots,
    lead: null,
    pausedIds: new Set(),
    refresh: async () => again((n) => n + 1),
  };
  return (
    <WorkflowView
      workspace={{ id: 1, name: "Factory", layout }}
      team={team}
      onOpenSettings={onOpenSettings}
    />
  );
}
const draw = (props) => render(<Host {...props} />);
const steps = () => screen.getAllByTestId("workflow-step-block");
const open = (i) =>
  fireEvent.click(within(steps()[i]).getAllByRole("button")[0]);
const flow = () => screen.getByTestId("workflow-step-flow");
const line = (name) => within(flow()).getByRole("button", { name });
const card = (side) => screen.getByTestId(`workflow-${side}`);
const lastSave = () => {
  const { calls } = window.mainApi.bots.save.mock;
  return calls[calls.length - 1][0];
};

describe("an open step (AC28, AC29)", () => {
  it("opens one at a time with everything that happens in it; again closes it", async () => {
    draw();
    expect(screen.queryByTestId("workflow-step-flow")).toBeNull();
    open(0);
    await within(flow()).findByText("asks me (Telegram)");
    const said = flow().textContent;
    expect(said).toMatch(
      /Does the work.*up to 3 tries.*Plan names the files.*If it fails.*back to Planner.*Plan is short.*asks me \(Telegram\).*Approve the plan.*waits for my OK \(Telegram\).*Then.*On success.*Goes on to Coder.*On failure.*Stops the job/,
    );
    open(1);
    expect(screen.getAllByTestId("workflow-step-flow")).toHaveLength(1);
    expect(steps()[1]).toContainElement(flow());
    open(1);
    expect(screen.queryByTestId("workflow-step-flow")).toBeNull();
    expect(screen.getByText("How it runs")).toBeInTheDocument();
  });

  it("a line opens a check's settings, or marks its part of the panel", () => {
    draw();
    open(0);
    fireEvent.click(line(/^On failure/));
    expect(card("fail")).toHaveAttribute("data-on", "true");
    expect(card("pass")).not.toHaveAttribute("data-on");
    fireEvent.click(line(/^Plan names the files/));
    expect(screen.getByText("Planner · check 1 of 2")).toBeInTheDocument();
    expect(line(/^Plan names the files/)).toHaveAttribute(
      "aria-current",
      "true",
    );
    // Its head still closes it.
    open(0);
    expect(screen.queryByTestId("workflow-step-flow")).toBeNull();
  });

  it("‹ › go to the steps around it, off at each end", () => {
    draw();
    open(0);
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    const go = (name) => screen.getByRole("button", { name });
    expect(go("Previous step")).toBeDisabled();
    fireEvent.click(go("Next step"));
    fireEvent.click(go("Next step"));
    expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
    expect(steps()[2]).toContainElement(flow());
    expect(flow()).toHaveTextContent("The job is finished");
    expect(go("Next step")).toBeDisabled();
    fireEvent.click(go("Previous step"));
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  });
});

describe("on success, on failure (AC30)", () => {
  const add = (side, name) => {
    fireEvent.click(
      within(card(side)).getByRole("button", { name: /^Add to On/ }),
    );
    fireEvent.click(within(card(side)).getByRole("button", { name }));
  };

  it("Send me a message: the default is ticked, others can be; ✕ takes it off", async () => {
    draw();
    open(1);
    expect(card("fail")).toHaveTextContent("Nothing else happens.");
    add("fail", /^Send me a message/);
    await waitFor(() =>
      expect(lastSave()).toEqual({
        id: "coder",
        after: { pass: [], fail: [{ do: "message" }] },
      }),
    );
    const slack = await within(card("fail")).findByRole("button", {
      name: "Slack",
    });
    expect(
      within(card("fail")).getByRole("button", { name: /Telegram/ }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(slack);
    await waitFor(() =>
      expect(lastSave().after.fail).toEqual([
        { do: "message", ways: ["way_t", "way_s"] },
      ]),
    );
    expect(flow()).toHaveTextContent("Messages me (Telegram, Slack)");
    // Just the default again follows the default.
    fireEvent.click(
      within(card("fail")).getByRole("button", { name: "Slack" }),
    );
    await waitFor(() =>
      expect(lastSave().after.fail).toEqual([{ do: "message" }]),
    );
    fireEvent.click(
      within(card("fail")).getByRole("button", {
        name: "Remove Send me a message",
      }),
    );
    await waitFor(() => expect(lastSave().after.fail).toEqual([]));
  });

  it("Tell the lead once: then it's Already added", async () => {
    draw();
    open(1);
    add("pass", /^Tell the lead/);
    await waitFor(() =>
      expect(lastSave().after.pass).toEqual([{ do: "lead" }]),
    );
    expect(flow()).toHaveTextContent("Tells the lead");
    fireEvent.click(
      within(card("pass")).getByRole("button", { name: /^Add to On/ }),
    );
    expect(within(card("pass")).getByText("Already added")).toBeInTheDocument();
  });

  it("Show it in a widget: picked, changed and taken off", () => {
    const wired = jest.fn();
    const on = (e) => wired(e.detail);
    window.addEventListener("dash:wire-bot-to-widget", on);
    const { unmount } = draw();
    open(1);
    add("fail", /^Show it in a widget/);
    fireEvent.change(
      within(card("fail")).getByRole("combobox", { name: "Widget" }),
      { target: { value: "7|onItems" } },
    );
    expect(wired).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: "7",
        botId: "coder",
        event: "failed",
        handlerName: "onItems",
      }),
    );
    expect(wired.mock.calls[0][0]).not.toHaveProperty("was");
    unmount();

    draw({
      layout: [
        {
          ...LAYOUT[0],
          listeners: { onItems: ["bot:local/coder[coder].failed"] },
        },
        LAYOUT[1],
      ],
    });
    open(1);
    expect(flow()).toHaveTextContent("Shows in Board");
    fireEvent.change(
      within(card("fail")).getByRole("combobox", { name: "Widget" }),
      { target: { value: "8|onItems" } },
    );
    expect(wired).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: "8",
        was: { itemId: "7", handlerName: "onItems" },
      }),
    );
    fireEvent.click(
      within(card("fail")).getByRole("button", {
        name: "Remove Show it in a widget: Board",
      }),
    );
    expect(wired).toHaveBeenLastCalledWith(
      expect.objectContaining({
        itemId: null,
        was: { itemId: "7", handlerName: "onItems" },
      }),
    );
    window.removeEventListener("dash:wire-bot-to-widget", on);
  });

  it("doesn't offer another bot's results widget, or one for a failure", () => {
    const results = (id, listeners) => ({
      id,
      component: "dash.bots.BotResults",
      dashboardId: 1,
      eventHandlers: ["showResult"],
      userPrefs: { title: `Results ${id}` },
      listeners,
    });
    draw({
      layout: [
        results("1", {
          showResult: ["bot:local/planner[planner].completed"],
        }),
        results("2", {}),
      ],
    });
    open(1);
    const offered = (side) => {
      add(side, /^Show it in a widget/);
      return [
        ...within(card(side)).getByRole("combobox", { name: "Widget" }).options,
      ].map((o) => o.textContent);
    };
    expect(offered("pass").join()).toMatch(/Results 2/);
    expect(offered("pass").join()).not.toMatch(/Results 1/);
    expect(offered("fail").join()).not.toMatch(/Results [12]/);
  });

  it("+ Add a Bot results widget puts it on the dashboard", async () => {
    draw();
    open(1);
    add("pass", /^Show it in a widget/);
    fireEvent.change(
      within(card("pass")).getByRole("combobox", { name: "Widget" }),
      { target: { value: "+" } },
    );
    await within(card("pass")).findByText("Added to this dashboard.");
    expect(mockShow).toHaveBeenCalledWith("results", "coder");
  });
});

describe("where Dash asks you (AC31)", () => {
  it("a stop's Ask me in saves at once", async () => {
    draw();
    open(0);
    fireEvent.click(line(/^Approve the plan/));
    fireEvent.click(await screen.findByRole("button", { name: "Slack" }));
    await waitFor(() =>
      expect(lastSave().checks.steps[2].askIn).toEqual(["way_t", "way_s"]),
    );
    expect(flow()).toHaveTextContent("waits for my OK (Telegram, Slack)");
  });

  it("a stop you can approve by reply, unless it must be in Dash (AC31a)", async () => {
    prefs.ways[1].replies = { user: { id: "U1", name: "Sam" } };
    draw();
    open(0);
    fireEvent.click(line(/^Approve the plan/));
    const reply = 'Reply "approved" in Telegram, or approve it in Dash.';
    await screen.findByText(reply);
    screen.getByText(
      "Telegram still tells you, but you have to open Dash to approve this step.",
    );
    const must = screen.getByRole("switch", {
      name: "Must be approved in Dash",
    });
    expect(must).not.toBeChecked();
    fireEvent.click(must);
    await waitFor(() => expect(lastSave().checks.steps[2].dashOnly).toBe(true));
    await waitFor(() => expect(screen.queryByText(reply)).toBeNull());
    fireEvent.click(must);
    await waitFor(() =>
      expect(lastSave().checks.steps[2].dashOnly).toBeUndefined(),
    );
  });

  it("+ Add new, over a check: Dash sends a test, then it's ticked with the other edits kept", async () => {
    draw();
    open(0);
    fireEvent.click(line(/^Plan names the files/));
    fireEvent.click(screen.getByRole("radio", { name: "Ask me" }));
    expect(
      screen.getByText(
        "The job waits for you. You can send it back to Planner, or close it, which fails the step.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "+ Add new" }));
    const win = screen.getByTestId("add-way");
    const pick = within(win).getByRole("combobox", { name: "Connection" });
    await waitFor(() => expect(pick).toBeEnabled());
    expect(within(win).queryByText("Claude Gmail")).toBeNull();
    fireEvent.change(pick, { target: { value: "My Discord" } });
    const addIt = within(win).getByRole("button", { name: "Add" });
    const to = await within(win).findByRole("textbox", { name: "Channel ID" });
    expect(addIt).toBeDisabled();
    fireEvent.change(to, { target: { value: "123" } });
    fireEvent.click(addIt);
    const chip = await screen.findByRole("button", { name: "My Discord" });
    expect(window.mainApi.bots.addMessageWay).toHaveBeenCalledWith(
      "My Discord",
      { channel_id: "123" },
    );
    expect(screen.queryByTestId("add-way")).toBeNull();
    expect(chip).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(lastSave().checks.steps[0]).toMatchObject({
        onFail: "you",
        askIn: ["way_t", "way_d"],
      }),
    );
  });

  it("a test that isn't sent adds nothing and says why; Connect an app opens over it", async () => {
    window.mainApi.bots.addMessageWay.mockResolvedValue({
      error: "channel_not_found",
    });
    draw();
    open(0);
    fireEvent.click(line(/^Approve the plan/));
    fireEvent.click(await screen.findByRole("button", { name: "+ Add new" }));
    const win = screen.getByTestId("add-way");
    fireEvent.click(
      within(win).getByRole("button", { name: "+ Connect an app" }),
    );
    expect(screen.getByTestId("connections-page")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByTestId("connections-page")).toBeNull();
    const pick = within(win).getByRole("combobox", { name: "Connection" });
    await waitFor(() => expect(pick).toBeEnabled());
    fireEvent.change(pick, { target: { value: "My Discord" } });
    fireEvent.change(
      await within(win).findByRole("textbox", { name: "Channel ID" }),
      { target: { value: "9" } },
    );
    fireEvent.click(within(win).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(win).toHaveTextContent("channel_not_found"));
    expect(screen.getByTestId("add-way")).toBeInTheDocument();
  });

  it("with A bot needs my OK off, nothing is ticked until you pick", async () => {
    prefs = { ...prefs, when: { ...prefs.when, approval: false } };
    draw();
    open(0);
    await within(flow()).findByText("waits for my OK (only in Dash)");
    fireEvent.click(line(/^Approve the plan/));
    const telegram = await screen.findByRole("button", { name: /^Telegram/ });
    expect(telegram).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(telegram);
    await waitFor(() =>
      expect(lastSave().checks.steps[2].askIn).toEqual(["way_t"]),
    );
  });
});

describe("+ Add new where you'd be stuck", () => {
  it("A bot's verdict makes a new bot and picks it", async () => {
    draw();
    open(1);
    fireEvent.click(screen.getByRole("button", { name: /Add a check/ }));
    fireEvent.click(screen.getByRole("radio", { name: "A bot's verdict" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Bot" }), {
      target: { value: "+" },
    });
    expect(mockAddBot).toHaveBeenCalled();
    bots = [...bots, bot("judge")];
    await act(() => mockAddBot.mock.calls[0][0].onMade(bots[3]));
    expect(screen.getByRole("combobox", { name: "Bot" })).toHaveValue("judge");
  });
});

describe("Workflow complete (AC33)", () => {
  const end = () => screen.getByTestId("workflow-end");
  const side = (s) => screen.getByTestId(`workflow-end-${s}`);
  const openEnd = () =>
    fireEvent.click(within(end()).getAllByRole("button")[0]);
  const add = (s, name) => {
    fireEvent.click(
      within(side(s)).getByRole("button", { name: /^Add to On/ }),
    );
    fireEvent.click(within(side(s)).getByRole("button", { name }));
  };

  it("nothing is set until it's added; what's added shows in the line", async () => {
    draw({ layout: [] });
    expect(end()).toHaveTextContent("Workflow completeNo actions");
    openEnd();
    expect(side("pass")).toHaveTextContent("No actions");
    expect(side("fail")).toHaveTextContent("No actions");
    expect(screen.queryByText("Send me a message")).toBeNull();
    const sent = window.mainApi.bots.setEndActions;
    add("fail", /^Send me a message/);
    await waitFor(() =>
      expect(sent).toHaveBeenLastCalledWith(1, {
        pass: [],
        fail: [{ do: "message" }],
      }),
    );
    expect(end()).toHaveTextContent("Messages me on failure");
    fireEvent.click(
      await within(side("fail")).findByRole("button", { name: "Slack" }),
    );
    await waitFor(() =>
      expect(sent.mock.calls.pop()[1].fail).toEqual([
        { do: "message", ways: ["way_t", "way_s"] },
      ]),
    );
    add("pass", /^Send me a message/);
    await waitFor(() => expect(end()).toHaveTextContent(/Messages me$/));
    fireEvent.click(
      within(side("fail")).getByRole("button", {
        name: "Remove Send me a message",
      }),
    );
    await waitFor(() =>
      expect(end()).toHaveTextContent("Messages me on success"),
    );
  });

  it("On success can show the result in a widget, On failure can't", async () => {
    draw({ layout: [] });
    openEnd();
    fireEvent.click(
      within(side("fail")).getByRole("button", { name: /^Add to On/ }),
    );
    expect(within(side("fail")).queryByText(/in a widget/)).toBeNull();
    add("pass", /^Show the result in a widget/);
    fireEvent.change(screen.getByRole("combobox", { name: "Widget" }), {
      target: { value: "+" },
    });
    await screen.findByText("Added to this dashboard.");
    expect(mockShow).toHaveBeenLastCalledWith("results", "tester");
    add("pass", /^Show the result in a widget/);
    fireEvent.change(screen.getByRole("combobox", { name: "Widget" }), {
      target: { value: "+activity" },
    });
    await screen.findByText(/It shows all this team's work/);
    expect(mockShow).toHaveBeenLastCalledWith("activity");
  });

  it("says what Settings › Notifications sends, and opens it", async () => {
    const onOpenSettings = jest.fn();
    draw({ onOpenSettings });
    openEnd();
    await screen.findByText(
      "Your notifications also tell you about every job that fails (Telegram).",
    );
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(onOpenSettings).toHaveBeenCalledWith("notifications");
    // Its own message is sent instead, so there's nothing more to say.
    add("fail", /^Send me a message/);
    await waitFor(() =>
      expect(screen.queryByText(/^Your notifications/)).toBeNull(),
    );
  });
});

describe("what each If it fails does (AC32)", () => {
  const at = { name: "Coder", tries: 3, nextBot: "Tester" };
  it.each([
    ["back", at, /^Coder is told what failed.*up to 3 tries in all/],
    ["back", { ...at, tries: 1 }, /^Coder only has 1 try/],
    ["back", { ...at, to: "Planner" }, /^The work goes back to Planner/],
    ["ask", at, /^The job waits for you/],
    ["keep", { ...at, nextCheck: "Tests" }, /next check, "Tests", as if/],
    ["keep", at, /goes on to Tester as if/],
    ["keep", { ...at, nextBot: null }, /the job finishes as if/],
    ["stop", at, /doesn't try again, and Tester never gets the work\.$/],
    ["stop", { ...at, nextBot: null }, /doesn't try again\.$/],
  ])("%s %o", (fail, about, says) => {
    expect(whatItDoes(fail, about)).toMatch(says);
  });
});
