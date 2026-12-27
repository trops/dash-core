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
    const list = within(screen.getByTestId("listeners-events"));
    expect(list.getByText("Bots")).toBeInTheDocument();
    expect(list.getByText("Inbox")).toBeInTheDocument();
    expect(screen.queryByText(/^Elsewhere/)).toBeNull();
    fireEvent.click(within(event).getByText("Completed"));
    expect(screen.getByText("When Inbox completes")).toBeInTheDocument();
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

  it("counts the bots that send when nothing can listen", async () => {
    // The widget sends only what every widget sends: nothing for the workflow to start on (DASH-316).
    window.mainApi = {
      bots: {
        list: jest.fn().mockResolvedValue([
          { id: "b1", name: "A", ref: "local/a", workspaceId: "7" },
          { id: "b2", name: "B", ref: "local/b", workspaceId: "7" },
        ]),
        listToolSources: jest.fn().mockResolvedValue([]),
      },
    };
    render(
      <DashboardConfigModal
        isOpen
        setIsOpen={() => {}}
        workspace={workspace}
        appProviders={{}}
        getWidgetRequirements={() => []}
        getWidgetConfig={() => null}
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

  it("the workflow starts on a widget's event: ticked, saved on its first bot (DASH-316)", async () => {
    const save = jest.fn().mockResolvedValue({});
    window.mainApi = {
      bots: {
        list: jest
          .fn()
          .mockResolvedValue([
            { id: "b1", name: "Triage", ref: "local/a", workspaceId: "7" },
          ]),
        listToolSources: jest.fn().mockResolvedValue([]),
        getTeamSettings: jest
          .fn()
          .mockResolvedValue({ workflowName: "Fix DASH bugs" }),
        save,
      },
    };
    const emitterOnly = {
      "trops.gmail.GmailInbox": { name: "Gmail Inbox", events: ["sent"] },
    };
    const setIsOpen = jest.fn();
    render(
      <DashboardConfigModal
        isOpen
        setIsOpen={setIsOpen}
        workspace={workspace}
        appProviders={{}}
        getWidgetRequirements={() => []}
        getWidgetConfig={(c) => emitterOnly[c] || null}
        onSaveBindings={() => {}}
        onSaveListeners={() => {}}
        initialTab="listeners"
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Show events from Gmail Inbox",
      }),
    );
    const row = await screen.findByTestId("listener-workflow");
    expect(
      within(row).getByText("Start a job in Fix DASH bugs"),
    ).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("checkbox"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    const saved = save.mock.calls[0][0];
    expect(saved.id).toBe("b1");
    expect(saved.subscriptions).toEqual([
      expect.objectContaining({
        eventType: "trops.gmail.GmailInbox[2].sent",
        source: expect.objectContaining({ kind: "widget", event: "sent" }),
      }),
    ]);
  });

  it("the lead gets a widget's event as a message: ticked, saved on the lead alone (TEAM-019)", async () => {
    const save = jest.fn().mockResolvedValue({});
    window.mainApi = {
      bots: {
        list: jest.fn().mockResolvedValue([
          { id: "b1", name: "Triage", ref: "local/a", workspaceId: "7" },
          {
            id: "l1",
            name: "Planner",
            ref: "local/l",
            role: "lead",
            workspaceId: "7",
          },
        ]),
        listToolSources: jest.fn().mockResolvedValue([]),
        getTeamSettings: jest.fn().mockResolvedValue({}),
        save,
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
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Show events from Gmail Inbox",
      }),
    );
    const row = await screen.findByTestId("listener-lead");
    expect(within(row).getByText("Message Planner")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("checkbox"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    expect(screen.getAllByText("1 wired").length).toBeGreaterThan(0);
    // Discard unticks it; ticked again, Save keeps it on the lead.
    fireEvent.click(screen.getByText("Discard"));
    expect(within(row).getByRole("checkbox")).not.toBeChecked();
    fireEvent.click(within(row).getByRole("checkbox"));
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatchObject({
      id: "l1",
      subscriptions: [{ eventType: "trops.gmail.GmailInbox[2].sent" }],
    });
  });
});
