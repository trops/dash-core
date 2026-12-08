/**
 * DASH-290 review — the team strip follows the team as useTeamBots loads
 * it: a bot paused somewhere else (its own window, the Bots page, MCP)
 * shows on the strip. The main process says so with a bot list change
 * (botController.pauseBot / resumeBot), and useTeamBots reads the team
 * again.
 */
import React from "react";
import "@testing-library/jest-dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useTeamBots } from "./useTeamBots";
import { TeamStrip } from "./TeamStrip";

const WS = { id: 7, name: "Probe" };
const BOTS = [
  { id: "l1", name: "Probe Lead", role: "lead", workspaceId: 7 },
  { id: "b1", name: "Home Bot", workspaceId: 7 },
  { id: "b2", name: "Brief Bot", workspaceId: 7 },
];

function Host() {
  const team = useTeamBots(7);
  return <TeamStrip workspace={WS} team={team} />;
}

let listChanged;
let pausedBots;
beforeEach(() => {
  listChanged = [];
  pausedBots = [];
  window.mainApi = {
    bots: {
      list: jest.fn(async () => BOTS),
      listRunning: jest.fn(async () => []),
      getPauseState: jest.fn(async () => ({ global: false, bots: pausedBots })),
      listApprovals: jest.fn(async () => []),
      getRuns: jest.fn(async () => []),
      onListChanged: (cb) => {
        listChanged.push(cb);
        return listChanged.length;
      },
      removeListener: () => {},
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

describe("the team strip and pauses made elsewhere", () => {
  it("shows Paused when the team's bots are paused somewhere else, and back on when resumed", async () => {
    render(<Host />);
    expect(await screen.findByText("Probe team · 3 bots")).toBeInTheDocument();
    expect(screen.getByLabelText("Pause")).toBeInTheDocument();
    expect(screen.queryByText("Paused")).toBeNull();

    // Paused in another window: the main process broadcasts a list change.
    pausedBots = ["b1", "b2"];
    await act(async () => {
      listChanged.forEach((cb) => cb({}));
    });
    await waitFor(() => expect(screen.getByText("Paused")).toBeInTheDocument());
    expect(screen.getByLabelText("Resume")).toBeInTheDocument();

    pausedBots = [];
    await act(async () => {
      listChanged.forEach((cb) => cb({}));
    });
    await waitFor(() => expect(screen.queryByText("Paused")).toBeNull());
    expect(screen.getByLabelText("Pause")).toBeInTheDocument();
  });
});
