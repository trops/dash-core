import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";

// The add flows' screens (DASH-315), drawn as the approved boards have
// them: AddInPlace (the cell's picker), AddGallery, AddConfigure and the
// AddViaLead board's preview ghost.

jest.mock("react-dnd", () => ({ useDrag: () => [{}, null] }), {
  virtual: true,
});
jest.mock("../../Layout/Builder/index", () => ({}));
jest.mock("../../Layout/index", () => ({}));
jest.mock("../../AppPages/WidgetPreview", () => ({
  WidgetPreview: ({ settings }) => (
    <div data-testid="widget-preview">{JSON.stringify(settings)}</div>
  ),
}));
// The registry's search, as the server does it: a package matches a word
// of the query in its description.
jest.mock("../../../hooks/useRegistrySearch", () => {
  const React = require("react");
  const ALL = [
    {
      key: "review/ReviewQueue",
      name: "Review queue",
      description: "pull requests and tickets waiting for review",
      packageName: "review",
    },
  ];
  return {
    useRegistrySearch: () => {
      const [q, setSearchQuery] = React.useState("");
      const words = q
        .toLowerCase()
        .split(/\s+/)
        .filter((x) => x.length > 3);
      return {
        flatWidgets: ALL.filter(
          (w) => !words.length || words.some((x) => w.description.includes(x)),
        ),
        isLoading: false,
        setSearchQuery,
      };
    },
    registryInstallArgs: () => ({ scopedId: "review", resolvedUrl: "" }),
  };
});
jest.mock("../../../ComponentManager", () => {
  const MAP = {
    "dash.bots.JobRun": { type: "widget", displayName: "Job run" },
    "trops.github.PullRequests": {
      type: "widget",
      displayName: "Pull requests",
      providers: [{ type: "github" }],
      userConfig: {
        filter: {
          type: "select",
          displayName: "Show",
          defaultValue: "review",
          options: [
            { value: "review", displayName: "Waiting for review" },
            { value: "all", displayName: "All open and recent" },
          ],
        },
      },
    },
    "trops.jira.TicketList": {
      type: "widget",
      displayName: "Ticket list",
      providers: [{ type: "jira" }],
    },
  };
  return { ComponentManager: { map: () => MAP, config: (k) => MAP[k] } };
});
jest.mock("../../../Widgets/Bots", () => ({
  BOT_WIDGET_CONFIGS: [{ id: "dash.bots.JobRun" }],
}));

import { AppContext } from "../../../Context/App/AppContext";
import { AddInPlaceTile } from "./AddInPlaceTile";
import { AddGallery, aboutWidget } from "./AddGallery";
import { AddConfigure } from "./AddConfigure";
import { useOpenPicker } from "./addFlowStore";
import { PreviewGhost } from "./PreviewGhost";

const app = { providers: { "My Jira": { type: "jira" } } };
const wrap = (ui) => (
  <AppContext.Provider value={app}>{ui}</AppContext.Provider>
);
const page = {
  id: 7,
  name: "Code Factory",
  layout: [
    {
      id: 1,
      parent: 0,
      type: "grid",
      component: "LayoutGridContainer",
      grid: {
        rows: 1,
        cols: 3,
        1.1: { component: 2, hide: false },
        1.2: { component: null, hide: false },
        1.3: { component: null, hide: false },
      },
    },
    {
      id: 2,
      parent: 1,
      type: "widget",
      component: "trops.jira.TicketList",
      userPrefs: { title: "Open tickets" },
    },
  ],
};

let events;
const on = (e) => events.push(e.detail);
beforeEach(() => {
  events = [];
  window.addEventListener("dash:add-widget", on);
  window.localStorage.clear();
});
afterEach(() => {
  window.removeEventListener("dash:add-widget", on);
});

describe("AddInPlace board: the empty cell and its picker", () => {
  const cell = { gridItemId: 1, cellNumber: "1.2", scope: "main" };
  const Reset = () => {
    const [, set] = useOpenPicker();
    return <button onClick={() => set(null)}>reset</button>;
  };
  const tile = () =>
    wrap(
      <>
        <Reset />
        <AddInPlaceTile cell={cell} ctx={{ workspaceId: 7, dashboard: page }} />
      </>,
    );

  test("+ Add something here opens the picker; Cancel closes it", () => {
    render(tile());
    fireEvent.click(screen.getByText("+ Add something here"));
    expect(screen.getByText("What should go here?")).toBeInTheDocument();
    expect(screen.getByText("More choices…")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText("+ Add something here")).toBeInTheDocument();
  });

  test("what's typed: two choices, Try and More choices…", () => {
    render(tile());
    fireEvent.click(screen.getByText("reset"));
    fireEvent.click(screen.getByText("+ Add something here"));
    fireEvent.change(screen.getByLabelText("What should go here?"), {
      target: { value: "pull requests review" },
    });
    const rows = screen.getAllByTestId("add-in-place-choice");
    expect(rows.map((r) => r.textContent)).toEqual([
      "Pull requestsTry",
      "Review queueRegistryTry",
    ]);
    fireEvent.click(screen.getAllByText("Try")[0]);
    fireEvent.click(screen.getAllByText("Try")[1]);
    fireEvent.click(screen.getByText("More choices…"));
    expect(events).toEqual([
      {
        workspaceId: 7,
        open: "configure",
        widgetKey: "trops.github.PullRequests",
        cell,
      },
      {
        workspaceId: 7,
        open: "install",
        registry: expect.objectContaining({ name: "Review queue" }),
        cell,
      },
      { workspaceId: 7, open: "gallery", query: "pull requests review", cell },
    ]);
  });
});

