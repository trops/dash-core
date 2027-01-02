import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { StartPage } from "./StartPage";

const WS = [
  { id: 1, name: "Journal", layout: [] },
  { id: 2, name: "Morning Brief", layout: [] },
];
const settle = () => act(async () => {});

let heard;
const hear = (e) => heard.push({ type: e.type, ...e.detail });
const EVENTS = ["dash:open-workspace", "dash:open-create", "dash:open-job"];

function api({ claude = true, state = "ready", install } = {}) {
  window.mainApi = {
    session: {
      getRecents: jest.fn(async () => [
        { workspaceId: 2, openedAt: new Date().toISOString() },
      ]),
    },
    llm: { checkCliAvailable: jest.fn(async () => ({ available: claude })) },
    bots: {
      list: jest.fn(async () => []),
      listClaudeConnectors: jest.fn(async () => ({ state })),
      getSettings: jest.fn(async () => ({ aiResolved: {} })),
      setSettings: jest.fn(async () => ({})),
    },
    themes: { installThemeFromRegistry: install || jest.fn() },
  };
}

const theme = {
  themeVariant: "dark",
  changeThemeVariant: jest.fn(),
  changeThemesForApplication: jest.fn(),
  rawThemes: { "theme-1": { name: "Dash" } },
  currentThemeKey: "theme-1",
  currentTheme: {},
};
const app = {
  providers: {},
  credentials: { appId: "app" },
  changeApplicationTheme: jest.fn(),
};
const draw = (props, ctx = {}) => (
  <AppContext.Provider value={{ ...app, ...ctx }}>
    <ThemeContext.Provider value={theme}>
      <StartPage loaded workspaces={[]} onOpen={() => {}} {...props} />
    </ThemeContext.Provider>
  </AppContext.Provider>
);

beforeEach(() => {
  jest.clearAllMocks();
  heard = [];
  EVENTS.forEach((n) => window.addEventListener(n, hear));
});
afterEach(() => {
  EVENTS.forEach((n) => window.removeEventListener(n, hear));
  delete window.mainApi;
});

