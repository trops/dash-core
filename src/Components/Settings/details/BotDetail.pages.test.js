import React, { useRef, useState } from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { BotDetail } from "./BotDetail";

// BotDetail in the Bot settings window (DASH-287): one page at a time, the
// edits kept across pages, its status for the window's footer, and Save
// through formRef.

const triage = {
  id: "t1",
  name: "Triage",
  instructions: "Sort incoming work.",
  workspaceId: 7,
  mcpServers: ["jira"],
  skills: ["sizing"],
  alwaysSkills: [],
  commands: { allowed: ["npm test"], blocked: [] },
};

const SKILLS = [
  {
    name: "sizing",
    description: "Sizes work S, M or L.",
    body: "# Sizing\n\n1\n2\n3\n4\n5\n6\n7",
    source: "yours",
    usedBy: [{ id: "t1", name: "Triage" }],
    teams: [],
    problems: [],
  },
  {
    name: "labels",
    description: "Which label fits.",
    body: "# Labels",
    source: "built-in",
    usedBy: [],
    teams: [{ workspaceId: 7 }],
    problems: [],
  },
  {
    name: "dupes",
    description: "Spots duplicates.",
    body: "# Dupes",
    source: "yours",
    usedBy: [],
    teams: [],
    problems: [],
  },
];

function Window({ initialPage = "soul", bot = triage, bots = null, onSave }) {
  const [page, setPage] = useState(initialPage);
  const [status, setStatus] = useState(null);
  const formRef = useRef(null);
  return (
    <div>
      {["soul", "skills", "tools", "cmds", "model", "runs", "activity"].map(
        (p) => (
          <button key={p} onClick={() => setPage(p)}>{`go-${p}`}</button>
        ),
      )}
      <span data-testid="changes">{status ? status.changes : "-"}</span>
      <span data-testid="can-save">
        {status && status.canSave ? "yes" : "no"}
      </span>
      <button onClick={() => formRef.current.save()}>window-save</button>
      <BotDetail
        bot={bot}
        bots={bots || [bot]}
        page={page}
        formRef={formRef}
        onStatus={setStatus}
        onSave={onSave}
      />
    </div>
  );
}

function setup({ sources, ...props } = {}) {
  window.mainApi = {
    bots: {
      listToolSources: jest.fn().mockResolvedValue(
        sources || [
          {
            name: "jira",
            running: true,
            toolCount: 3,
            tools: ["search_issues", "get_issue", "create_issue"],
          },
          { name: "github", running: false, tools: null },
        ],
      ),
      getSettings: jest.fn().mockResolvedValue({
        aiResolved: {
          backend: "cli",
          defaults: { bots: { model: "", style: "standard" } },
          limits: { steps: 40, costPerRun: 2, minutes: 30, createSteps: 80 },
        },
      }),
      get: jest.fn((id) => Promise.resolve(id === "t1" ? triage : null)),
      save: jest.fn().mockResolvedValue({}),
      getTeamSettings: jest.fn().mockResolvedValue({ takesMcpTasks: false }),
      getApprovalWaitHours: jest.fn().mockResolvedValue(4),
      setTakesMcpTasks: jest.fn().mockResolvedValue(true),
      setAsksTaskPassphrase: jest.fn().mockResolvedValue(true),
      setApprovalWaitHours: jest.fn().mockResolvedValue({}),
    },
    skills: { list: jest.fn().mockResolvedValue(SKILLS) },
  };
  const onSave = jest.fn().mockResolvedValue({ id: "t1" });
  render(<Window onSave={onSave} {...props} />);
  return { onSave, api: window.mainApi.bots };
}
const go = (p) => fireEvent.click(screen.getByText(`go-${p}`));

afterEach(() => {
  delete window.mainApi;
});