describe("AddGallery board", () => {
  const props = () => ({
    dashboard: page,
    request: {},
    onAdd: jest.fn(),
    onInstall: jest.fn(),
    onConnect: jest.fn(),
    onBuild: jest.fn(),
    onClose: jest.fn(),
  });

  test("its header, categories and All's cards", () => {
    const p = props();
    render(wrap(<AddGallery {...p} />));
    expect(screen.getByText("Add to Code Factory")).toBeInTheDocument();
    for (const c of ["All", "Dash", "Made by you", "Registry", "Clear"])
      expect(screen.getByText(c)).toBeInTheDocument();
    // All of them, Ticket list (on the dashboard already) too. Pull requests
    // needs GitHub: Connect, then add.
    const cards = screen.getAllByTestId("add-gallery-card");
    expect(cards.map((c) => c.textContent)).toEqual([
      "Job runNo description yetAdd",
      "Ticket listJira ✓No description yetAdd",
      "Pull requestsNeeds GitHubNo description yetConnect, then add",
    ]);
    fireEvent.click(screen.getByLabelText("Add Job run"));
    expect(p.onAdd).toHaveBeenCalledWith("dash.bots.JobRun", null);
    fireEvent.click(screen.getByText("Connect, then add"));
    expect(p.onConnect).toHaveBeenCalledWith("github");
    fireEvent.click(screen.getByText("← Code Factory"));
    expect(p.onClose).toHaveBeenCalled();
  });

  test("a card says what its widget does, else where it's from", () => {
    expect(aboutWidget({ description: "Your open PRs" })).toBe("Your open PRs");
    expect(aboutWidget({ packageDescription: "Weather" })).toBe("Weather");
    expect(
      aboutWidget({
        description: "AI-generated widget: Notes",
        _sourcePackage: "@ai-built/notes",
      }),
    ).toBe("No description yet · @ai-built/notes");
  });

  test("a search lists its matches, Install and try, Describe and build", () => {
    const p = props();
    render(wrap(<AddGallery {...p} request={{ query: "tickets" }} />));
    expect(screen.getByText('2 matches for "tickets"')).toBeInTheDocument();
    fireEvent.click(screen.getByText("Install and try"));
    expect(p.onInstall).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Review queue" }),
      null,
    );
    fireEvent.click(screen.getByText("Describe and build"));
    fireEvent.click(screen.getByText("Start building"));
    expect(p.onBuild).toHaveBeenCalledWith("tickets", null);
  });

  test("no matches: Build it; Clear empties the search", () => {
    const p = props();
    render(
      wrap(
        <AddGallery
          {...p}
          request={{ query: "release notes for this week" }}
        />,
      ),
    );
    expect(
      screen.getByText('No matches for "release notes for this week"'),
    ).toBeInTheDocument();
    expect(screen.getByTestId("add-gallery-build")).toBeInTheDocument();
    // Widgets only: bots join from the team.
    expect(screen.queryByText("Bots")).toBeNull();
    expect(screen.queryByText("See bots")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });
});

describe("AddConfigure board", () => {
  test("its steps, live title, settings, Where it goes and Add", () => {
    const onAdd = jest.fn();
    render(
      wrap(
        <AddConfigure
          dashboard={page}
          page={page}
          request={{ widgetKey: "trops.github.PullRequests", cell: null }}
          onAdd={onAdd}
          onBack={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(screen.getByText("← All widgets")).toBeInTheDocument();
    expect(screen.getByText("2 Try with your data")).toBeInTheDocument();
    expect(
      screen.getByText("Pull requests · waiting for review"),
    ).toBeInTheDocument();
    expect(screen.getByText("Show")).toBeInTheDocument();
    expect(screen.getByText("3 · Where it goes")).toBeInTheDocument();
    const slots = screen
      .getByTestId("add-configure-map")
      .querySelectorAll("button");
    expect([...slots].map((b) => b.textContent)).toEqual([
      "Open tickets",
      "Pull requests",
      "empty",
    ]);
    fireEvent.click(slots[2]);
    fireEvent.click(screen.getByText("Add to Code Factory"));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        widgetKey: "trops.github.PullRequests",
        cell: "1.3",
        settings: { filter: "review" },
        listen: null,
      }),
    );
  });
});

describe("AddConfigure from a cell", () => {
  test("it goes in that cell: nothing asks where or what size", () => {
    const onAdd = jest.fn();
    render(
      wrap(
        <AddConfigure
          dashboard={page}
          page={page}
          request={{
            widgetKey: "trops.github.PullRequests",
            cell: { gridItemId: 1, cellNumber: "1.3" },
          }}
          onAdd={onAdd}
          onBack={() => {}}
          onClose={() => {}}
        />,
      ),
    );
    expect(screen.queryByText("3 · Where it goes")).toBeNull();
    expect(screen.queryByText("3 Place")).toBeNull();
    expect(screen.queryByText("Size")).toBeNull();
    fireEvent.click(screen.getByText("Add to Code Factory"));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ cell: "1.3" }),
    );
  });
});

describe("AddViaLead board: Preview on dashboard", () => {
  test("the ghost shows the widget's name, Preview and the lead's lines", () => {
    render(
      <PreviewGhost
        ghost={{
          workspaceId: 7,
          name: "Pull requests",
          lines: ["fix/DASH-251"],
        }}
      />,
    );
    expect(screen.getByText("Pull requests")).toBeInTheDocument();
    expect(screen.getByText("Preview")).toBeInTheDocument();
    expect(screen.getByText("fix/DASH-251")).toBeInTheDocument();
  });
});
