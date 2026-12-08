import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NotificationsPage } from "./NotificationsPage";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: {
    resolve: jest.fn((component) =>
      component === "ai-built.report.Report"
        ? {
            name: "Report",
            notifications: [
              {
                key: "ready",
                displayName: "Report ready",
                defaultEnabled: true,
              },
              { key: "failed", displayName: "Report failed" },
            ],
          }
        : null,
    ),
  },
}));

const workspace = {
  id: 7,
  layout: [
    { id: 3, uuid: "7-r-3", component: "ai-built.report.Report" },
    { id: 4, uuid: "7-n-4", component: "trops.dash.Notes" },
  ],
};

afterEach(() => {
  delete window.mainApi;
});

describe("Dashboard settings › Notifications", () => {
  it("a switch per kind, written right away; Disable all for the ones shown", async () => {
    const setPreferences = jest.fn();
    window.mainApi = {
      notifications: {
        getPreferences: jest.fn().mockResolvedValue({ instances: {} }),
        setPreferences,
      },
    };
    render(<NotificationsPage workspace={workspace} />);
    const ready = await screen.findByLabelText("Report: Report ready");
    expect(ready).toBeChecked();
    expect(screen.getByLabelText("Report: Report failed")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Report: Report failed"));
    expect(setPreferences).toHaveBeenCalledWith("7-r-3", { failed: true });
    fireEvent.click(screen.getByText("Disable all"));
    expect(setPreferences).toHaveBeenLastCalledWith("7-r-3", {
      ready: false,
      failed: false,
    });
    await waitFor(() =>
      expect(screen.getByLabelText("Report: Report ready")).not.toBeChecked(),
    );
  });

  it("the search narrows the widgets", async () => {
    window.mainApi = {
      notifications: {
        getPreferences: jest.fn().mockResolvedValue({ instances: {} }),
        setPreferences: jest.fn(),
      },
    };
    render(<NotificationsPage workspace={workspace} />);
    await screen.findByLabelText("Report: Report ready");
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("No widget matches.")).toBeInTheDocument();
  });

  it("while editing, each widget goes to the edit panel", () => {
    const onEditInPanel = jest.fn();
    render(
      <NotificationsPage workspace={workspace} onEditInPanel={onEditInPanel} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Edit Report in panel" }),
    );
    expect(onEditInPanel).toHaveBeenCalledWith(
      expect.objectContaining({ uuid: "7-r-3", section: "notifications" }),
    );
  });
});
