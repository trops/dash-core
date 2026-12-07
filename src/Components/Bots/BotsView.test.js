import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  act,
} from "@testing-library/react";
import { BotsView } from "./BotsView";
import { AppContext } from "../../Context/App/AppContext";

const mockEnsureAuthed = jest.fn().mockResolvedValue(true);
jest.mock("../../hooks/useRegistryAuthGate", () => ({
  useRegistryAuthGate: () => ({
    ensureAuthed: mockEnsureAuthed,
    authGate: null,
  }),
}));

jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: jest.fn().mockReturnValue(null) },
}));

// The bot page has its own tests (BotPage.test.js); here, what the view
// hands it. Its tab buttons stand in for its tabs.
let mockPageProps;
// The window's ⋯ (OverflowMenu): a button that shows its items.
function MockMenu({ items }) {
  const [open, setOpen] = React.useState(false);
  if (!items || !items.length) return null;
  return (
    <>
      <button aria-label="More actions" onClick={() => setOpen(!open)} />
      {open
        ? items.map((i) => (
            <button key={i.label} onClick={i.onClick}>
              {i.label}
            </button>
          ))
        : null}
    </>
  );
}
jest.mock("./BotPage", () => ({
  BotPage: (props) => {
    mockPageProps = props;
    return (
      <div data-testid="bot-page">
        <span data-testid="bot-page-shows">
          {props.botId} on {props.initialTab}
        </span>
        {["conversation", "activity", "settings"].map((t) => (
          <button key={t} onClick={() => props.onTabChange(t)}>
            page-tab-{t}
          </button>
        ))}
        <button onClick={() => props.onDirtyChange(true)}>page-dirty</button>
        {props.onClose ? (
          <button onClick={props.onClose}>page-close</button>
        ) : null}
        {props.onOpenSettings ? (
          <button onClick={() => props.onOpenSettings("providers")}>
            page-open-providers
          </button>
        ) : null}
        {props.actions}
        {props.below}
        <MockMenu items={props.menuItems} />
      </div>
    );
  },
}));
const pageShows = () => screen.getByTestId("bot-page-shows").textContent;

const workspace = { id: 7, name: "Kitchen Sink", layout: [] };
const lead = {
  id: "lead_7",
  name: "Kitchen Lead",
  role: "lead",
  workspaceId: "7",
};
const inbox = {
  id: "b1",
  name: "Inbox Watch",
  instructions: "Watch my inbox",
  workspaceId: "7",
  mcpServers: ["Gmail New"],
  schedules: [{ cron: "0 9 * * *" }],
};
const crm = {
  id: "b2",
  name: "CRM Sync",
  instructions: "Sync",
  workspaceId: "7",
};

function makeTeam(over = {}) {
  const statuses = { lead_7: "Idle", b1: "Running", b2: "Failed" };
  return {
    loading: false,
    lead,
    members: [inbox, crm],
    bots: [lead, inbox, crm],
    statusOf: (id) => statuses[id] || "Idle",
    approvalsFor: () => [],
    approve: jest.fn(),
    refresh: jest.fn(),
    attention: 1,
    ...over,
  };
}

// Most tests cover the List view (TEAM-011); TEAM-014's diagram is the
// default and has its own tests below (mode: null = nothing remembered).
function setup({
  team = makeTeam(),
  narrow = false,
  apiOver = {},
  mode = "list",
  focus = null,
} = {}) {
  window.localStorage.clear();
  if (mode) window.localStorage.setItem("dash:botsView:mode", mode);
  const api = {
    getRuns: jest.fn().mockResolvedValue([]),
    run: jest.fn().mockResolvedValue({ status: "completed" }),
    askLead: jest.fn().mockResolvedValue({ status: "completed" }),
    onStream: jest.fn(() => "s1"),
    removeListener: jest.fn(),
    list: jest.fn().mockResolvedValue([lead, inbox, crm]),
    listToolSources: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockResolvedValue({ id: "b9" }),
    pauseBot: jest.fn().mockResolvedValue({}),
    resumeBot: jest.fn().mockResolvedValue({}),
    ...apiOver,
  };
  window.mainApi = { bots: api };
  render(
    <AppContext.Provider value={{ providers: {} }}>
      <BotsView
        workspace={workspace}
        workspaces={[workspace]}
        team={team}
        narrow={narrow}
        focus={focus}
      />
    </AppContext.Provider>,
  );
  return { api, team };
}

afterEach(() => {
  delete window.mainApi;
  window.localStorage.clear();
});

const teamList = () => screen.getByRole("navigation", { name: "Team" });
// The team's ⋯ menu (DASH-118): opened, then one of its items.
const teamMenuItem = (name) => {
  if (!screen.queryByText(name)) {
    const nav = screen.queryByRole("navigation", { name: "Team" });
    const scope = nav ? within(nav) : screen;
    fireEvent.click(
      scope.getAllByRole("button", { name: "More team actions" })[0],
    );
  }
  return screen.getByText(name);
};

