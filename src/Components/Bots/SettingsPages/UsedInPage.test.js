/**
 * Used in (DASH-338, screen map 24 and W2): a bot on two teams lists both,
 * each with its place and what the team adds, and two teams in one work
 * folder show a warning, never a block.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { UsedInPage } from "./UsedInPage";

const cf = { id: 1, name: "Code Factory" };
const probe = { id: 2, name: "Probe" };
const ROWS = [
  {
    key: "1",
    team: "Code Factory",
    workflow: "Fix DASH bugs",
    step: 5,
    lead: false,
    place: "step 5 of Fix DASH bugs",
    ws: cf,
  },
  {
    key: "2",
    team: "Probe",
    workflow: "Weekly triage",
    step: 2,
    lead: false,
    place: "step 2 of Weekly triage",
    ws: probe,
  },
];
const FACTS = {
  1: {
    shared: { folder: "~/Code/dash", repos: ["dash-core", "dash-electron"] },
  },
  2: { shared: { folder: "~/Code/dash", repos: ["dash-registry"] } },
};

describe("UsedInPage", () => {
  it("every team, its place and what it adds, with Open; W2's warning", () => {
    const open = jest.fn();
    render(
      <UsedInPage
        bot={{ id: "co", name: "Coder" }}
        rows={ROWS}
        facts={FACTS}
        onOpenInBotsView={open}
      />,
    );
    expect(
      screen.getByText("Code Factory · step 5 of Fix DASH bugs"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Works in dash-core, dash-electron · ~/Code/dash"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Probe · step 2 of Weekly triage"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Works in dash-registry · ~/Code/dash"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("used-in-shared-folder")).toHaveTextContent(
      "Code Factory and Probe both use ~/Code/dash. If both teams run a job at the same time, they can overwrite each other's changes.",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Open Coder on Probe" }),
    );
    expect(open).toHaveBeenCalledWith(probe, "co");
  });

  it("different folders: no warning; no teams: on no dashboard", () => {
    const { rerender } = render(
      <UsedInPage
        bot={{ id: "co", name: "Coder" }}
        rows={ROWS}
        facts={{ 1: FACTS[1], 2: { shared: { folder: "~/Code/probe" } } }}
      />,
    );
    expect(screen.queryByTestId("used-in-shared-folder")).toBeNull();
    // Open with no host: asks the app to open that dashboard's team.
    const heard = jest.fn();
    window.addEventListener("dash:open-bots-view", heard);
    fireEvent.click(
      screen.getByRole("button", { name: "Open Coder on Probe" }),
    );
    window.removeEventListener("dash:open-bots-view", heard);
    expect(heard.mock.calls[0][0].detail).toEqual({
      workspaceId: 2,
      botId: null,
    });
    rerender(<UsedInPage bot={{ id: "d", name: "Docs helper" }} rows={[]} />);
    expect(
      screen.getByText(
        "Docs helper is on no dashboard: you talk to it directly.",
      ),
    ).toBeInTheDocument();
  });
});
