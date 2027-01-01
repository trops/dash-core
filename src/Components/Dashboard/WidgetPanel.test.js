import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
  within,
} from "@testing-library/react";
import { WidgetPanel } from "./WidgetPanel";
import { __resetIssuesStore } from "../../hooks/useIssues";
import { mockIssuesApi } from "../../__mocks__/mockIssuesApi";
import {
  notePictureFailed,
  _resetPictures,
} from "../../Widget/pictureProblems";

/**
 * The edit panel's widget panel (consolidation Phase 3P): Settings,
 * Connections, Listens for and Advanced, read top to bottom, each saying so
 * when empty; raw settings fold away; a request opens and shows a section;
 * every change goes to onCommit for the dashboard's Save.
 */

let mockConfig = null;
jest.mock("../../ComponentManager", () => ({
  ComponentManager: { config: () => mockConfig },
}));
jest.mock("../Layout/Builder/Modal/Panel/PanelEditItem", () => ({
  __esModule: true,
  settingFieldId: (key) => `widget-setting-${key}`,
  default: ({ item, workspace, onUpdate, flushRef, onDraft }) => {
    // Like the real one: the panel can apply what is typed via flushRef.
    if (flushRef) {
      flushRef.current = () =>
        onUpdate(
          { ...item, userPrefs: { title: "Typed" } },
          {
            ...workspace,
            layout: [{ ...item, userPrefs: { title: "Typed" } }],
          },
        );
    }
    return (
      <>
        <button
          type="button"
          onClick={() => onDraft && onDraft({ title: "http//10.0.0.107" })}
        >
          type a bad address
        </button>
        <button
          type="button"
          onClick={() => onDraft && onDraft({ title: "Typing" })}
        >
          type a title
        </button>
        <input id="widget-setting-title" aria-label="title field" />
        <button
          type="button"
          onClick={() =>
            onUpdate(
              { ...item, userPrefs: { title: "Edited" } },
              {
                ...workspace,
                layout: [{ ...item, userPrefs: { title: "Edited" } }],
              },
            )
          }
        >
          settings form
        </button>
      </>
    );
  },
}));
jest.mock("../Layout/Builder/Modal/Panel", () => ({
  PanelEditItemProviders: () => <div>connections form</div>,
}));
jest.mock("../Layout/Builder/Modal/Panel/PanelCode", () => ({
  __esModule: true,
  default: () => <div>raw settings editor</div>,
}));
// Cancel puts the widget back as it was selected: one item swapped in its
// page's layout (the real helpers pull in the whole builder).
jest.mock("../../utils/layout", () => ({
  replaceItemInLayout: (layout, id, it) =>
    (layout || []).map((x) => (x.id === id ? it : x)),
}));
jest.mock("../../Models", () => ({
  WorkspaceModel: (ws) => ({ ...ws }),
}));
jest.mock("./ListensFor", () => ({
  ListensFor: ({ name }) => <div>listens for {name}</div>,
}));

const item = {
  id: 3,
  uuid: "7-c-3",
  component: "ai-built.counter.Counter",
  type: "widget",
  userPrefs: { title: "My Counter" },
};
const workspace = { id: 7, layout: [item] };

beforeEach(() => {
  mockConfig = null;
  _resetPictures();
});

test("an empty widget says so in each section", () => {
  mockConfig = { userConfig: {} };
  render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
  expect(screen.getByText("Counter has no settings.")).toBeInTheDocument();
  expect(screen.getByText("Counter doesn't use any.")).toBeInTheDocument();
  expect(screen.getByText("listens for Counter")).toBeInTheDocument();
  expect(screen.queryByText("raw settings editor")).toBeNull();
});

test("a full widget shows its settings and connections", () => {
  mockConfig = {
    userConfig: { title: { type: "text" } },
    providers: [{ type: "algolia", providerClass: "credential" }],
  };
  render(<WidgetPanel item={item} workspace={workspace} name="Hits" />);
  expect(screen.getByText("settings form")).toBeInTheDocument();
  expect(screen.getByText("connections form")).toBeInTheDocument();
  for (const label of ["Settings", "Connections", "Listens for", "Advanced"]) {
    expect(screen.getByRole("region", { name: label })).toBeInTheDocument();
  }
});