describe("BotsView — team diagram (TEAM-014, DASH-139)", () => {
  const panelOf = (name) =>
    screen.getByRole("complementary", { name: `${name}'s connections` });
  const openPanel = (name) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const fullPage = (name) =>
    fireEvent.click(
      screen.getByRole("button", { name: `Open ${name}'s full page` }),
    );

  it("opens on the diagram by default, with nothing selected and no panel", () => {
    setup({ mode: null });
    expect(screen.getByTestId("diagram-card-lead_7")).toBeInTheDocument();
    expect(screen.getByTestId("diagram-card-b1")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByTestId("bot-page")).toBeNull();
    const lines = screen.getByRole("radiogroup", { name: "Lines" });
    expect(
      within(lines).getByRole("radio", { name: "Selected bot" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("clicking a bot opens its connections panel; ✕ closes it", () => {
    setup({ mode: null });
    openPanel("Inbox Watch");
    expect(panelOf("Inbox Watch")).toBeInTheDocument();
    expect(screen.queryByTestId("bot-page")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("the panel's full page opens the bot's page beside the diagram; × goes back to the panel", () => {
    setup({ mode: null });
    openPanel("Inbox Watch");
    fullPage("Inbox Watch");
    expect(pageShows()).toBe("b1 on activity");
    expect(screen.getByTestId("diagram-card-b1")).toBeInTheDocument();
    // The page takes the panel's place.
    expect(screen.queryByRole("complementary")).toBeNull();
    fireEvent.click(screen.getByText("page-close"));
    expect(screen.queryByTestId("bot-page")).toBeNull();
    expect(panelOf("Inbox Watch")).toBeInTheDocument();
  });

  it("with a bot's page open, clicking another bot switches the page on the same tab", () => {
    setup({ mode: null });
    openPanel("Inbox Watch");
    fullPage("Inbox Watch");
    fireEvent.click(screen.getByText("page-tab-settings"));
    fireEvent.click(screen.getByRole("button", { name: "CRM Sync" }));
    expect(pageShows()).toBe("b2 on settings");
  });

  it("the lead's panel opens its conversation in the lead workspace", () => {
    setup({ mode: null });
    const seen = [];
    const on = (e) => seen.push(e.detail);
    window.addEventListener("dash:open-workspace", on);
    openPanel("Kitchen Lead");
    fireEvent.click(
      within(panelOf("Kitchen Lead")).getByRole("button", {
        name: "Open conversation",
      }),
    );
    window.removeEventListener("dash:open-workspace", on);
    expect(seen).toEqual([{ key: "lead:lead_7" }]);
  });

  it("the Lines choice is remembered", () => {
    setup({ mode: null });
    fireEvent.click(screen.getByRole("radio", { name: "Work flow" }));
    expect(window.localStorage.getItem("dash:botsView:lines")).toBe("flow");
  });

  it("a just-created bot shows Loading, not the empty form, until the team has it", async () => {
    const { api } = setup({
      focus: { botId: "__new__", tab: "settings", seq: 1 },
    });
    fireEvent.change(screen.getByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Fresh" },
    });
    fireEvent.change(screen.getByPlaceholderText("What should this bot do?"), {
      target: { value: "Do it." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    expect(await screen.findByTestId("bots-view-loading")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
  });

  describe("the bot panel beside the diagram is resizable", () => {
    // The view's content box: 1200px wide → 1184px after the 16px gap,
    // so the panel starts at half (592px) and the diagram keeps ≥ 320px.
    let RealRO;
    beforeEach(() => {
      RealRO = global.ResizeObserver;
      global.ResizeObserver = class {
        constructor(cb) {
          this.cb = cb;
        }
        observe() {
          this.cb([{ contentRect: { width: 1200 } }]);
        }
        disconnect() {}
      };
    });
    afterEach(() => {
      global.ResizeObserver = RealRO;
    });

    // The panel beside the diagram is a new bot's form (an existing
    // bot opens in its window, DASH-287).
    const openActivity = () => {};
    const setupWide = () =>
      setup({
        mode: null,
        focus: { botId: "__new__", tab: "settings", seq: 1 },
      });
    const panel = () => screen.getByRole("region", { name: "Selected bot" });
    const handle = () =>
      screen.getByRole("separator", { name: "Resize bot panel" });

    it("has a handle; the panel starts at half and steps with the arrow keys", () => {
      setupWide();
      openActivity();
      expect(panel().style.width).toBe("592px");
      fireEvent.keyDown(handle(), { key: "ArrowLeft" });
      expect(panel().style.width).toBe("608px");
    });

    it("the width is remembered; double-click goes back to half", () => {
      setupWide();
      openActivity();
      fireEvent.keyDown(handle(), { key: "ArrowLeft" });
      expect(window.localStorage.getItem("dash:botsView:panelWidth")).toBe(
        "608",
      );
      fireEvent.doubleClick(handle());
      expect(panel().style.width).toBe("592px");
      expect(
        window.localStorage.getItem("dash:botsView:panelWidth"),
      ).toBeNull();
    });

    it("keeps the diagram at least 320px and the panel at least 360px", () => {
      setupWide();
      openActivity();
      for (let i = 0; i < 60; i++) {
        fireEvent.keyDown(handle(), { key: "ArrowLeft" });
      }
      expect(panel().style.width).toBe("864px"); // 1184 − 320
      for (let i = 0; i < 60; i++) {
        fireEvent.keyDown(handle(), { key: "ArrowRight" });
      }
      expect(panel().style.width).toBe("360px");
    });

    it("no handle in the List view", () => {
      setup({ mode: "list" });
      expect(
        screen.queryByRole("separator", { name: "Resize bot panel" }),
      ).toBeNull();
    });
  });

  it("Create's new-bot form opens beside the diagram", () => {
    setup({ mode: null, focus: { botId: "__new__", tab: "settings", seq: 1 } });
    expect(screen.getByRole("tab", { name: "New bot" })).toBeInTheDocument();
    expect(screen.getByTestId("diagram-card-lead_7")).toBeInTheDocument();
  });

  it("List switches to the list (with avatars) and is remembered", () => {
    setup({ mode: null });
    fireEvent.click(screen.getByRole("radio", { name: "List" }));
    expect(within(teamList()).getAllByTestId("bot-avatar")).toHaveLength(3);
    expect(window.localStorage.getItem("dash:botsView:mode")).toBe("list");
  });

  it("+ Add a bot or widget in the panel saves a trigger on that bot", async () => {
    // The saved bot is newer than the view's copy (a trigger added elsewhere).
    const get = jest.fn().mockResolvedValue({
      ...crm,
      provider: "claude-code",
      subscriptions: [{ eventType: "Notepad[1].saved" }],
    });
    const { api } = setup({ mode: null, apiOver: { get } });
    openPanel("Inbox Watch");
    const done = within(panelOf("Inbox Watch")).getByTestId(
      "event-box-completed",
    );
    fireEvent.change(within(done).getByRole("combobox"), {
      target: { value: "bot:b2" },
    });
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const saved = api.save.mock.calls[0][0];
    expect(saved.id).toBe("b2");
    // Only the triggers are sent, built on the latest saved copy.
    expect(get).toHaveBeenCalledWith("b2");
    expect(Object.keys(saved).sort()).toEqual(["id", "subscriptions"]);
    expect(saved.subscriptions).toEqual([
      { eventType: "Notepad[1].saved" },
      expect.objectContaining({
        eventType: "bot:local/inbox-watch[b1].completed",
        source: expect.objectContaining({ kind: "bot", instanceId: "b1" }),
      }),
    ]);
  });

  it("the panel's Edit checks opens the checks window", () => {
    setup({ mode: null });
    openPanel("Inbox Watch");
    fireEvent.click(screen.getByRole("button", { name: "Edit checks" }));
    expect(screen.getByTestId("modal")).toBeInTheDocument();
  });

  it("narrow windows keep the bot picker (no diagram)", () => {
    setup({ mode: null, narrow: true });
    expect(screen.queryByTestId("diagram-card-lead_7")).toBeNull();
  });
});

describe("BotsView — team list", () => {
  it("lists the lead first, then members, with status labels", () => {
    setup();
    const items = within(teamList()).getAllByRole("button", {
      name: /Lead|Watch|Sync/,
    });
    expect(items[0]).toHaveTextContent("Kitchen Lead");
    expect(items[0]).toHaveTextContent("Lead");
    expect(within(teamList()).getByText("Inbox Watch")).toBeInTheDocument();
    expect(within(teamList()).getByLabelText("Running")).toBeInTheDocument();
    expect(within(teamList()).getByLabelText("Failed")).toBeInTheDocument();
  });

  it("opens on the lead's summary; its window has Turn off lead — no Drafts (2c-2)", () => {
    setup();
    // Nothing opens by itself: the lead's summary sits beside the list.
    expect(screen.queryByTestId("bot-page")).toBeNull();
    expect(
      screen.getByRole("region", { name: "Selected bot" }),
    ).toHaveTextContent("Kitchen Lead");
    fireEvent.click(within(teamList()).getByText("Kitchen Lead"));
    expect(pageShows()).toBe("lead_7 on activity");
    expect(mockPageProps.chatProps).toBeUndefined();
    expect(screen.queryByText("Drafts")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByText("Turn off lead")).toBeInTheDocument();
    expect(screen.queryByText("Publish bot…")).toBeNull();
  });
  it("selecting a member shows its bot page, with this team's actions", () => {
    setup();
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    expect(pageShows()).toBe("b1 on activity");
    expect(mockPageProps.workspaces).toEqual([workspace]);
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    for (const a of ["Show on dashboard", "Publish bot…", "Remove from team"]) {
      expect(screen.getByText(a)).toBeInTheDocument();
    }
  });
});

describe("BotsView — tabs and actions", () => {
  it("a change on the page refreshes the team", () => {
    const { team } = setup();
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    mockPageProps.onChanged();
    expect(team.refresh).toHaveBeenCalled();
  });

  it("+ Add bot opens Create, making a bot for this dashboard", () => {
    setup();
    const opened = jest.fn();
    window.addEventListener("dash:open-workspace", opened);
    fireEvent.click(screen.getByText("Add bot"));
    window.removeEventListener("dash:open-workspace", opened);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(opened.mock.calls[0][0].detail).toEqual({
      key: "role:dashlead",
      making: {
        kind: "bot",
        from: "dashboard",
        target: { id: "7", name: "Kitchen Sink" },
      },
    });
    // Nothing opens here.
    expect(screen.queryByText("Create")).toBeNull();
  });

  it("Create's blank bot opens a new bot's form on this team", () => {
    setup({ focus: { botId: "__new__", tab: "settings", seq: 1 } });
    expect(screen.getByText("Create")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Team" })).toHaveValue("7");
  });

  it("Create's copy opens the form filled in, saying what came along", async () => {
    const { api } = setup({
      focus: {
        botId: "__new__",
        tab: "settings",
        seq: 1,
        initial: {
          name: "Morning Inbox (Kitchen Sink)",
          instructions: "List what needs a reply.",
          workspaceId: "7",
        },
        note: "Copied from Morning Inbox on Smart Home: instructions. Nothing is saved until you click Create.",
      },
    });
    expect(screen.getByTestId("bot-copy-note")).toHaveTextContent(
      "Copied from Morning Inbox on Smart Home",
    );
    expect(screen.getByPlaceholderText("e.g. PR Digest")).toHaveValue(
      "Morning Inbox (Kitchen Sink)",
    );
    fireEvent.click(screen.getByText("Create"));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Morning Inbox (Kitchen Sink)",
          instructions: "List what needs a reply.",
          workspaceId: "7",
        }),
      ),
    );
    expect(api.save.mock.calls[0][0].id).toBeUndefined();
  });

  it("Find in registry and Import team moved to Create's Add bot", () => {
    setup();
    expect(screen.queryByText("Find in registry")).toBeNull();
    expect(screen.queryByText("Import team")).toBeNull();
    expect(teamMenuItem("Export team")).toBeInTheDocument();
  });

  it("a deleted bot refreshes the team (the lead is shown again)", () => {
    const { team } = setup();
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    mockPageProps.onDeleted("b1");
    expect(team.refresh).toHaveBeenCalled();
  });
});

describe("BotsView — unsaved changes", () => {
  it("asks before leaving a bot page with unsaved changes", () => {
    setup();
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    fireEvent.click(screen.getByText("page-dirty"));
    fireEvent.click(within(teamList()).getByText("CRM Sync"));
    // The bot's window asks, once.
    expect(screen.getAllByText("Discard unsaved changes?")).toHaveLength(1);
    fireEvent.click(screen.getByText("Cancel"));
    expect(pageShows()).toBe("b1 on activity");
    fireEvent.click(within(teamList()).getByText("CRM Sync"));
    fireEvent.click(screen.getByText("Discard"));
    expect(pageShows()).toBe("b2 on activity");
  });

  it("with a bot's page open the panel steps aside; closing the page brings it back", () => {
    setup({ mode: null });
    fireEvent.click(screen.getByRole("button", { name: "Inbox Watch" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Open Inbox Watch's full page" }),
    );
    fireEvent.click(screen.getByText("page-tab-settings"));
    expect(screen.queryByRole("complementary")).toBeNull();
    fireEvent.click(screen.getByText("page-close"));
    expect(
      screen.getByRole("complementary", { name: "Inbox Watch's connections" }),
    ).toBeInTheDocument();
  });
});

describe("BotsView — narrow windows", () => {
  it("collapses the team list into a bot picker", () => {
    setup({ narrow: true });
    expect(screen.queryByRole("navigation", { name: "Team" })).toBeNull();
    const picker = screen.getByLabelText("Bot");
    fireEvent.change(picker, { target: { value: "b2" } });
    expect(pageShows()).toBe("b2 on activity");
    // Its window closes back to the picker and the bot's summary.
    fireEvent.click(screen.getByText("page-close"));
    expect(screen.queryByTestId("bot-page")).toBeNull();
  });
});

describe("BotsView — approvals", () => {});

describe("BotsView — focus requests (B3 monitor)", () => {
  function renderWithFocus(focus) {
    setup();
    // setup() rendered once without focus; render a fresh tree with it.
    document.body.innerHTML = "";
    const team = makeTeam();
    const ui = (f) => (
      <AppContext.Provider value={{ providers: {} }}>
        <BotsView
          workspace={workspace}
          workspaces={[workspace]}
          team={team}
          narrow={false}
          focus={f}
        />
      </AppContext.Provider>
    );
    const utils = render(ui(focus));
    return { ...utils, rerender: (f) => utils.rerender(ui(f)) };
  }

  it("opens on the requested bot and tab", async () => {
    renderWithFocus({ botId: "b1", tab: "activity", seq: 1 });
    expect(pageShows()).toBe("b1 on activity");
  });

  it("opens on the page's own tabs too (Log, Spending)", () => {
    renderWithFocus({ botId: "b1", tab: "spending", seq: 1 });
    expect(pageShows()).toBe("b1 on spending");
  });
  it("a later request re-selects, even the same bot on another tab", () => {
    const { rerender } = renderWithFocus({
      botId: "b1",
      tab: "conversation",
      seq: 1,
    });
    rerender({ botId: "b2", tab: "conversation", seq: 2 });
    expect(pageShows()).toBe("b2 on activity");
    rerender({ botId: "b2", tab: "activity", seq: 3 });
    expect(pageShows()).toBe("b2 on activity");
  });
  it("asks first when Settings has unsaved changes", () => {
    const { rerender } = renderWithFocus({
      botId: "b1",
      tab: "settings",
      seq: 1,
    });
    fireEvent.click(screen.getByText("page-dirty"));
    rerender({ botId: "b2", tab: "conversation", seq: 2 });
    expect(screen.getByText("Discard unsaved changes?")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Discard"));
    expect(pageShows()).toBe("b2 on activity");
  });
  it("applies once the team loads (team arrives after mount)", () => {
    setup();
    document.body.innerHTML = "";
    const empty = makeTeam({ lead: null, members: [], bots: [] });
    const full = makeTeam();
    const ui = (team) => (
      <AppContext.Provider value={{ providers: {} }}>
        <BotsView
          workspace={workspace}
          workspaces={[workspace]}
          team={team}
          narrow={false}
          focus={{ botId: "b2", tab: "activity", seq: 1 }}
        />
      </AppContext.Provider>
    );
    const { rerender } = render(ui(empty));
    rerender(ui(full));
    expect(pageShows()).toBe("b2 on activity");
  });
  it("an unknown bot is ignored", () => {
    renderWithFocus({ botId: "nope", tab: "activity", seq: 1 });
    expect(screen.queryByTestId("bot-page")).toBeNull();
  });
});

describe("BotsView — discard, dirty state, settings hand-off (TEAM-011 gaps)", () => {
  function renderView(props = {}, runsFor = () => []) {
    setup();
    document.body.innerHTML = "";
    window.mainApi.bots.getRuns = jest.fn(async (id) => runsFor(id));
    return render(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsView
          workspace={workspace}
          workspaces={[workspace]}
          team={makeTeam()}
          narrow={false}
          {...props}
        />
      </AppContext.Provider>,
    );
  }

  it("the page's unsaved edits are reported to the host", () => {
    const onDirtyChange = jest.fn();
    renderView({ onDirtyChange });
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    fireEvent.click(screen.getByText("page-dirty"));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });
  it("a provider error on the page opens Settings › Providers", () => {
    const onOpenSettings = jest.fn();
    renderView({ onOpenSettings });
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    fireEvent.click(screen.getByText("page-open-providers"));
    expect(onOpenSettings).toHaveBeenCalledWith("providers");
  });
});

describe("BotsView — bots changed elsewhere (TEAM-011 refresh)", () => {
  it("re-loads its all-bots list (names, event sources)", async () => {
    let changed = null;
    setup();
    window.mainApi.bots.onListChanged = jest.fn((cb) => ((changed = cb), "lc"));
    document.body.innerHTML = "";
    const { unmount } = render(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsView
          workspace={workspace}
          workspaces={[workspace]}
          team={makeTeam()}
          narrow={false}
        />
      </AppContext.Provider>,
    );
    const calls = window.mainApi.bots.list.mock.calls.length;
    await act(async () => {
      changed({});
    });
    expect(window.mainApi.bots.list.mock.calls.length).toBe(calls + 1);
    unmount();
    expect(window.mainApi.bots.removeListener).toHaveBeenCalledWith("lc");
  });
});

describe("BotsView — team export/import (TEAM-006/007 slice 1)", () => {
  const preview = {
    fileName: "Daily Brief.team.json",
    manifest: {
      name: "Daily Brief",
      description: "",
      members: [
        {
          role: "agenda",
          embedded: {
            type: "bot",
            name: "Agenda",
            instructions: "Read the calendar.",
            modelSource: "claude-code",
            approvalPolicy: "ask",
            schedules: [],
            providers: [],
          },
        },
      ],
      wiring: [],
    },
    plan: { members: [{ role: "agenda", needs: [] }], wiring: [] },
  };

  it("exports the team and says what was saved and left out", async () => {
    const exportTeam = jest.fn().mockResolvedValue({
      saved: true,
      filePath: "/x/Kitchen Sink.team.json",
      members: 2,
      notIncluded: [
        'CRM Sync: the trigger "Inbox › newMail" (a widget on this dashboard)',
      ],
    });
    setup({ apiOver: { exportTeam } });
    fireEvent.click(teamMenuItem("Export team"));
    await waitFor(() =>
      expect(exportTeam).toHaveBeenCalledWith(7, { name: "Kitchen Sink" }),
    );
    expect(
      await screen.findByText("Saved Kitchen Sink.team.json (2 bots)."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Not included:/)).toBeInTheDocument();
    expect(screen.getByText(/CRM Sync: the trigger/)).toBeInTheDocument();
  });
});

describe("BotsView — publish to the registry (TEAM-006 slice 3a)", () => {
  const preview = (kind) => ({
    kind,
    signedIn: true,
    username: "trops",
    notIncluded: [],
    last: null,
    suggested: {
      displayName: kind === "team" ? "Kitchen Sink" : "Inbox Watch",
      name: kind === "team" ? "kitchen-sink" : "inbox-watch",
      version: "1.0.0",
      description: "",
      visibility: "private",
    },
    pkg:
      kind === "team"
        ? {
            type: "bot-team",
            members: [
              {
                role: "inbox-watch",
                embedded: {
                  name: "Inbox Watch",
                  instructions: "Watch my inbox",
                  providers: [],
                },
              },
            ],
            wiring: [],
          }
        : {
            type: "bot",
            bot: {
              name: "Inbox Watch",
              instructions: "Watch my inbox",
              providers: [],
            },
          },
  });

  it("publishes the team after a sign-in check, private by default", async () => {
    const previewPublish = jest.fn().mockResolvedValue(preview("team"));
    const publish = jest.fn().mockResolvedValue({
      success: true,
      package: "trops/kitchen-sink",
      version: "1.0.0",
      visibility: "private",
    });
    setup({ apiOver: { previewPublish, publish } });
    fireEvent.click(teamMenuItem("Publish team…"));
    expect(
      await screen.findByText("Publish team to the registry"),
    ).toBeInTheDocument();
    expect(mockEnsureAuthed).toHaveBeenCalled();
    expect(previewPublish).toHaveBeenCalledWith({
      kind: "team",
      workspaceId: 7,
      name: "Kitchen Sink",
    });
    fireEvent.click(screen.getByText("Publish"));
    await waitFor(() =>
      expect(publish).toHaveBeenCalledWith({
        kind: "team",
        workspaceId: 7,
        name: "Kitchen Sink",
        meta: expect.objectContaining({
          name: "kitchen-sink",
          visibility: "private",
        }),
      }),
    );
    expect(
      await screen.findByText("Published trops/kitchen-sink v1.0.0 (private)."),
    ).toBeInTheDocument();
  });

  it("publishes one bot from its … menu (never offered for the lead)", async () => {
    const previewPublish = jest.fn().mockResolvedValue(preview("bot"));
    setup({ apiOver: { previewPublish, publish: jest.fn() } });
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByText("Publish bot…"));
    expect(
      await screen.findByText("Publish bot to the registry"),
    ).toBeInTheDocument();
    expect(previewPublish).toHaveBeenCalledWith({
      kind: "bot",
      workspaceId: 7,
      botId: "b1",
      name: "Kitchen Sink",
    });
  });

  it("does nothing when the user cancels sign-in", async () => {
    mockEnsureAuthed.mockResolvedValueOnce(false);
    const previewPublish = jest.fn();
    setup({ apiOver: { previewPublish } });
    fireEvent.click(teamMenuItem("Publish team…"));
    await waitFor(() => expect(mockEnsureAuthed).toHaveBeenCalled());
    expect(previewPublish).not.toHaveBeenCalled();
  });

  it("shows the registry's error in the dialog", async () => {
    const previewPublish = jest.fn().mockResolvedValue(preview("team"));
    const publish = jest.fn().mockResolvedValue({
      success: false,
      error: "Version 1.0.0 already exists",
    });
    setup({ apiOver: { previewPublish, publish } });
    fireEvent.click(teamMenuItem("Publish team…"));
    fireEvent.click(await screen.findByText("Publish"));
    expect(
      await screen.findByText("Version 1.0.0 already exists"),
    ).toBeInTheDocument();
  });
});

describe("BotsView — show bots on the dashboard (TEAM-012)", () => {
  it("shows a bot's results on the dashboard from its … menu", async () => {
    const addBotWidget = jest
      .fn()
      .mockResolvedValue({ added: true, widgetId: 5 });
    setup({ apiOver: { addBotWidget } });
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByText("Show on dashboard"));
    await waitFor(() =>
      expect(addBotWidget).toHaveBeenCalledWith(7, {
        kind: "results",
        botId: "b1",
      }),
    );
    expect(
      await screen.findByText("Added Inbox Watch's results to the dashboard."),
    ).toBeInTheDocument();
  });

  it("shows the team's activity on the dashboard", async () => {
    const addBotWidget = jest
      .fn()
      .mockResolvedValue({ added: true, widgetId: 6 });
    setup({ apiOver: { addBotWidget } });
    fireEvent.click(teamMenuItem("Show team activity"));
    await waitFor(() =>
      expect(addBotWidget).toHaveBeenCalledWith(7, { kind: "activity" }),
    );
    expect(
      await screen.findByText("Added Bot activity to the dashboard."),
    ).toBeInTheDocument();
  });

  it("says why it couldn't add the widget", async () => {
    const addBotWidget = jest.fn().mockResolvedValue({
      error: "Save the dashboard first, then try again.",
    });
    setup({ apiOver: { addBotWidget } });
    fireEvent.click(teamMenuItem("Show team activity"));
    expect(
      await screen.findByText("Save the dashboard first, then try again."),
    ).toBeInTheDocument();
  });

  it("Create closes the form and goes back to the team", async () => {
    const save = jest.fn().mockResolvedValue({ id: "bot_new", name: "Digest" });
    setup({
      mode: null,
      apiOver: { save },
      focus: { botId: "__new__", tab: "settings", seq: 1 },
    });
    fireEvent.change(await screen.findByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Digest" },
    });
    fireEvent.change(screen.getByPlaceholderText("What should this bot do?"), {
      target: { value: "Summarise" },
    });
    fireEvent.click(screen.getByText("Create"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByPlaceholderText("e.g. PR Digest")).toBeNull(),
    );
    expect(screen.queryByText("New bot")).toBeNull();
  });

  it("a new bot shows its results on the dashboard when the box is ticked", async () => {
    const addBotWidget = jest
      .fn()
      .mockResolvedValue({ added: true, widgetId: 7 });
    const save = jest.fn().mockResolvedValue({ id: "bot_new", name: "Digest" });
    setup({
      apiOver: { addBotWidget, save },
      focus: { botId: "__new__", tab: "settings", seq: 1 },
    });
    fireEvent.change(await screen.findByPlaceholderText("e.g. PR Digest"), {
      target: { value: "Digest" },
    });
    fireEvent.change(screen.getByPlaceholderText("What should this bot do?"), {
      target: { value: "Summarise" },
    });
    fireEvent.click(screen.getByText("Create"));
    await waitFor(() =>
      expect(addBotWidget).toHaveBeenCalledWith(7, {
        kind: "results",
        botId: "bot_new",
      }),
    );
  });
});

describe("BotsView — a new bot's form from Create opens once", () => {
  test("it tells the host it used the request", () => {
    window.localStorage.clear();
    window.localStorage.setItem("dash:botsView:mode", "list");
    window.mainApi = {
      bots: {
        getRuns: jest.fn().mockResolvedValue([]),
        onStream: jest.fn(() => "s1"),
        removeListener: jest.fn(),
        list: jest.fn().mockResolvedValue([lead, inbox, crm]),
        listToolSources: jest.fn().mockResolvedValue([]),
        save: jest.fn().mockResolvedValue({ id: "b9" }),
      },
    };
    const onFocusApplied = jest.fn();
    render(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsView
          workspace={workspace}
          workspaces={[workspace]}
          team={makeTeam()}
          narrow={false}
          focus={{
            workspaceId: "7",
            botId: "__new__",
            tab: "settings",
            seq: 4,
          }}
          onFocusApplied={onFocusApplied}
        />
      </AppContext.Provider>,
    );
    expect(screen.getByText("Create")).toBeInTheDocument();
    expect(onFocusApplied).toHaveBeenCalledWith(4);
  });

  test("a request for another dashboard is left alone", () => {
    window.mainApi = {
      bots: {
        getRuns: jest.fn().mockResolvedValue([]),
        onStream: jest.fn(() => "s1"),
        removeListener: jest.fn(),
        list: jest.fn().mockResolvedValue([lead, inbox, crm]),
        listToolSources: jest.fn().mockResolvedValue([]),
      },
    };
    const onFocusApplied = jest.fn();
    render(
      <AppContext.Provider value={{ providers: {} }}>
        <BotsView
          workspace={workspace}
          workspaces={[workspace]}
          team={makeTeam()}
          narrow={false}
          focus={{
            workspaceId: "9",
            botId: "__new__",
            tab: "settings",
            seq: 5,
          }}
          onFocusApplied={onFocusApplied}
        />
      </AppContext.Provider>,
    );
    expect(screen.queryByText("Create")).toBeNull();
    expect(onFocusApplied).not.toHaveBeenCalled();
  });
});

describe("BotsView — setup status (DASH-119)", () => {
  const needy = {
    ...crm,
    settings: [{ name: "workFolder", label: "Work folder", required: true }],
    settingValues: {},
  };
  const needyTeam = () =>
    makeTeam({ members: [inbox, needy], bots: [lead, inbox, needy] });

  it("the header says setup isn't done, the banner says what's missing, and the bot shows Needs setup", () => {
    setup({ mode: null, team: needyTeam() });
    expect(screen.getByTestId("team-setup-badge")).toHaveTextContent(
      "Setup · 1 bot needs you",
    );
    const banner = screen.getByTestId("team-setup-banner");
    expect(banner).toHaveTextContent("This team can't take work yet");
    expect(banner).toHaveTextContent("CRM Sync needs “Work folder” filled in");
    expect(
      within(screen.getByTestId("diagram-card-b2")).getByText("Needs setup"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("diagram-card-b1")).queryByText("Needs setup"),
    ).toBeNull();
  });

  it("Finish setup opens that bot's Settings", () => {
    setup({ mode: null, team: needyTeam() });
    fireEvent.click(screen.getByRole("button", { name: "Finish setup ›" }));
    expect(pageShows()).toBe("b2 on settings");
  });

  it("the list view keeps the banner; a set-up team shows none", () => {
    setup({ mode: "list", team: needyTeam() });
    expect(
      within(teamList()).getByTestId("team-setup-banner"),
    ).toBeInTheDocument();
  });

  it("a team with nothing to fill in has no badge or banner", () => {
    setup({ mode: null });
    expect(screen.queryByTestId("team-setup-badge")).toBeNull();
    expect(screen.queryByTestId("team-setup-banner")).toBeNull();
  });

  it("the bot page can open another bot (its Run now's Finish setup)", () => {
    setup({ mode: "list", team: needyTeam() });
    fireEvent.click(within(teamList()).getByText("Inbox Watch"));
    act(() => mockPageProps.onOpenBot("b2", "settings"));
    expect(pageShows()).toBe("b2 on settings");
  });
});

describe("BotsView — Team setup and the ⋯ menu (DASH-118)", () => {
  const opened = () => {
    const seen = [];
    const fn = (e) => seen.push(e.detail);
    window.addEventListener("dash:open-page", fn);
    return {
      seen,
      off: () => window.removeEventListener("dash:open-page", fn),
    };
  };

  it("the diagram header has Team setup next to Add bot; it opens the team's setup", () => {
    setup({ mode: null });
    const ev = opened();
    fireEvent.click(screen.getByRole("button", { name: "Team setup" }));
    ev.off();
    expect(ev.seen).toEqual([{ page: "bots", teamId: 7, setup: true }]);
  });

  it("budget, export, activity and publish are under ⋯, not on the page", () => {
    setup({ mode: null });
    expect(screen.queryByText("Export team")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More team actions" }));
    for (const label of [
      "Team budget…",
      "Export team",
      "Show team activity",
      "Publish team…",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("the list view has Team setup too", () => {
    setup({ mode: "list" });
    const ev = opened();
    fireEvent.click(
      within(teamList()).getByRole("button", { name: "Team setup" }),
    );
    ev.off();
    expect(ev.seen[0]).toMatchObject({ page: "bots", teamId: 7 });
  });

  it("a banner with no one bot to fix opens the team's setup", () => {
    // Only Check setup's other problems: no bot to open.
    const { rememberSetupCheck } = require("./teamSetupStore");
    rememberSetupCheck("7", {
      ok: false,
      problems: [
        { kind: "ai-login", message: "Your default AI can't sign in" },
      ],
    });
    setup({ mode: null });
    const ev = opened();
    fireEvent.click(screen.getByRole("button", { name: "Finish setup ›" }));
    ev.off();
    rememberSetupCheck("7", null);
    expect(ev.seen[0]).toMatchObject({ page: "bots", teamId: 7, setup: true });
  });
});
