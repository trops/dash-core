/**
 * Dashboard settings › Listeners — bots as senders (bot-teams TEAM-012;
 * by event since DASH-289): a bot's events are listed with it as sender,
 * and a widget handler ticked under one is saved as the bot's bus event
 * (`bot:<ref>[<botId>].<event>`).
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
import { DashboardConfigModal } from "./DashboardConfigModal";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn().mockReturnValue(null) },
}));

const workspace = {
  id: 7,
  name: "Daily Brief",
  layout: [
    {
      id: 2,
      component: "trops.gmail.GmailInbox",
      dashboardId: 7,
      title: "Gmail Inbox",
    },
  ],
};
const configs = {
  "trops.gmail.GmailInbox": {
    name: "Gmail Inbox",
    events: [],
    eventHandlers: ["refresh"],
  },
};

function setup() {
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue([
        {
          id: "bot_i",
          name: "Inbox",
          ref: "local/inbox",
          workspaceId: "7",
          mcpServers: [],
        },
        {
          id: "bot_x",
          name: "Elsewhere",
          ref: "local/elsewhere",
          workspaceId: "9",
          mcpServers: [],
        },
      ]),
      listToolSources: jest.fn().mockResolvedValue([]),
    },
  };
  const onSaveListeners = jest.fn();
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={() => {}}
      workspace={workspace}
      appProviders={{}}
      getWidgetRequirements={() => []}
      getWidgetConfig={(c) => configs[c] || null}
      onSaveBindings={() => {}}
      onSaveListeners={onSaveListeners}
      initialTab="listeners"
    />,
  );
  return { onSaveListeners };
}

afterEach(() => {
  delete window.mainApi;
});

describe("Listeners — bots as sources (TEAM-012)", () => {
  it("lists this dashboard's bots' events and saves the bot's bus event", async () => {
    const { onSaveListeners } = setup();
    // By event (DASH-289): the bot's "completed" with its sender.
    const event = await screen.findByTestId(
      "event-bot:local/inbox|bot_i|completed",
    );
    expect(within(event).getByText("Inbox (bot)")).toBeInTheDocument();
    expect(screen.queryByText("Elsewhere (bot)")).toBeNull();
    fireEvent.click(within(event).getByText("completed"));
    fireEvent.click(
      screen.getByLabelText("Gmail Inbox refresh listens to completed"),
    );
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSaveListeners).toHaveBeenCalled());
    expect(onSaveListeners.mock.calls[0][0].adds).toEqual([
      expect.objectContaining({
        receiverItemId: "2",
        handlerName: "refresh",
        sourceComponent: "bot:local/inbox",
        sourceItemId: "bot_i",
        eventName: "completed",
      }),
    ]);
  });

  it("counts bots apart from widgets when nothing can listen", async () => {
    window.mainApi = {
      bots: {
        list: jest.fn().mockResolvedValue([
          { id: "b1", name: "A", ref: "local/a", workspaceId: "7" },
          { id: "b2", name: "B", ref: "local/b", workspaceId: "7" },
        ]),
        listToolSources: jest.fn().mockResolvedValue([]),
      },
    };
    const emitterOnly = {
      "trops.gmail.GmailInbox": { name: "Gmail Inbox", events: ["sent"] },
    };
    render(
      <DashboardConfigModal
        isOpen
        setIsOpen={() => {}}
        workspace={workspace}
        appProviders={{}}
        getWidgetRequirements={() => []}
        getWidgetConfig={(c) => emitterOnly[c] || null}
        onSaveBindings={() => {}}
        onSaveListeners={() => {}}
        initialTab="listeners"
      />,
    );
    expect(
      await screen.findByText(
        "1 widget and 2 bots send events. Add a widget that listens to use them.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No widget on this dashboard can listen for events yet.",
      ),
    ).toBeInTheDocument();
  });
});