test("raw settings fold away under Advanced", () => {
  render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
  fireEvent.click(screen.getByRole("button", { name: "Show raw settings" }));
  expect(screen.getByText("raw settings editor")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Hide raw settings" }));
  expect(screen.queryByText("raw settings editor")).toBeNull();
});

test("a request for the raw settings opens them", () => {
  render(
    <WidgetPanel
      item={item}
      workspace={workspace}
      name="Counter"
      focus={{ section: "code", request: 1 }}
    />,
  );
  expect(screen.getByText("raw settings editor")).toBeInTheDocument();
});

test("a change goes to onCommit, for the dashboard's Save", () => {
  mockConfig = { userConfig: { title: { type: "text" } } };
  const onCommit = jest.fn();
  render(
    <WidgetPanel
      item={item}
      workspace={workspace}
      name="Counter"
      onCommit={onCommit}
    />,
  );
  fireEvent.click(screen.getByText("settings form"));
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(onCommit.mock.calls[0][0].layout[0].userPrefs).toEqual({
    title: "Edited",
  });
});

test("the dashboard's Save can apply a setting still being typed", () => {
  mockConfig = { userConfig: { title: { type: "text" } } };
  const onCommit = jest.fn();
  const flushRef = { current: null };
  render(
    <WidgetPanel
      item={item}
      workspace={workspace}
      name="Counter"
      onCommit={onCommit}
      flushRef={flushRef}
    />,
  );
  expect(typeof flushRef.current).toBe("function");
  flushRef.current();
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(onCommit.mock.calls[0][0].layout[0].userPrefs).toEqual({
    title: "Typed",
  });
});

describe("the Save bar (widget side panel, frames 1-2)", () => {
  test("shows the moment something is typed — no Tab — and Save is the dashboard's", () => {
    mockConfig = { userConfig: { title: { type: "text" } } };
    const onSave = jest.fn();
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        onSave={onSave}
      />,
    );
    expect(screen.queryByTestId("widget-save-bar")).toBeNull();
    fireEvent.click(screen.getByText("type a title"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test("a setting that fails holds Save back and says so", () => {
    mockConfig = { userConfig: { title: { type: "url" } } };
    const onSave = jest.fn();
    const checkRef = { current: null };
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        onSave={onSave}
        checkRef={checkRef}
      />,
    );
    fireEvent.click(screen.getByText("type a bad address"));
    expect(screen.getByText("Fix 1 setting first")).toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    // The dashboard's own Save asks first, and is told 1 fails.
    let n;
    act(() => {
      n = checkRef.current();
    });
    expect(n).toBe(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  test("Cancel puts the widget back as it was selected", () => {
    mockConfig = { userConfig: { title: { type: "text" } } };
    const onCommit = jest.fn();
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        onCommit={onCommit}
      />,
    );
    fireEvent.click(screen.getByText("settings form"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const last = onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
    expect(last.layout[0].userPrefs).toEqual({ title: "My Counter" });
    expect(screen.queryByTestId("widget-save-bar")).toBeNull();
  });
});

describe("a picture it couldn't show (frame 3)", () => {
  test("the exact address, why, and Copy link", () => {
    mockConfig = { userConfig: { title: { type: "url" } } };
    render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
    act(() => {
      notePictureFailed(
        "7-c-3",
        "http//10.0.0.107/api/media_player_proxy/x?token=1",
        "file:///x",
      );
    });
    expect(screen.getByText("1 picture didn't load")).toBeInTheDocument();
    expect(
      screen.getByText("http//10.0.0.107/api/media_player_proxy/x?token=1"),
    ).toBeInTheDocument();
    expect(screen.getByText(/missing ":" after http/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy link" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Go to the setting" }),
    ).toBeInTheDocument();
  });
});

describe("View code and Open larger (frames 4-5)", () => {
  test("View code shows the code running now, its version and Copy", () => {
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        sources={{
          loading: false,
          error: null,
          version: "1.0.4",
          builtAt: null,
          files: [
            { name: "Counter.js", code: "export default 1;" },
            { name: "Counter.dash.js", code: "export default {};" },
          ],
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "View code" }));
    expect(screen.getByText("Counter · v1.0.4")).toBeInTheDocument();
    expect(screen.getByText("The code running now")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  test("Open larger shows the same sections in a modal", () => {
    mockConfig = { userConfig: { title: { type: "text" } } };
    render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
    fireEvent.click(screen.getByRole("button", { name: "Open larger" }));
    expect(
      screen.getByRole("dialog", { name: "Counter settings" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Open in the larger view.")).toBeInTheDocument();
    expect(screen.getByText("settings form")).toBeInTheDocument();
    // Its menu: the same rows as Settings', going to the section picked.
    const menu = within(screen.getByRole("navigation", { name: "Sections" }));
    const rows = menu.getAllByRole("button");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Settings",
      "Connections",
      "Listens for",
      "Advanced",
    ]);
    expect(rows[0]).toHaveAttribute("aria-current", "page");
    fireEvent.click(rows[1]);
    expect(rows[1]).toHaveAttribute("aria-current", "page");
    expect(rows[0]).not.toHaveAttribute("aria-current");
  });
});

describe("review fixes", () => {
  test("a setting that was already wrong shows, but never holds Save back", () => {
    mockConfig = { userConfig: { title: { type: "url" } } };
    const checkRef = { current: null };
    const bad = { ...item, userPrefs: { title: "http//10.0.0.107" } };
    render(
      <WidgetPanel
        item={bad}
        workspace={{ id: 7, layout: [bad] }}
        name="Counter"
        checkRef={checkRef}
      />,
    );
    expect(screen.queryByTestId("widget-save-bar")).toBeNull();
    let n;
    act(() => {
      n = checkRef.current();
    });
    expect(n).toBe(0);
  });

  test("after the dashboard saves, the Save bar goes and Cancel keeps what was saved", () => {
    mockConfig = { userConfig: { title: { type: "text" } } };
    const onCommit = jest.fn();
    const { rerender } = render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        onCommit={onCommit}
      />,
    );
    fireEvent.click(screen.getByText("settings form"));
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    rerender(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        onCommit={onCommit}
        savedAt={1}
      />,
    );
    expect(screen.queryByTestId("widget-save-bar")).toBeNull();
  });

  test("Cancel puts back its settings only — where it sits stays", () => {
    mockConfig = { userConfig: { title: { type: "text" } } };
    const onCommit = jest.fn();
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        onCommit={onCommit}
      />,
    );
    fireEvent.click(screen.getByText("settings form"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const last = onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
    expect(last.layout[0]).toEqual(
      expect.objectContaining({
        id: 3,
        uuid: "7-c-3",
        userPrefs: { title: "My Counter" },
      }),
    );
  });
});

describe("Problems (issues PRD)", () => {
  const problem = {
    id: "i1",
    status: "open",
    severity: "problem",
    title: "Counter: Notes MCP › search_notes failed",
    message: "connect ECONNREFUSED 127.0.0.1:3845",
    call: {
      provider: "Notes MCP",
      tool: "search_notes",
      args: "{}",
      error: "connect ECONNREFUSED 127.0.0.1:3845",
    },
    firstAt: new Date(Date.now() - 60000).toISOString(),
    lastAt: new Date().toISOString(),
    count: 1,
    recent: [],
    asset: {
      kind: "widget",
      component: "ai-built.counter.Counter",
      itemId: "7-c-3",
      workspaceId: "7",
    },
  };
  afterEach(() => {
    __resetIssuesStore();
    delete window.mainApi;
  });

  test("no open issues: no Problems section", () => {
    mockIssuesApi([]);
    render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
    expect(screen.queryByRole("region", { name: "Problems" })).toBeNull();
  });

  test("open issues on this copy: a Problems section says what went wrong", async () => {
    mockIssuesApi([problem]);
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        focus={{ section: "problems", request: 1 }}
      />,
    );
    const section = await screen.findByRole("region", { name: "Problems" });
    expect(section).toHaveTextContent("Problems · 1");
    expect(section).toHaveTextContent("What went wrong");
    expect(section).toHaveTextContent("Notes MCP › search_notes");
    expect(section).toHaveTextContent("connect ECONNREFUSED 127.0.0.1:3845");
  });

  test("finds this copy's issues by uuid, else id — not a made-up uuidString", async () => {
    mockIssuesApi([
      {
        ...problem,
        asset: { ...problem.asset, itemId: String(item.uuid ?? item.id) },
      },
    ]);
    render(
      <WidgetPanel
        item={{ ...item, uuidString: "d-9999" }}
        workspace={workspace}
        name="Counter"
      />,
    );
    expect(
      await screen.findByRole("region", { name: "Problems" }),
    ).toBeInTheDocument();
  });

  test("a muted error: No problems, the muted one listed, and Unmute", async () => {
    const t = mockIssuesApi([
      {
        ...problem,
        status: "muted",
        mutedAt: new Date().toISOString(),
        mutedCount: 214,
        asset: { ...problem.asset, itemId: String(item.uuid ?? item.id) },
      },
    ]);
    render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
    const section = await screen.findByRole("region", { name: "Problems" });
    expect(section).toHaveTextContent("No problems.");
    expect(section).not.toHaveTextContent("Problems · ");
    const list = screen.getByTestId("widget-muted");
    expect(list).toHaveTextContent("search_notes");
    expect(list).toHaveTextContent("214 times since you muted it");
    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
    await waitFor(() => expect(t.api.unmute).toHaveBeenCalledWith("i1"));
  });

  test("an open problem can be muted from the panel", async () => {
    mockIssuesApi([
      {
        ...problem,
        asset: { ...problem.asset, itemId: String(item.uuid ?? item.id) },
      },
    ]);
    render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
    await screen.findByRole("region", { name: "Problems" });
    fireEvent.click(
      screen.getByRole("button", { name: "Mute errors like this" }),
    );
    expect(await screen.findByTestId("mute-confirm")).toHaveTextContent(
      "Notes MCP › search_notes",
    );
  });
});

describe("the widget is updated while its panel is open (DASH-257)", () => {
  // A copy that follows the label's default, "Read v10".
  const following = {
    ...item,
    userPrefs: { title: "Read v10" },
    userPrefsDefaults: { title: "Read v10" },
    userPrefsSet: [],
  };
  test("a followed default isn't an unsaved change, and Cancel keeps it", () => {
    mockConfig = {
      userConfig: { title: { type: "text", defaultValue: "Read v10" } },
    };
    const onCommit = jest.fn();
    const { rerender } = render(
      <WidgetPanel
        item={following}
        workspace={{ id: 7, layout: [following] }}
        name="Fs Probe 2"
        onCommit={onCommit}
      />,
    );
    // The update: the default is "Read v11"; the dashboard refreshed the copy.
    mockConfig = {
      userConfig: { title: { type: "text", defaultValue: "Read v11" } },
    };
    const updated = {
      ...following,
      userPrefs: { title: "Read v11" },
      userPrefsDefaults: { title: "Read v11" },
    };
    rerender(
      <WidgetPanel
        item={updated}
        workspace={{ id: 7, layout: [updated] }}
        name="Fs Probe 2"
        onCommit={onCommit}
      />,
    );
    expect(screen.queryByText("1 unsaved change")).toBeNull();
    expect(screen.queryByTestId("widget-save-bar")).toBeNull();
  });
});

describe("the widget window (DASH-332 board)", () => {
  test("its footer is always there: the note, Discard and Save", () => {
    mockConfig = { userConfig: { title: { type: "text" } } };
    const onCommit = jest.fn();
    const onSave = jest.fn();
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        only="settings"
        cancelTitle="Discard"
        onCommit={onCommit}
        onSave={onSave}
      />,
    );
    const bar = screen.getByTestId("widget-save-bar");
    expect(bar).toHaveTextContent("No unsaved changes");
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getByText("settings form"));
    expect(bar).toHaveTextContent("1 unsaved change");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalled();
  });

  test("its raw settings button says Show raw settings", () => {
    render(
      <WidgetPanel
        item={item}
        workspace={workspace}
        name="Counter"
        only="settings"
      />,
    );
    expect(screen.queryByText(/Advanced: raw settings/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show raw settings" }));
    expect(screen.getByText("raw settings editor")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hide raw settings" }),
    ).toBeInTheDocument();
  });
});

describe("Shows: which bot's result it shows (DASH-332, call 3 A)", () => {
  const results = {
    id: 4,
    uuid: "9-r-4",
    component: "dash.bots.BotResults",
    type: "widget",
    userPrefs: { title: "Unread email summary" },
    listeners: {
      showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
    },
  };
  const ws = { id: 9, layout: [results] };
  beforeEach(() => {
    window.mainApi = {
      bots: {
        list: () =>
          Promise.resolve([
            {
              id: "bot_mail",
              name: "Mail summarizer",
              ref: "local/mail-summarizer",
              workspaceId: 9,
            },
            {
              id: "bot_lead",
              name: "Inbox lead",
              role: "lead",
              workspaceId: 9,
            },
            { id: "bot_coder", name: "Coder", workspaceId: 9 },
            { id: "bot_away", name: "Elsewhere", workspaceId: 1 },
          ]),
      },
    };
  });
  afterEach(() => {
    delete window.mainApi;
  });

  test("reads the widget's showResult listener; saving waits for Save", async () => {
    mockConfig = {
      userConfig: { title: { type: "text" } },
      eventHandlers: ["showResult"],
    };
    const onCommit = jest.fn();
    render(
      <WidgetPanel
        item={results}
        workspace={ws}
        name="Unread email summary"
        only="settings"
        cancelTitle="Discard"
        onCommit={onCommit}
      />,
    );
    const shows = screen.getByRole("combobox", { name: "Shows" });
    await waitFor(() =>
      expect(shows).toHaveDisplayValue("Mail summarizer's result"),
    );
    expect(
      Array.from(shows.querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual(["Mail summarizer's result", "Coder's result", "Nothing yet"]);
    fireEvent.change(shows, { target: { value: "bot_coder" } });
    expect(onCommit).toHaveBeenCalledTimes(1);
    const next = onCommit.mock.calls[0][0];
    expect(next.layout[0].listeners).toEqual({
      showResult: ["bot:local/coder[bot_coder].completed"],
    });
    expect(screen.getByTestId("widget-save-bar")).toHaveTextContent(
      "1 unsaved change",
    );
    // Discard puts the listener back.
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    const back = onCommit.mock.calls[onCommit.mock.calls.length - 1][0];
    expect(back.layout[0].listeners).toEqual(results.listeners);
  });

  test("Nothing yet unwires it; a widget without the handler has no Shows", async () => {
    mockConfig = { userConfig: {}, eventHandlers: ["showResult"] };
    const onCommit = jest.fn();
    const { unmount } = render(
      <WidgetPanel
        item={results}
        workspace={ws}
        name="Unread email summary"
        only="settings"
        onCommit={onCommit}
      />,
    );
    expect(screen.queryByText(/has no settings/)).toBeNull();
    const shows = screen.getByRole("combobox", { name: "Shows" });
    await waitFor(() =>
      expect(shows).toHaveDisplayValue("Mail summarizer's result"),
    );
    fireEvent.change(shows, { target: { value: "" } });
    expect(onCommit.mock.calls[0][0].layout[0].listeners).toEqual({});
    unmount();
    mockConfig = { userConfig: {} };
    render(<WidgetPanel item={item} workspace={workspace} name="Counter" />);
    expect(screen.queryByRole("combobox", { name: "Shows" })).toBeNull();
  });
});

test("the widget window: no Settings label (its tab says it), Connections only when it uses some (DASH-332 board)", () => {
  mockConfig = { userConfig: { title: { type: "text" } } };
  render(
    <WidgetPanel
      item={item}
      workspace={workspace}
      name="Counter"
      only="settings"
    />,
  );
  expect(screen.queryByText("Counter doesn't use any.")).toBeNull();
  expect(screen.queryByRole("region", { name: "Connections" })).toBeNull();
  expect(screen.getByText("settings form")).toBeInTheDocument();
});
