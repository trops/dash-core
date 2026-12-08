import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { NotificationsList } from "./ConfigLists";

/**
 * Dashboard settings' whole-dashboard lists (consolidation Phase 3P): who
 * notifies, each widget handed to the edit panel. (ListenersMap went with
 * DASH-289: Listeners are edited by event in both modes.)
 */

describe("NotificationsList", () => {
  test("each widget, what it notifies about, and Edit in panel", () => {
    const onEditInPanel = jest.fn();
    render(
      <NotificationsList
        widgets={[
          {
            uuid: "7-r-3",
            component: "ai-built.report.Report",
            itemId: 3,
            title: "Daily Report",
            notifications: [
              { key: "ready", displayName: "Report ready" },
              { key: "failed", displayName: "Report failed" },
            ],
          },
        ]}
        onEditInPanel={onEditInPanel}
      />,
    );
    expect(
      screen.getByText("Report ready · Report failed"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Edit Daily Report in panel" }),
    );
    expect(onEditInPanel).toHaveBeenCalledWith({
      uuid: "7-r-3",
      component: "ai-built.report.Report",
      itemId: 3,
      section: "notifications",
    });
  });

  test("no widget notifies: says so", () => {
    render(<NotificationsList onEditInPanel={() => {}} />);
    expect(
      screen.getByText("No widget on this dashboard sends notifications."),
    ).toBeInTheDocument();
  });
});
