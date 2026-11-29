/**
 * DASH-182 — a bot's primary controls (Run now, Turn on / Pause, Stop while
 * running) show in the panel beside the team diagram at its narrowest
 * width, and work there; they come before the secondary actions in BotPage.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";

let mockContacts;
jest.mock("./useBotContacts", () => ({
  useBotContacts: () => mockContacts,
}));

import { TeamConnectionsPanel } from "./TeamConnectionsPanel";
import { BotRunButtons } from "./BotRunControls";
import { DIAGRAM_MIN, PANEL_MIN } from "./botPanelWidth";

const BOT = { id: "t1", name: "Ticket Bot", workspaceId: null };
const LEAD = { id: "lead", name: "Factory Lead", role: "lead", workspaceId: 7 };
const CONNECTIONS = {
  getsWorkFrom: [],
  events: [],
  toolEvents: [],
  helpers: [],
};

function setup({ bot = BOT, contacts = {} } = {}) {
  mockContacts = {
    loading: false,
    bots: [BOT, LEAD],
    running: [],
    paused: new Set(),
    budgets: {},
    stop: jest.fn(),
    setBotPaused: jest.fn().mockResolvedValue(undefined),
    ...contacts,
  };
  const botsApi = { run: jest.fn().mockResolvedValue({ status: "ok" }) };
  window.mainApi = { bots: botsApi };
  // The narrowest the panel goes: PANEL_MIN beside a diagram at its minimum.
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: PANEL_MIN + DIAGRAM_MIN,
  });
  render(
    <TeamConnectionsPanel
      bot={bot}
      connections={bot.role === "lead" ? null : CONNECTIONS}
      scroll
      room={PANEL_MIN + DIAGRAM_MIN}
      onClose={() => {}}
      onOpenPage={() => {}}
    />,
  );
  return { botsApi };
}

afterEach(() => {
  delete window.mainApi;
});

describe("the panel beside the team diagram, at its minimum width", () => {
  it("shows Run now and Pause, and Run now runs the bot", async () => {
    const { botsApi } = setup();
    const controls = screen.getByTestId("bot-run-controls");
    fireEvent.click(within(controls).getByRole("button", { name: "Run now" }));
    await waitFor(() => expect(botsApi.run).toHaveBeenCalledWith("t1"));
    expect(await screen.findByTestId("bot-run-status")).toHaveTextContent(
      "It worked.",
    );
    expect(
      within(controls).getByRole("button", { name: "Pause" }),
    ).toBeInTheDocument();
  });

  it("Pause pauses it; a paused bot shows Turn on", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(mockContacts.setBotPaused).toHaveBeenCalledWith("t1", true);
  });

  it("a paused bot: Turn on", () => {
    setup({ contacts: { paused: new Set(["t1"]) } });
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(mockContacts.setBotPaused).toHaveBeenCalledWith("t1", false);
  });

  it("while it runs: Stop, and Run now waits", () => {
    setup({ contacts: { running: [{ id: "t1" }] } });
    expect(screen.getByRole("button", { name: "Run now" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(mockContacts.stop).toHaveBeenCalledWith("t1");
  });

  it("the lead has no run controls (it's talked to)", () => {
    setup({ bot: LEAD });
    expect(screen.queryByTestId("bot-run-controls")).toBeNull();
  });
});

describe("BotRunButtons", () => {
  it("is one group that never shrinks or wraps apart", () => {
    render(
      <BotRunButtons
        run={{ canRun: true, canPause: true, canStop: false, isPaused: false }}
      />,
    );
    const group = screen.getByTestId("bot-run-controls");
    expect(group).toHaveClass("flex-shrink-0", "flex-nowrap");
  });

  it("nothing to show: nothing", () => {
    const { container } = render(
      <BotRunButtons
        run={{ canRun: false, canPause: false, canStop: false }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
