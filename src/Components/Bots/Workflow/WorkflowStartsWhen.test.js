/**
 * DASH-67 — the Starts when card's schedule: every N minutes or hours on
 * picked days, and a cron the board can't show kept under Advanced.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { StartsWhen } from "./WorkflowStartsWhen";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: { config: () => null },
}));

function setup(cron) {
  const entry = {
    id: "triage",
    name: "Triage",
    schedules: cron ? [{ cron, prompt: "Go" }] : [],
    subscriptions: [],
  };
  const saveAll = jest.fn().mockResolvedValue({});
  render(
    <StartsWhen
      workspace={null}
      entry={entry}
      teamIds={new Set(["triage"])}
      queue={false}
      otherFlows={[]}
      onQueue={() => {}}
      saveAll={saveAll}
      latest={async () => entry}
    />,
  );
  return { saveAll };
}

const savedCrons = (saveAll) =>
  saveAll.mock.calls.map(([saves]) => saves[0].schedules[0]?.cron ?? null);

describe("On a schedule (DASH-67)", () => {
  it("keeps a cron it can't show, under Advanced, without saving", async () => {
    const { saveAll } = setup("0 9 1 * *");
    expect(
      screen.getByRole("switch", {
        name: "On a schedule on the schedule 0 9 1 * *",
      }),
    ).toBeChecked();
    expect(screen.getByLabelText("Cron")).toHaveValue("0 9 1 * *");
    expect(screen.queryByLabelText("Repeat")).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(saveAll).not.toHaveBeenCalled();
  });

  it("saves a cron typed under Advanced only when it is one", async () => {
    const { saveAll } = setup("0 9 1 * *");
    fireEvent.change(screen.getByLabelText("Cron"), {
      target: { value: "every morning" },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(saveAll).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Cron"), {
      target: { value: "0 8 1,15 * *" },
    });
    await waitFor(() => expect(savedCrons(saveAll)).toEqual(["0 8 1,15 * *"]));
  });

  it("picking Every 15 Minutes saves */15 * * * *; ranges are checked", async () => {
    const { saveAll } = setup("0 9 * * *");
    expect(screen.queryByLabelText("Cron")).toBeNull();
    fireEvent.change(screen.getByLabelText("Repeat"), {
      target: { value: "every" },
    });
    await waitFor(() => expect(savedCrons(saveAll)).toEqual(["*/10 * * * *"]));
    fireEvent.change(screen.getByLabelText("Every"), {
      target: { value: "15" },
    });
    await waitFor(() =>
      expect(savedCrons(saveAll)).toEqual(["*/10 * * * *", "*/15 * * * *"]),
    );
    fireEvent.change(screen.getByLabelText("Unit"), {
      target: { value: "hours" },
    });
    await waitFor(() => expect(savedCrons(saveAll)[2]).toBe("0 */15 * * *"));
    // Out of range for hours: nothing saved, the range is said.
    fireEvent.change(screen.getByLabelText("Every"), {
      target: { value: "30" },
    });
    expect(screen.getByText("1 to 23")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(saveAll).toHaveBeenCalledTimes(3);
  });

  it("pressing the words turns on every 10 minutes on weekdays", async () => {
    const { saveAll } = setup(null);
    expect(screen.queryByLabelText("Repeat")).toBeNull();
    fireEvent.click(screen.getByText("On a schedule"));
    expect(
      screen.getByRole("switch", {
        name: "On a schedule Every 10 minutes on weekdays",
      }),
    ).toBeChecked();
    expect(screen.getByLabelText("Repeat")).toHaveValue("every");
    expect(screen.getByLabelText("Every")).toHaveValue("10");
    expect(screen.getByLabelText("Unit")).toHaveValue("minutes");
    expect(screen.getByRole("button", { name: "Friday" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Advanced: cron ›")).toBeInTheDocument();
    await waitFor(() =>
      expect(savedCrons(saveAll)).toEqual(["*/10 * * * 1-5"]),
    );
  });

  it("the words are the row's button, and pressing it turns it on", async () => {
    const { saveAll } = setup(null);
    // A press by the words finds a button to press (the screen's pictures
    // press "On a schedule" that way), not plain text.
    const row = screen.getByRole("button", { name: "On a schedule" });
    expect(row).toContainElement(screen.getByText("On a schedule"));
    fireEvent.click(row);
    expect(
      screen.getByRole("button", {
        name: "On a schedule Every 10 minutes on weekdays",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("switch", {
        name: "On a schedule Every 10 minutes on weekdays",
      }),
    ).toBeChecked();
    expect(screen.getByLabelText("Repeat")).toHaveValue("every");
    await waitFor(() =>
      expect(savedCrons(saveAll)).toEqual(["*/10 * * * 1-5"]),
    );
  });

  it("pressing a day under the row doesn't turn the schedule off", () => {
    setup("*/10 * * * 1-5");
    fireEvent.click(screen.getByRole("button", { name: "Monday" }));
    expect(
      screen.getByRole("switch", { name: /^On a schedule/ }),
    ).toBeChecked();
  });

  it("reads an every-N schedule back into the controls", () => {
    setup("0 */2 * * 1-5");
    expect(
      screen.getByRole("switch", {
        name: "On a schedule Every 2 hours on weekdays",
      }),
    ).toBeChecked();
    expect(screen.getByLabelText("Repeat")).toHaveValue("every");
    expect(screen.getByLabelText("Every")).toHaveValue("2");
    expect(screen.getByLabelText("Unit")).toHaveValue("hours");
    expect(screen.getByRole("button", { name: "Saturday" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});
