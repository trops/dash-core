/**
 * Dashboard settings › Listeners by event (DASH-289; dash-react's
 * `Screens/Dashboard settings › Listeners`): events with their senders on
 * the left, the picked event's listeners ticked on the right, staged until
 * Save; a removed sender's event says so with "Unwire all".
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { DashboardConfigModal } from "./DashboardConfigModal";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn().mockReturnValue(null),
  },
}));

const configs = {
  "trops.jira.OpenTickets": {
    name: "Open tickets",
    events: ["ticketSelected"],
    eventHandlers: ["onSprintSelected"],
  },
  "trops.github.PullRequests": {
    name: "Pull requests",
    events: ["prSelected"],
    eventHandlers: ["onTicketSelected"],
  },
  "trops.dash.Notes": { name: "Notes", events: [] },
};
const widget = (id, component, listeners) => ({
  id,
  component,
  dashboardId: 7,
  ...(listeners ? { listeners } : {}),
});
const dashboard = (extra = {}) => ({
  id: 7,
  name: "Code Factory",
  layout: [
    widget(1, "trops.jira.OpenTickets", {
      // Saved: sprintSelected from a chart that was removed.
      onSprintSelected: ["trops.jira.SprintChart[5].sprintSelected"],
    }),
    widget(2, "trops.github.PullRequests", {
      onTicketSelected: ["trops.jira.OpenTickets[1].ticketSelected"],
    }),
  ],
  ...extra,
});

function renderListeners(workspace = dashboard(), props = {}) {
  window.mainApi = {
    bots: {
      list: jest.fn().mockResolvedValue([]),
      listToolSources: jest.fn().mockResolvedValue([]),
    },
  };
  const onSaveListeners = jest.fn();
  const setIsOpen = jest.fn();
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={setIsOpen}
      workspace={workspace}
      appProviders={{}}
      getWidgetRequirements={() => []}
      getWidgetConfig={(c) => configs[c] || null}
      onSaveBindings={() => {}}
      onSaveListeners={onSaveListeners}
      initialTab="listeners"
      {...props}
    />,
  );
  return { onSaveListeners, setIsOpen };
}
const ev = (key) => screen.getByTestId(`event-${key}`);
const changes = () => screen.getByTestId("dashboard-settings-changes");
// The picked event: the "When this happens" row marked current.
const pickedEvent = () =>
  screen.getByTestId("listeners-events").querySelector('[aria-current="true"]');

const menuItem = (name) =>
  within(screen.getAllByRole("navigation")[0]).getByRole("button", {
    name: new RegExp(`^${name}`),
  });

afterEach(() => {
  delete window.mainApi;
});

describe("Listeners — by event", () => {
  it("lists each event with its sender; wired ones first, with their counts", async () => {
    renderListeners();
    const events = await screen.findByTestId("listeners-events");
    const titles = within(events)
      .getAllByTestId(/^event-/)
      .map((r) => r.getAttribute("data-testid"));
    expect(titles.slice(0, 2)).toEqual([
      "event-trops.jira.OpenTickets|1|ticketSelected",
      "event-trops.jira.SprintChart|5|sprintSelected",
    ]);
    expect(
      within(ev("trops.jira.SprintChart|5|sprintSelected")).getByText(
        "from Sprint chart (removed)",
      ),
    ).toBeInTheDocument();
    expect(
      within(ev("trops.jira.OpenTickets|1|ticketSelected")).getByText("1"),
    ).toBeInTheDocument();
  });

  it("opens on the event whose sender is gone, with Unwire all", async () => {
    renderListeners();
    await screen.findByTestId("listeners-detail");
    expect(pickedEvent()).toHaveTextContent("sprintSelected");
    expect(
      screen.getByText("Sprint chart was removed, so nothing sends this."),
    ).toBeInTheDocument();
    // The menu marks Listeners while stale wiring is left.
    expect(menuItem("Wiring")).toHaveAttribute("data-attention", "true");
  });

  it("Unwire all stages the removal; Save sends it", async () => {
    const { onSaveListeners } = renderListeners();
    fireEvent.click(await screen.findByRole("button", { name: "Unwire all" }));
    expect(changes()).toHaveTextContent("1 unsaved change");
    expect(screen.queryByText(/was removed, so nothing sends this/)).toBeNull();
    expect(menuItem("Wiring")).not.toHaveAttribute("data-attention");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveListeners).toHaveBeenCalledWith({
      adds: [],
      removes: [
        expect.objectContaining({
          receiverItemId: "1",
          handlerName: "onSprintSelected",
          sourceComponent: "trops.jira.SprintChart",
          sourceItemId: "5",
          eventName: "sprintSelected",
        }),
      ],
    });
  });

  it("picking an event shows its listeners, ticked when wired, not its sender", async () => {
    renderListeners();
    fireEvent.click(
      within(await screen.findByTestId("listeners-events")).getByText(
        "ticketSelected",
      ),
    );
    expect(pickedEvent()).toHaveTextContent("ticketSelected");
    const detail = screen.getByTestId("listeners-detail");
    expect(
      within(detail).getByLabelText(
        "Pull requests onTicketSelected listens to ticketSelected",
      ),
    ).toBeChecked();
    // Open tickets sends it, so it isn't offered as a listener.
    expect(within(detail).queryByText("Open tickets")).toBeNull();
  });

  it("unticking and ticking stage a remove and an add; Discard restores", async () => {
    const { onSaveListeners } = renderListeners();
    fireEvent.click(
      within(await screen.findByTestId("listeners-events")).getByText(
        "prSelected",
      ),
    );
    const add = screen.getByLabelText(
      "Open tickets onSprintSelected listens to prSelected",
    );
    expect(add).not.toBeChecked();
    fireEvent.click(add);
    expect(add).toBeChecked();
    expect(changes()).toHaveTextContent("1 unsaved change");
    expect(
      within(ev("trops.github.PullRequests|2|prSelected")).getByText("1"),
    ).toBeInTheDocument();
    // Untick it again: the staged add is cancelled, not queued twice.
    fireEvent.click(add);
    expect(changes()).toHaveTextContent("No unsaved changes");

    fireEvent.click(add);
    fireEvent.click(
      within(screen.getByTestId("listeners-events")).getByText(
        "ticketSelected",
      ),
    );
    fireEvent.click(
      screen.getByLabelText(
        "Pull requests onTicketSelected listens to ticketSelected",
      ),
    );
    expect(changes()).toHaveTextContent("2 unsaved changes");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(changes()).toHaveTextContent("No unsaved changes");
    expect(
      screen.getByLabelText(
        "Pull requests onTicketSelected listens to ticketSelected",
      ),
    ).toBeChecked();
    expect(onSaveListeners).not.toHaveBeenCalled();
  });

  it("switching pages keeps staged listener changes", async () => {
    const { onSaveListeners } = renderListeners();
    fireEvent.click(
      within(await screen.findByTestId("listeners-events")).getByText(
        "prSelected",
      ),
    );
    fireEvent.click(
      screen.getByLabelText(
        "Open tickets onSprintSelected listens to prSelected",
      ),
    );
    fireEvent.click(menuItem("Widgets"));
    fireEvent.click(menuItem("Dependencies"));
    expect(changes()).toHaveTextContent("1 unsaved change");
    fireEvent.click(menuItem("Wiring"));
    fireEvent.click(
      within(screen.getByTestId("listeners-events")).getByText("prSelected"),
    );
    expect(
      screen.getByLabelText(
        "Open tickets onSprintSelected listens to prSelected",
      ),
    ).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveListeners.mock.calls[0][0].adds).toEqual([
      expect.objectContaining({
        receiverItemId: "1",
        receiverComponent: "trops.jira.OpenTickets",
        handlerName: "onSprintSelected",
        sourceComponent: "trops.github.PullRequests",
        sourceItemId: "2",
        eventName: "prSelected",
      }),
    ]);
  });

  it("closing with staged listener changes asks first", async () => {
    const { setIsOpen } = renderListeners();
    fireEvent.click(await screen.findByRole("button", { name: "Unwire all" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(setIsOpen).not.toHaveBeenCalled();
    expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
      "Your changes to Code Factory haven't been saved.",
    );
  });

  it("while the dashboard is edited, Listeners is still edited by event", async () => {
    renderListeners(dashboard(), { onEditInPanel: () => {} });
    expect(await screen.findByTestId("listeners-page")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Saved with your dashboard edits; Cancel there undoes them.",
      ),
    ).toBeInTheDocument();
  });

  it("a long list shows the first events, Show N more, and a search", async () => {
    const many = Array.from({ length: 14 }, (_, i) => `event${i}`);
    configs["trops.dash.Many"] = { name: "Many", events: many };
    renderListeners(
      dashboard({
        layout: [...dashboard().layout, widget(3, "trops.dash.Many")],
      }),
    );
    const events = await screen.findByTestId("listeners-events");
    expect(within(events).getAllByTestId(/^event-/)).toHaveLength(10);
    fireEvent.click(screen.getByTestId("events-more"));
    expect(within(events).getAllByTestId(/^event-/).length).toBeGreaterThan(10);
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Find an event or a sender" }),
      { target: { value: "event13" } },
    );
    expect(within(events).getAllByTestId(/^event-/)).toHaveLength(1);
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Find an event or a sender" }),
      { target: { value: "zzz" } },
    );
    expect(within(events).getByText("No event matches.")).toBeInTheDocument();
    delete configs["trops.dash.Many"];
  });
});

describe("Listeners — review fixes", () => {
  it("a removed sender's event offers no new listeners, only what's wired", async () => {
    renderListeners();
    const detail = await screen.findByTestId("listeners-detail");
    expect(pickedEvent()).toHaveTextContent("sprintSelected");
    expect(
      within(detail).getByLabelText(
        "Open tickets onSprintSelected listens to sprintSelected",
      ),
    ).toBeChecked();
    expect(within(detail).queryByText("Pull requests")).toBeNull();
  });

  it("Unwire all keeps the picked event instead of jumping", async () => {
    renderListeners();
    fireEvent.click(await screen.findByRole("button", { name: "Unwire all" }));
    expect(pickedEvent()).toHaveTextContent("sprintSelected");
    expect(
      screen.getByLabelText(
        "Open tickets onSprintSelected listens to sprintSelected",
      ),
    ).not.toBeChecked();
  });

  it("switching pages keeps the picked event", async () => {
    renderListeners();
    fireEvent.click(
      within(await screen.findByTestId("listeners-events")).getByText(
        "prSelected",
      ),
    );
    fireEvent.click(menuItem("Widgets"));
    fireEvent.click(menuItem("Wiring"));
    expect(pickedEvent()).toHaveTextContent("prSelected");
  });
});

describe("Listeners — empty", () => {
  it("nothing can listen and nothing is wired: says so", async () => {
    renderListeners({
      id: 7,
      name: "Notes",
      layout: [widget(4, "trops.dash.Notes")],
    });
    expect(
      await screen.findByText(
        "No widget on this dashboard can listen for events yet.",
      ),
    ).toBeInTheDocument();
  });

  it("an empty dashboard: nothing to wire", async () => {
    renderListeners({ id: 7, name: "Empty", layout: [] });
    expect(await screen.findByTestId("listeners-empty")).toBeInTheDocument();
  });
});