describe("StartPage", () => {
  it("shows neither screen until the dashboards have loaded", async () => {
    api();
    render(draw({ loaded: false }));
    await settle();
    expect(screen.queryByTestId("first-screen")).toBeNull();
    expect(screen.queryByTestId("home-screen")).toBeNull();
  });

  it("isn't the first screen when the dashboards couldn't be read", async () => {
    api();
    render(draw({ loaded: false, failed: true }));
    await settle();
    expect(screen.queryByTestId("first-screen")).toBeNull();
    expect(screen.getByText("Your dashboards couldn't be loaded")).toBeTruthy();
  });

  it("home: the last opened first, and a card opens its dashboard", async () => {
    api();
    const onOpen = jest.fn();
    render(draw({ workspaces: WS, onOpen }));
    await settle();
    const cards = screen.getAllByTestId("home-card");
    expect(cards[0].textContent).toMatch(/Morning Brief/);
    fireEvent.click(cards[0]);
    expect(onOpen).toHaveBeenCalledWith(WS[1]);
  });

  it("home: only the last three opened; View more goes to all of them", async () => {
    api();
    const onViewMore = jest.fn();
    const more = [3, 4, 5].map((id) => ({ id, name: `D${id}`, layout: [] }));
    render(draw({ workspaces: [...WS, ...more], onViewMore }));
    await settle();
    const cards = screen.getAllByTestId("home-card");
    expect(cards).toHaveLength(3);
    expect(cards[0].textContent).toMatch(/Morning Brief/);
    fireEvent.click(screen.getByLabelText("View more dashboards"));
    expect(onViewMore).toHaveBeenCalledWith("dashboards");
  });

  it("home: its jobs open on their dashboard; the setup steps aren't there", async () => {
    api();
    window.mainApi.bots.listJobs = jest.fn(async () => [
      {
        id: "j1",
        title: "Cut list",
        status: "running",
        workspaceId: 1,
        createdAt: new Date().toISOString(),
        steps: [],
      },
    ]);
    const onViewMore = jest.fn();
    render(draw({ workspaces: WS, onViewMore }));
    await settle();
    const row = screen.getByTestId("home-job");
    expect(row.textContent).toMatch(/Journal/);
    fireEvent.click(row.querySelector("button"));
    expect(heard).toEqual([
      { type: "dash:open-job", workspaceId: "1", jobId: "j1" },
    ]);
    fireEvent.click(screen.getByLabelText("View more jobs"));
    expect(onViewMore).toHaveBeenCalledWith("jobs");
    expect(screen.queryByText("Add a provider")).toBeNull();
    expect(screen.queryByLabelText("Use Evergreen Pine")).toBeNull();
  });

  it("Dash Lead is alive on both screens; the other characters are still", async () => {
    api();
    for (const workspaces of [[], WS]) {
      const view = render(draw({ workspaces }));
      await settle();
      const moods = screen
        .getAllByTestId("bot-character")
        .map((c) => c.getAttribute("data-mood"));
      expect(moods[0]).toBe("hello");
      expect(moods.slice(1).every((m) => m === null)).toBe(true);
      view.unmount();
    }
  });

  it("home: says so when there are no jobs", async () => {
    api();
    render(draw({ workspaces: WS }));
    await settle();
    expect(screen.getByText("No jobs yet")).toBeTruthy();
  });

  it("home: an idea fills the box, and Send starts a Dash Lead conversation", async () => {
    api();
    render(draw({ workspaces: WS }));
    await settle();
    fireEvent.click(screen.getByText("Make me a habit tracker"));
    expect(heard).toEqual([]);
    // The left nav gets out of the conversation's way (John, 2027-01-01).
    const onNav = jest.fn();
    window.addEventListener("dash:set-nav-sidebar", onNav);
    fireEvent.click(screen.getByText("Send"));
    window.removeEventListener("dash:set-nav-sidebar", onNav);
    expect(onNav.mock.calls[0][0].detail).toEqual({ collapsed: true });
    expect(heard).toEqual([
      {
        type: "dash:open-workspace",
        key: "role:dashlead",
        say: "Make me a habit tracker",
      },
    ]);
    expect(screen.getByLabelText("Ask Dash Lead").value).toBe("");
  });
});

