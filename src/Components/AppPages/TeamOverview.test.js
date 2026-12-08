/**
 * TeamOverview (DASH-120, DASH-297): a team's settings read top to bottom:
 * Needs you, Set up this team (while a step is left), Work, How jobs run,
 * Team skills, then the bots.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { TeamOverview } from "./TeamOverview";
import { _resetSetupStore, rememberSetupCheck } from "../Bots/teamSetupStore";

afterEach(() => {
  delete window.mainApi;
  _resetSetupStore();
});

const bots = [
  {
    id: "b1",
    name: "Workspace Bot",
    workspaceId: "7",
    settings: [{ name: "workFolder", label: "Work folder", required: true }],
  },
  { id: "b2", name: "Coder", workspaceId: "7" },
];

it("puts the Set up checklist first, then How jobs run, then the bots", () => {
  window.mainApi = { bots: {} };
  const team = {
    key: "team:7",
    kind: "team",
    name: "My team",
    workspace: { id: "7", name: "My team" },
    lead: null,
    allMembers: bots,
  };
  const { container } = render(<TeamOverview team={team} />);
  const text = container.textContent;
  const a = text.indexOf("Set up this team");
  const b = text.indexOf("How jobs run");
  const c = text.indexOf("Bots on this team");
  expect(a).toBeGreaterThan(-1);
  expect(a).toBeLessThan(b);
  expect(b).toBeLessThan(c);
  expect(screen.getByTestId("team-setup")).toContainElement(
    screen.getByTestId("team-setup-checklist"),
  );
  // The checklist says what the banner did.
  expect(screen.queryByTestId("team-setup-banner")).toBeNull();
});

describe("TeamOverview — Team settings on Settings › Bots (DASH-297)", () => {
  const team = {
    key: "team:7",
    kind: "team",
    name: "Code Factory",
    workspace: { id: "7", name: "Code Factory" },
    lead: { id: "lead7", name: "Code Factory Lead", role: "lead" },
    allMembers: [{ id: "b2", name: "Coder", workspaceId: "7" }],
  };

  it("its header: the team's icon, Team settings, its name and buttons", () => {
    window.mainApi = { bots: {} };
    const onOpenDashboard = jest.fn();
    render(
      <TeamOverview
        team={team}
        onOpenDashboard={onOpenDashboard}
        onOpenConversation={() => {}}
      />,
    );
    const header = screen.getByTestId("team-settings-header");
    expect(header).toContainElement(screen.getAllByTestId("team-icon")[0]);
    expect(header).toHaveTextContent("Team settings");
    expect(
      screen.getByRole("heading", { level: 1, name: "Code Factory" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open dashboard" }));
    expect(onOpenDashboard).toHaveBeenCalledWith(team.workspace);
    expect(
      screen.getByRole("button", { name: "Open conversation" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("nothing-waiting")).toHaveTextContent(
      "Nothing waiting on you.",
    );
  });

  it("all set up: no checklist, and Check setup and self-test brings it back", async () => {
    window.mainApi = {
      bots: {
        getTeamSettings: jest
          .fn()
          .mockResolvedValue({ lastTest: { at: "2026-12-01T10:00:00Z" } }),
        getTeamValues: jest
          .fn()
          .mockResolvedValue({ declared: [], values: {} }),
      },
    };
    rememberSetupCheck("7", { ok: true, problems: [] });
    render(<TeamOverview team={team} />);
    const done = await screen.findByTestId("setup-done-row");
    expect(screen.queryByTestId("team-setup-checklist")).toBeNull();
    // It sits under How jobs run.
    expect(screen.getByTestId("team-job-settings")).toContainElement(done);
    fireEvent.click(
      within(done).getByRole("button", { name: "Check setup and self-test" }),
    );
    const checklist = screen.getByTestId("team-setup-checklist");
    expect(
      within(checklist).getByRole("button", { name: "Check setup" }),
    ).toBeInTheDocument();
    expect(
      within(checklist).getByRole("button", { name: "Run self-test" }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(checklist).getByRole("button", { name: "Hide steps" }),
    );
    expect(screen.queryByTestId("team-setup-checklist")).toBeNull();
  });

  it("Work saves from the page's one Save bar", async () => {
    const setTeamValues = jest.fn().mockResolvedValue({});
    window.mainApi = {
      bots: {
        getTeamValues: jest.fn().mockResolvedValue({
          declared: [{ name: "repos", label: "Repos" }],
          values: { repos: "trops/dash-core" },
        }),
        setTeamValues,
      },
    };
    const onDirtyChange = jest.fn();
    render(<TeamOverview team={team} onDirtyChange={onDirtyChange} />);
    const work = await screen.findByTestId("team-settings-panel");
    expect(work).toHaveAttribute("aria-label", "Work");
    fireEvent.change(within(work).getByLabelText("Repos"), {
      target: { value: "trops/dash-react" },
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(
      within(work).queryByRole("button", { name: "Save settings" }),
    ).toBeNull();
    const bar = screen.getByTestId("team-save-bar");
    expect(bar).toHaveTextContent("Unsaved changes");
    fireEvent.click(within(bar).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(setTeamValues).toHaveBeenCalledWith("7", {
        values: { repos: "trops/dash-react" },
      }),
    );
    await waitFor(() => expect(bar).toHaveTextContent("No unsaved changes"));
  });

  it("a bot's row in the table opens its window", () => {
    window.mainApi = { bots: {} };
    const onPickBot = jest.fn();
    render(<TeamOverview team={team} onPickBot={onPickBot} />);
    fireEvent.click(screen.getByRole("button", { name: "Coder" }));
    expect(onPickBot).toHaveBeenCalledWith("b2");
  });
});