describe("BotDetail pages (DASH-287)", () => {
  it("SOUL.md: its name and instructions, no accordion and no footer", () => {
    setup();
    expect(screen.getByTestId("bot-settings-soul")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Triage");
    expect(screen.getByTestId("bot-instructions")).toHaveValue(
      "Sort incoming work.",
    );
    expect(screen.queryByTestId(/^settings-section-/)).toBeNull();
    expect(screen.queryByTestId("bot-detail-footer")).toBeNull();
    // No "try it" panel on a settings page (DASH-313): its jobs are the proof.
    expect(screen.queryByRole("button", { name: "Test" })).toBeNull();
  });

  it("a Watch page shows none of the form", () => {
    setup({ initialPage: "activity" });
    expect(screen.queryByTestId(/^bot-settings-/)).toBeNull();
  });

  it("edits wait across pages; the status counts them; Save saves them all", async () => {
    const { onSave } = setup();
    expect(screen.getByTestId("changes")).toHaveTextContent("0");
    expect(screen.getByTestId("can-save")).toHaveTextContent("no");
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Triage 2" },
    });
    go("cmds");
    fireEvent.click(screen.getByRole("button", { name: "+ git status" }));
    go("soul");
    expect(screen.getByLabelText("Name")).toHaveValue("Triage 2");
    expect(screen.getByTestId("changes")).toHaveTextContent("2");
    expect(screen.getByTestId("can-save")).toHaveTextContent("yes");
    await act(async () => {
      fireEvent.click(screen.getByText("window-save"));
    });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const saved = onSave.mock.calls[0][0];
    expect(saved.name).toBe("Triage 2");
    expect(saved.commands.allowed).toEqual(["npm test", "git status"]);
    await waitFor(() =>
      expect(screen.getByTestId("changes")).toHaveTextContent("0"),
    );
  });

  it("Skills: one list, attached on top; attach, Always load, details", async () => {
    setup({ initialPage: "skills" });
    const list = await screen.findByTestId("skills-list");
    const attached = within(list).getByRole("group", {
      name: "Attached to Triage",
    });
    expect(within(attached).getByText("sizing")).toBeInTheDocument();
    // Its team's skill: attached, from its team.
    expect(within(attached).getByText("labels")).toBeInTheDocument();
    expect(within(attached).getByText("· from its team")).toBeInTheDocument();
    const library = within(list).getByRole("group", { name: "Your library" });
    fireEvent.click(within(library).getByLabelText("Attach dupes"));
    expect(
      within(
        within(list).getByRole("group", { name: "Attached to Triage" }),
      ).getByText("dupes"),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId("skill-sizing")).getByRole("switch"),
    );
    expect(screen.getByText(/Always loaded: about/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Show sizing"));
    expect(screen.getByText("Sizes work S, M or L.")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Show the whole skill (9 lines)" }),
    );
    expect(
      screen.getByRole("button", { name: "Show less" }),
    ).toBeInTheDocument();
    // Its skills are one setting.
    expect(screen.getByTestId("changes")).toHaveTextContent("1");
  });

  it("Tools: the ask level, the services it uses on top, its tools", async () => {
    setup({ initialPage: "tools" });
    // The board's row of buttons, the chosen one pressed (DASH-313).
    const ask = screen.getByRole("group", { name: "Approval policy" });
    fireEvent.click(within(ask).getByRole("button", { name: "Don't ask" }));
    expect(
      within(ask).getByRole("button", { name: "Don't ask" }),
    ).toHaveAttribute("aria-pressed", "true");
    const list = await screen.findByTestId("services-list");
    const uses = within(list).getByRole("group", { name: "Triage uses" });
    expect(within(uses).getByText("Jira")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Show Jira tools"));
    fireEvent.click(screen.getByLabelText("Create issue"));
    expect(screen.getByText("2 of 3 tools")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Use GitHub"));
    expect(
      within(
        within(list).getByRole("group", { name: "Triage uses" }),
      ).getByText("GitHub"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("bot-work-folders")).toBeInTheDocument();
    expect(screen.getByTestId("changes")).toHaveTextContent("3");
  });

  it("Tools: with nothing connected yet, the apps to connect still show", async () => {
    setup({
      initialPage: "tools",
      bot: { ...triage, mcpServers: [] },
      sources: [],
    });
    expect(
      await screen.findByRole("searchbox", { name: "Find a service" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add your own MCP server/ }),
    ).toBeInTheDocument();
  });

  it("Tools: the ask level has an ⓘ that says what each one does", () => {
    setup({ initialPage: "tools" });
    fireEvent.click(
      screen.getByRole("button", {
        name: "About When Triage wants to change something",
      }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "Ask before writes: it reads freely",
    );
  });

  it("Model: Max turns per try has an ⓘ that says what it limits", () => {
    setup({ initialPage: "model" });
    fireEvent.click(
      screen.getByRole("button", { name: "About Max turns per try" }),
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "a step is one tool use",
    );
  });

  it("Commands: remove one, add one, never-runs", () => {
    setup({ initialPage: "cmds" });
    fireEvent.click(screen.getByRole("button", { name: "Remove npm test" }));
    expect(
      screen.getByText("None yet: it asks before every command."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Add a command to Never runs"), {
      target: { value: "curl" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to Never runs" }));
    expect(screen.getByText("curl")).toBeInTheDocument();
  });

  it("Commands: without all its built-in tools, says so and offers to allow them", () => {
    setup({ initialPage: "cmds", bot: { ...triage, builtinTools: "none" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Let it run commands" }),
    );
    expect(
      screen.queryByRole("button", { name: "Let it run commands" }),
    ).toBeNull();
  });

  it("Model: Max turns steps by 5 from the default, and back", async () => {
    setup({ initialPage: "model" });
    await waitFor(() =>
      expect(screen.getByTestId("stepper-value")).toHaveTextContent("40"),
    );
    expect(screen.getByText("Dash default")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fewer turns" }));
    expect(screen.getByTestId("stepper-value")).toHaveTextContent("35");
    fireEvent.click(
      screen.getByRole("button", { name: "Use Dash default (40)" }),
    );
    expect(screen.getByTestId("stepper-value")).toHaveTextContent("40");
    expect(screen.getByTestId("changes")).toHaveTextContent("0");
  });

  it("SOUL.md's box is the mockup's size and scrolls inside: it never grows", () => {
    setup();
    const box = screen.getByTestId("bot-instructions");
    expect(box).toHaveAttribute("rows", "8");
    expect(box.style.height).toBe("178px");
  });

  it("Tools: Reads and Changes things, the Read-only preset", async () => {
    setup({ initialPage: "tools" });
    await screen.findByTestId("services-list");
    fireEvent.click(screen.getByLabelText("Show Jira tools"));
    expect(screen.getByTestId("tool-group-Reads")).toHaveTextContent(
      "Reads · 2 of 2 on",
    );
    expect(screen.getByTestId("tool-group-Changes things")).toHaveTextContent(
      "changes things",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Only Jira's read tools" }),
    );
    expect(screen.getByText("2 of 3 tools")).toBeInTheDocument();
    expect(screen.getByLabelText("Create issue")).not.toBeChecked();
  });

  it("When it runs: where its work goes waits for Save, then saves the other bot", async () => {
    const coder = { ...triage, id: "c", name: "Coder" };
    const reviewer = {
      id: "r",
      name: "Reviewer",
      workspaceId: 7,
      subscriptions: [{ eventType: "bot:local/c[c].completed" }],
    };
    const { api, onSave } = setup({
      initialPage: "runs",
      bot: coder,
      bots: [coder, reviewer],
    });
    const sends = screen.getByTestId("sends-work-to");
    expect(within(sends).getByText("Reviewer")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Stop sending to Reviewer" }),
    );
    // Off the list, and back in "+ Send to another bot".
    expect(
      screen.queryByRole("button", { name: "Stop sending to Reviewer" }),
    ).toBeNull();
    expect(
      within(sends).getByRole("option", { name: "Reviewer" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("changes")).toHaveTextContent("1");
    expect(api.save).not.toHaveBeenCalled();
    api.get.mockImplementation((id) =>
      Promise.resolve(id === "r" ? reviewer : coder),
    );
    await act(async () => {
      fireEvent.click(screen.getByText("window-save"));
    });
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith({ id: "r", subscriptions: [] }),
    );
    expect(onSave).toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByTestId("changes")).toHaveTextContent("0"),
    );
  });

  it("When it runs: a lead's team tasks moved to Dashboard settings › Team (DASH-338)", () => {
    const lead = { id: "l", name: "Lead", role: "lead", workspaceId: 7 };
    setup({ initialPage: "runs", bot: lead });
    expect(
      screen.queryByRole("switch", { name: "Takes tasks via MCP" }),
    ).toBeNull();
    expect(screen.queryByTestId("mcp-task-settings")).toBeNull();
  });

  it("Model: the board's Engine on the page; source and limits behind More", () => {
    setup({ initialPage: "model" });
    expect(screen.getByLabelText("Engine")).toBeInTheDocument();
    expect(screen.queryByLabelText("Model source")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "More: model source, cost and time limits",
      }),
    );
    expect(screen.getByLabelText("Model source")).toBeInTheDocument();
    expect(screen.getByLabelText("Minutes")).toBeInTheDocument();
  });
});
