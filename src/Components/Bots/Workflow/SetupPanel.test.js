/**
 * DASH-337 (the owner's call, 2026-12-15) — the Workflow's Setup panel:
 * each step's bot with what it needs (✓ / ✗), passing rows listed, and
 * fixes that open the app's own create/edit place (nothing is created in
 * the panel): Connect, Sign in, Fill in / Set in Team, Go to it; only Review
 * and turn on stays here. No test item, no test job, no Check again.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { SetupPanel } from "./SetupPanel";
import { setupGroups } from "./setupPanelView";
import { _resetSetupStore } from "../teamSetupStore";

const WS = { id: 7, name: "Code Factory" };
const triage = {
  id: "t",
  name: "Triage",
  settings: [{ name: "slack", label: "Slack account", required: true }],
  settingValues: { other: 1 },
  checks: { steps: [{ id: "s1", kind: "check", held: true, check: {} }] },
};
const coder = { id: "c", name: "Coder" };
const lead = { id: "l", name: "Planner", role: "lead" };

const needs = {
  bots: [
    {
      botId: "t",
      name: "Triage",
      items: [
        {
          key: "ai",
          kind: "ai-login",
          label: "AI model: Claude",
          ok: true,
          text: "Signed in",
        },
        {
          key: "setting:workRoot",
          kind: "setting",
          label: "Work folder",
          ok: false,
          text: "Empty",
          setting: "workRoot",
          owner: "team",
          type: "folder",
          need: "set:team:workRoot",
        },
        {
          key: "tracker:tickets",
          kind: "tracker",
          label: "Ticket source: Jira",
          ok: false,
          text: "Jira isn't connected",
          source: "jira",
          reason: "not-connected",
          need: "connect:jira",
          todo: "connect Jira",
        },
        {
          key: "setting:slack",
          kind: "setting",
          label: "Slack account",
          ok: false,
          text: "Empty",
          setting: "slack",
          owner: "bot",
          type: "text",
          need: "set:t:slack",
          todo: "fill in Slack account",
        },
        {
          key: "commands",
          kind: "commands",
          label: "Package commands",
          ok: false,
          text: "Off: npm test",
          need: "commands",
        },
      ],
    },
    {
      botId: "c",
      name: "Coder",
      items: [
        {
          key: "provider:GitHub",
          kind: "provider",
          label: "GitHub",
          ok: false,
          text: "Isn't working",
          provider: "GitHub",
          need: "provider:GitHub",
        },
      ],
    },
  ],
  team: [],
};
const CHECK = { ok: false, problems: [], off: [], needs };

let events;
function draw(props = {}) {
  const api = {
    save: jest.fn(async () => ({})),
    setTeamValues: jest.fn(async () => ({})),
    testTeam: jest.fn(),
    setTestItem: jest.fn(),
  };
  window.mainApi = { bots: api };
  const fns = {
    onClose: jest.fn(),
    onOpenBot: jest.fn(),
    onOpenSettings: jest.fn(),
    onOpenDashboardSettings: jest.fn(),
  };
  const groups = setupGroups({ check: CHECK, line: [lead, triage, coder] });
  render(
    <SetupPanel
      workspace={WS}
      bots={[triage, coder]}
      groups={groups}
      checking={false}
      checked
      {...fns}
      {...props}
    />,
  );
  return { api, ...fns };
}

beforeEach(() => {
  events = [];
  _resetSetupStore();
});
afterEach(() => {
  delete window.mainApi;
});

describe("the Setup panel", () => {
  it("each step's bot in workflow order with its rows; passing rows stay; no test job", () => {
    draw();
    expect(screen.getByText("Setup")).toBeInTheDocument();
    const t = within(screen.getByTestId("setup-group-t"));
    expect(t.getByText("Triage")).toBeInTheDocument();
    expect(t.getByText("4 to fix")).toBeInTheDocument();
    expect(t.getByText("AI model: Claude")).toBeInTheDocument();
    expect(t.getByText("Signed in")).toBeInTheDocument();
    expect(t.getByText("Jira isn't connected")).toBeInTheDocument();
    expect(screen.queryByTestId("setup-group-l")).toBeNull();
    expect(screen.getByTestId("setup-summary")).toHaveTextContent(
      "5 to fix. Fixing one fixes it for every bot that needs it.",
    );
    expect(screen.queryByText("Run a test job")).toBeNull();
    expect(screen.queryByText("Check again")).toBeNull();
    expect(screen.queryByText(/Item to run/)).toBeNull();
    expect(window.mainApi.bots.testTeam).not.toHaveBeenCalled();
  });

  it("Connect opens Settings › Providers adding that service; nothing is made here", () => {
    const on = (e) => events.push(e.detail);
    window.addEventListener("dash:open-settings-create-provider", on);
    const { onClose } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    window.removeEventListener("dash:open-settings-create-provider", on);
    expect(onClose).toHaveBeenCalled();
    expect(events).toEqual([{ type: "atlassian", providerClass: "mcp" }]);
  });

  it("Set in Team on a shared value opens Dashboard settings › Team", () => {
    const { onOpenDashboardSettings, onClose } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Set in Team" }));
    expect(onClose).toHaveBeenCalled();
    expect(onOpenDashboardSettings).toHaveBeenCalledWith("team");
    expect(screen.queryByTestId("setup-setting-fix")).toBeNull();
  });

  it("Fill in on one of a bot's own settings opens its window", () => {
    const { onOpenBot } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Fill in" }));
    expect(onOpenBot).toHaveBeenCalledWith("t", "job");
  });

  it("Review and turn on asks first, then turns the bot's commands on", async () => {
    const { api } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Review and turn on" }));
    await act(async () => {
      fireEvent.click(screen.getByText("Turn them on"));
    });
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: "t" }),
      ),
    );
    const saved = api.save.mock.calls[0][0];
    expect(saved.checks.steps[0].held).toBeUndefined();
  });

  it("turns a helper's commands on where they're kept, naming each one", async () => {
    const step = {
      id: "s1",
      name: "Version control",
      doesJob: { bot: "vc", job: "copy" },
    };
    const vc = {
      id: "vc",
      name: "Version control",
      jobs: [{ id: "copy", steps: [{ name: "f", run: "git a", held: true }] }],
    };
    const long = `git worktree add ${"x".repeat(120)}`;
    const row = {
      key: "commands",
      kind: "commands",
      label: "Package commands",
      ok: false,
      text: "Off: git worktree add…",
      need: "commands",
      owner: "vc",
      commands: [long, "npm ci"],
    };
    const { api } = draw({
      bots: [step, vc],
      groups: [{ botId: "s1", name: step.name, items: [row], fails: 1 }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Review and turn on" }));
    expect(screen.getByText(long)).toBeTruthy();
    expect(screen.getByText("npm ci")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("Turn them on"));
    });
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const saved = api.save.mock.calls[0][0];
    expect(saved.id).toBe("vc");
    expect(saved.jobs[0].steps[0].held).toBeUndefined();
  });

  it("turns bots on, one or all, without leaving the panel", async () => {
    const step = {
      id: "s1",
      name: "Version control",
      doesJob: { bot: "vc", job: "copy" },
    };
    const api = { resumeBot: jest.fn(async () => ({})) };
    const { onClose } = draw({
      groups: setupGroups({
        line: [triage, step, coder],
        pausedIds: new Set(["t", "vc"]),
      }),
    });
    window.mainApi = { bots: api };
    expect(screen.getByTestId("setup-all-off").textContent).toContain(
      "2 bots are off",
    );
    expect(screen.getByTestId("setup-row-c-on").textContent).toContain("On");
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Turn on" })[1]);
    });
    expect(api.resumeBot.mock.calls).toEqual([["vc"]]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn all on" }));
    });
    expect(api.resumeBot.mock.calls.slice(1)).toEqual([["t"], ["vc"]]);
    expect(onClose).not.toHaveBeenCalled();
  });

  describe("a bot's package asks to run commands", () => {
    const designer = {
      id: "d",
      name: "Designer",
      checks: { steps: [{ id: "y", kind: "you", name: "You approve it" }] },
    };
    const line = [
      { id: "p", name: "Planner" },
      { id: "v", name: "Version control", doesJob: { bot: "vc", job: "x" } },
      designer,
      coder,
    ];
    const item = {
      key: "commands-asked",
      kind: "commands-asked",
      label: "Commands it can run",
      ok: false,
      text: "Asks to run 2: npm run picture and 1 more",
      commands: ["npm run picture", "mkdir -p pictures"],
      blocked: ["git"],
      need: "commands-asked:d",
    };
    const groups = [{ botId: "d", name: "Designer", items: [item], fails: 1 }];
    const open = () =>
      fireEvent.click(screen.getByRole("button", { name: "Review and allow" }));

    it("lists them, allows them on your yes, and keeps what it can never run", async () => {
      const { api } = draw({ groups, line, onRemoveStep: jest.fn() });
      open();
      const win = document.body;
      expect(win).toHaveTextContent("Allow the Designer's commands?");
      expect(win).toHaveTextContent("mkdir -p pictures");
      expect(win).toHaveTextContent("It can never run");
      expect(api.save).not.toHaveBeenCalled();
      fireEvent.click(within(win).getByRole("button", { name: "Allow them" }));
      await waitFor(() =>
        expect(api.save).toHaveBeenCalledWith({
          id: "d",
          commands: { allowed: item.commands, blocked: ["git"] },
        }),
      );
    });

    it("or removes its step, saying first what that changes", () => {
      const onRemoveStep = jest.fn();
      const { api, onClose } = draw({ groups, line, onRemoveStep });
      open();
      fireEvent.click(screen.getByRole("button", { name: "Remove its step…" }));
      const win = document.body;
      expect(win).toHaveTextContent("Remove the Designer's step?");
      expect(win).toHaveTextContent("“You approve it” moves to Planner's step");
      expect(win).toHaveTextContent(
        "Coder gets its work from Version control, the step before.",
      );
      expect(onRemoveStep).not.toHaveBeenCalled();
      fireEvent.click(within(win).getByRole("button", { name: "Remove step" }));
      expect(onRemoveStep).toHaveBeenCalledWith("d");
      expect(onClose).toHaveBeenCalled();
      expect(api.save).not.toHaveBeenCalled();
    });

    it("Cancel changes nothing", () => {
      const { api } = draw({ groups, line, onRemoveStep: jest.fn() });
      open();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByText("It asks to run")).toBeNull();
      expect(api.save).not.toHaveBeenCalled();
    });
  });

  it("Go to it opens the service, closing the panel", () => {
    const on = (e) => events.push(e.detail);
    window.addEventListener("dash:open-page", on);
    const { onClose } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Go to it" }));
    window.removeEventListener("dash:open-page", on);
    expect(onClose).toHaveBeenCalled();
    expect(events).toEqual([{ page: "providers", providerName: "GitHub" }]);
  });

  it("Escape and ✕ close it", () => {
    const { onClose } = draw();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByLabelText("Close setup"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("before the first check: Checking…", () => {
    draw({
      checked: false,
      checking: true,
      groups: [{ botId: "c", name: "Coder", items: [], fails: 0 }],
    });
    expect(screen.getByTestId("setup-summary")).toHaveTextContent(
      "Checking what each step's bot needs…",
    );
    expect(screen.getByText("Checking…")).toBeInTheDocument();
  });
});