describe("FirstScreen", () => {
  it("with no AI model, Send is off and says why", async () => {
    api({ claude: false });
    render(draw());
    await settle();
    fireEvent.click(screen.getByText("Watch my pull requests"));
    expect(screen.getByText("Send").closest("button").disabled).toBe(true);
    expect(screen.getByText("Connect an AI model first")).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText("Ask Dash Lead"), {
      key: "Enter",
    });
    expect(heard).toEqual([]);
  });

  it("Claude Code that isn't signed in isn't connected; Connect says what to do", async () => {
    api({ state: "not-signed-in" });
    render(draw());
    await settle();
    expect(screen.queryByText("Connected")).toBeNull();
    fireEvent.click(screen.getByLabelText("Connect: Claude subscription"));
    await waitFor(() => screen.getByText("claude auth login"));
  });

  it("a signed-in Claude Code is connected, and Send works", async () => {
    api();
    render(draw());
    await waitFor(() => screen.getByText("Connected"));
    expect(screen.queryByText("Connect an AI model first")).toBeNull();
  });

  it("a first key makes Dash run on it; with the subscription it doesn't", async () => {
    const key = { a: { type: "anthropic", providerClass: "credential" } };
    for (const claude of [false, true]) {
      api({ claude });
      const view = render(draw());
      await settle();
      fireEvent.click(screen.getByLabelText("Add key: Anthropic API key"));
      view.rerender(draw({}, { providers: key }));
      await settle();
      const calls = window.mainApi.bots.setSettings.mock.calls;
      if (claude) expect(calls).toEqual([]);
      else expect(calls[0][0].ai.backend).toBe("api");
      view.unmount();
    }
  });

  it("a theme is installed and used in one click", async () => {
    const themes = { "theme-1": {}, pine: { name: "Evergreen Pine" } };
    api({
      install: jest.fn(async () => ({
        success: true,
        themeKey: "pine",
        themes,
      })),
    });
    render(draw());
    await settle();
    fireEvent.click(screen.getByLabelText("Use Evergreen Pine"));
    await settle();
    expect(window.mainApi.themes.installThemeFromRegistry).toHaveBeenCalledWith(
      "app",
      "trops/evergreen-pine",
    );
    expect(theme.changeThemesForApplication).toHaveBeenCalledWith(themes);
    expect(app.changeApplicationTheme).toHaveBeenCalledWith("pine");
  });

  it("says so when a theme can't be downloaded; light and dark still work", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    api({ install: jest.fn(async () => ({ success: false })) });
    render(draw());
    await settle();
    fireEvent.click(screen.getByLabelText("Use Nordic Frost"));
    await waitFor(() => screen.getByRole("alert"));
    fireEvent.click(screen.getByText("Light"));
    expect(theme.changeThemeVariant).toHaveBeenCalledWith("light");
    console.warn.mockRestore();
  });

  it("the theme in use says so", async () => {
    api();
    render(
      <AppContext.Provider value={app}>
        <ThemeContext.Provider
          value={{
            ...theme,
            rawThemes: { pine: { name: "Evergreen Pine" } },
            currentThemeKey: "pine",
          }}
        >
          <StartPage loaded workspaces={[]} onOpen={() => {}} />
        </ThemeContext.Provider>
      </AppContext.Provider>,
    );
    await settle();
    expect(screen.getByLabelText("Evergreen Pine, in use")).toBeTruthy();
    expect(document.querySelectorAll('[data-used="true"]').length).toBe(1);
  });

  it("a second provider can be added", async () => {
    api();
    render(draw());
    await settle();
    fireEvent.click(screen.getByText("Add a provider"));
    await settle();
    expect(screen.getAllByRole("dialog").length).toBe(1);
  });

  it("a theme made with Create your own is used", async () => {
    api();
    const view = render(draw());
    await settle();
    fireEvent.click(screen.getAllByText("Create your own")[0]);
    view.rerender(
      <AppContext.Provider value={app}>
        <ThemeContext.Provider
          value={{
            ...theme,
            rawThemes: { ...theme.rawThemes, mine: { name: "Mine" } },
          }}
        >
          <StartPage loaded workspaces={[]} onOpen={() => {}} />
        </ThemeContext.Provider>
      </AppContext.Provider>,
    );
    expect(app.changeApplicationTheme).toHaveBeenCalledWith("mine");
  });

  it("the box to ask Dash Lead is right under its hello, before the steps", async () => {
    api();
    render(draw());
    await settle();
    const box = screen.getByLabelText("Ask Dash Lead");
    const step = screen.getByLabelText("Choose a look");
    expect(
      box.compareDocumentPosition(step) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("Journal and Morning Brief can't be picked yet", async () => {
    api();
    render(draw());
    await settle();
    const starters = screen.getAllByTestId("start-starter");
    expect(starters).toHaveLength(2);
    starters.forEach((s) => {
      expect(s.tagName).toBe("DIV");
      expect(s.textContent).toMatch(/Coming soon/);
    });
  });

  it("opens the registry's dashboards and themes, and makes a new theme or dashboard", async () => {
    api();
    render(draw());
    await settle();
    const [themes, dashboards] = screen.getAllByText("Browse the registry");
    fireEvent.click(dashboards);
    fireEvent.click(themes);
    const [theme, dashboard] = screen.getAllByText("Create your own");
    fireEvent.click(theme);
    fireEvent.click(dashboard);
    // A blank one is a choice in the Create window (John, 2027-01-01).
    expect(screen.queryByText("Start with a blank dashboard")).toBeNull();
    screen.getByText("Load a profile from my account");
    expect(heard.map((h) => [h.making.kind, h.way])).toEqual([
      ["dashboard", "registry"],
      ["theme", "registry"],
      ["theme", undefined],
      ["dashboard", undefined],
    ]);
  });
});
