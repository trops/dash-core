import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { ThemeContext } from "@trops/dash-react";
import { WidgetCard } from "./WidgetCard";
import { WidgetCardHeader } from "./WidgetCardHeader";
import { EditSelectionContext } from "../../../Dashboard/editSelection";
import { __resetIssuesStore } from "../../../../hooks/useIssues";
import { mockIssuesApi } from "../../../../__mocks__/mockIssuesApi";

jest.mock("../../../../ComponentManager", () => ({
  ComponentManager: {
    config: (component) =>
      component === "trops.composed.ComposedWidget3"
        ? {
            name: "My Workspace",
            icon: "cube",
            providers: [{ type: "slack", required: true }],
          }
        : component === "trops.feed.Feed"
          ? { name: "Feed", eventHandlers: ["onPick", "onClear"] }
          : null,
  },
}));
jest.mock("../../../../Context", () => ({
  AppContext: require("react").createContext({ providers: {} }),
}));
jest.mock("./WidgetIcon", () => ({ WidgetIcon: () => null }));

const theme = {
  "text-neutral-light": "text-neutral-100",
  "text-neutral-medium": "text-neutral-400",
};

function renderHeader(props = {}) {
  return render(
    <ThemeContext.Provider value={{ currentTheme: theme }}>
      <WidgetCardHeader
        item={{ component: "trops.composed.ComposedWidget3" }}
        onConfigure={jest.fn()}
        {...props}
      />
    </ThemeContext.Provider>,
  );
}

describe("WidgetCardHeader — design audit", () => {
  test("the title is the widget's name in the theme's strong text, not the default", () => {
    renderHeader();
    const title = screen.getByText("Composed Widget 3");
    expect(title.className).toMatch(/text-neutral-100/);
    expect(title.className).not.toMatch(/text-gray-/);
    expect(screen.queryByText("My Workspace")).toBeNull();
  });

  test("the package is a 12px muted meta line, never the internal id", () => {
    renderHeader();
    expect(screen.queryByText("trops.composed.ComposedWidget3")).toBeNull();
    const meta = screen.getByText("@trops/composed");
    expect(meta.className).toMatch(/text-xs/);
    expect(meta.className).toMatch(/text-neutral-400/);
  });

  test("an unresolved required provider marks the menu and Edit in panel", () => {
    renderHeader();
    const kebab = screen.getByRole("button", {
      name: "Composed Widget 3 options",
    });
    expect(kebab).toHaveAttribute("data-dot", "true");
    fireEvent.click(kebab);
    expect(
      screen.getByRole("menuitem", { name: /Edit in panel/ }),
    ).toHaveTextContent("!");
  });
});

/**
 * The ⋮ menu (consolidation Phase 3P): Edit in panel, one Change, then Move,
 * Split and Remove — no Configure / Providers / Listeners dialogs.
 */
describe("WidgetCardHeader — the ⋮ menu", () => {
  function open(props) {
    renderHeader(props);
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
  }

  // Through WidgetCard, which is what the grid renders.
  test("Swap for another widget, after Change", () => {
    const onSwap = jest.fn();
    const item = { component: "trops.composed.ComposedWidget3" };
    render(
      <ThemeContext.Provider value={{ currentTheme: theme }}>
        <WidgetCard.Header
          item={item}
          onEditWithAI={jest.fn()}
          onSwap={onSwap}
        />
      </ThemeContext.Provider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
    const items = screen
      .getAllByRole("menuitem")
      .map((b) => b.textContent.trim());
    // trops's widget, nobody signed in: someone else's.
    expect(items[0]).toBe("Remix Composed Widget 3");
    expect(items[1]).toMatch(/^Swap for another widget/);
    fireEvent.click(screen.getByRole("menuitem", { name: /Swap for/ }));
    expect(onSwap).toHaveBeenCalledWith(item);
  });

  test("your own says Change", () => {
    render(
      <ThemeContext.Provider value={{ currentTheme: theme }}>
        <EditSelectionContext.Provider value={{ username: "trops" }}>
          <WidgetCardHeader
            item={{ component: "trops.composed.ComposedWidget3" }}
            onEditWithAI={jest.fn()}
          />
        </EditSelectionContext.Provider>
      </ThemeContext.Provider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Change Composed Widget 3" }),
    ).toBeInTheDocument();
  });

  test("its items, in order", () => {
    open({
      onEditWithAI: jest.fn(),
      onMove: jest.fn(),
      onSplitHorizontal: jest.fn(),
      onSplitVertical: jest.fn(),
      onDelete: jest.fn(),
    });
    expect(
      screen.getAllByRole("menuitem").map((b) => b.textContent.trim()),
    ).toEqual([
      "Edit in panel !",
      "Remix Composed Widget 3",
      "View code",
      "Move to another cell",
      "Split side by side",
      "Split top and bottom",
      "Remove",
    ]);
    for (const old of ["Configure", "Providers", "Listeners"]) {
      expect(screen.queryByRole("menuitem", { name: old })).toBeNull();
    }
  });

  test("View code asks the dashboard to show the code it runs now", () => {
    const heard = [];
    const listen = (e) => heard.push(e.detail);
    window.addEventListener("dash:view-widget-code", listen);
    open({});
    fireEvent.click(screen.getByRole("menuitem", { name: /View code/ }));
    window.removeEventListener("dash:view-widget-code", listen);
    expect(heard).toHaveLength(1);
    expect(heard[0].component).toMatch(/ComposedWidget3$/);
  });

  test("each item calls its handler", () => {
    const onConfigure = jest.fn();
    const onEditWithAI = jest.fn();
    const onMove = jest.fn();
    const onSplitHorizontal = jest.fn();
    const onDelete = jest.fn();
    const item = { component: "trops.composed.ComposedWidget3" };
    const pick = (name) => {
      fireEvent.click(
        screen.getByRole("button", { name: "Composed Widget 3 options" }),
      );
      fireEvent.click(screen.getByRole("menuitem", { name }));
    };
    renderHeader({
      item,
      onConfigure,
      onEditWithAI,
      onMove,
      onSplitHorizontal,
      onDelete,
    });
    pick(/Edit in panel/);
    // Its Slack connection isn't set: the panel opens at Connections (4c).
    expect(onConfigure).toHaveBeenCalledWith(item, "providers");
    pick("Remix Composed Widget 3");
    expect(onEditWithAI).toHaveBeenCalledWith(item);
    pick("Move to another cell");
    expect(onMove).toHaveBeenCalledWith(item);
    pick("Split side by side");
    expect(onSplitHorizontal).toHaveBeenCalled();
    pick("Remove");
    expect(onDelete).toHaveBeenCalledWith(item);
  });
});

describe("WidgetCardHeader — what's missing (consolidation Phase 4c)", () => {
  const { AppContext } = require("../../../../Context");

  test("a missing connection: a pill that names it and opens Connections", () => {
    const onConfigure = jest.fn();
    const item = { component: "trops.composed.ComposedWidget3" };
    renderHeader({ item, onConfigure });
    const pill = screen.getByTestId("widget-fix-pill");
    expect(pill).toHaveTextContent("Needs a Slack connection");
    fireEvent.click(pill);
    expect(onConfigure).toHaveBeenCalledWith(item, "providers");
  });

  test("a default connection of that type counts: no pill, Edit in panel opens at the top", () => {
    const onConfigure = jest.fn();
    const item = { component: "trops.composed.ComposedWidget3" };
    render(
      <ThemeContext.Provider value={{ currentTheme: theme }}>
        <AppContext.Provider
          value={{
            providers: {
              "Work Slack": { type: "slack", isDefaultForType: true },
            },
          }}
        >
          <WidgetCardHeader item={item} onConfigure={onConfigure} />
        </AppContext.Provider>
      </ThemeContext.Provider>,
    );
    expect(screen.queryByTestId("widget-fix-pill")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /Edit in panel/ }));
    expect(onConfigure).toHaveBeenCalledWith(item, "edit");
  });

  test("listeners not connected: the pill (moved up from the footer) opens Listens for", () => {
    const onConfigure = jest.fn();
    const item = { component: "trops.feed.Feed", listeners: { onPick: ["x"] } };
    renderHeader({ item, onConfigure });
    const pill = screen.getByTestId("widget-fix-pill");
    expect(pill).toHaveTextContent("1 listener not connected");
    fireEvent.click(pill);
    expect(onConfigure).toHaveBeenCalledWith(item, "handlers");
  });

  test("no way to fix it (no panel): no pill", () => {
    render(
      <ThemeContext.Provider value={{ currentTheme: theme }}>
        <WidgetCardHeader
          item={{ component: "trops.composed.ComposedWidget3" }}
        />
      </ThemeContext.Provider>,
    );
    expect(screen.queryByTestId("widget-fix-pill")).toBeNull();
  });
});

test("a connection picked for it on the dashboard counts: no pill (4c)", () => {
  // LayoutGridContainer passes the dashboard's picks merged with its own.
  render(
    <ThemeContext.Provider value={{ currentTheme: theme }}>
      <WidgetCardHeader
        item={{ component: "trops.composed.ComposedWidget3" }}
        selectedProviders={{ slack: "Work Slack" }}
        onConfigure={jest.fn()}
      />
    </ThemeContext.Provider>,
  );
  expect(screen.queryByTestId("widget-fix-pill")).toBeNull();
});

describe("Move to page ▸ (move a widget to another page, frame 1)", () => {
  const { EditSelectionContext } = require("../../../Dashboard/editSelection");
  const { LayoutPageContext } = require("../WorkspaceScopeContext");
  test("lists the pages, this one marked and not pickable, plus a new page", () => {
    const moveToPage = jest.fn();
    render(
      <ThemeContext.Provider value={{ currentTheme: theme }}>
        <EditSelectionContext.Provider
          value={{
            available: true,
            editing: true,
            pages: [
              { id: "home", name: "Home" },
              { id: "music", name: "Music" },
            ],
            moveToPage,
          }}
        >
          <LayoutPageContext.Provider value="music">
            <WidgetCardHeader
              item={{
                component: "trops.composed.ComposedWidget3",
                uuid: "u-1",
              }}
              onConfigure={jest.fn()}
            />
          </LayoutPageContext.Provider>
        </EditSelectionContext.Provider>
      </ThemeContext.Provider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to page" }));
    const sub = screen.getByRole("menu", { name: "Move to page" });
    expect(
      Array.from(sub.querySelectorAll("[role=menuitem]")).map(
        (b) => b.textContent,
      ),
    ).toEqual(["Home", "Music (here now)", "+ New page"]);
    expect(
      screen.getByRole("menuitem", { name: "Music (here now)" }),
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Home" }));
    expect(moveToPage).toHaveBeenCalledWith(
      "u-1",
      "home",
      "Composed Widget 3",
      "music",
    );
  });

  test("outside the editor there's no Move to page", () => {
    renderHeader({
      item: { component: "trops.composed.ComposedWidget3", uuid: "u-1" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
    expect(screen.queryByRole("menuitem", { name: "Move to page" })).toBeNull();
  });
});

describe("WidgetCardHeader — problems chip (issues PRD)", () => {
  afterEach(() => {
    __resetIssuesStore();
    delete window.mainApi;
  });

  test("a copy with open issues shows a red chip; See what went wrong opens Problems", async () => {
    mockIssuesApi([
      {
        id: "i1",
        status: "open",
        severity: "problem",
        title: "Feed: Notes MCP › search_notes failed",
        message: "connect ECONNREFUSED",
        call: null,
        lastAt: new Date().toISOString(),
        count: 1,
        asset: {
          kind: "widget",
          component: "trops.feed.Feed",
          itemId: "5-f-2",
          workspaceId: "5",
        },
      },
    ]);
    const onConfigure = jest.fn();
    const item = { component: "trops.feed.Feed", uuid: "5-f-2", id: 2 };
    renderHeader({ item, onConfigure, workspaceId: 5 });
    const chip = await screen.findByTestId("widget-issue-chip");
    expect(chip).toHaveTextContent("1 problem");
    fireEvent.click(chip);
    fireEvent.click(
      screen.getByRole("button", { name: "See what went wrong" }),
    );
    expect(onConfigure).toHaveBeenCalledWith(item, "problems");
  });

  test("finds its issues by the id they are recorded with (uuid, else id — never uuidString)", async () => {
    mockIssuesApi([
      {
        id: "i2",
        status: "open",
        severity: "problem",
        title: "Feed crashed",
        message: "boom",
        lastAt: new Date().toISOString(),
        count: 1,
        asset: {
          kind: "widget",
          component: "trops.feed.Feed",
          itemId: "2",
          workspaceId: "5",
        },
      },
    ]);
    // No uuid: a made-up uuidString must not hide the chip.
    const item = { component: "trops.feed.Feed", uuidString: "d-4821", id: 2 };
    renderHeader({ item, workspaceId: 5 });
    expect(await screen.findByTestId("widget-issue-chip")).toHaveTextContent(
      "1 problem",
    );
  });

  test("no open issues: no chip", () => {
    mockIssuesApi([]);
    renderHeader({ item: { component: "trops.feed.Feed", uuid: "5-f-2" } });
    expect(screen.queryByTestId("widget-issue-chip")).toBeNull();
  });
});

// DASH-331 (the Layout editor board): the menu's layout items in the board's
// order, and a checkbox to pick the cell for a merge.
describe("WidgetCardHeader — the Layout editor board (DASH-331)", () => {
  const { EditSelectionContext } = require("../../../Dashboard/editSelection");
  const { LayoutPageContext } = require("../WorkspaceScopeContext");

  test("Move to another cell comes before Move to page ▸", () => {
    render(
      <ThemeContext.Provider value={{ currentTheme: theme }}>
        <EditSelectionContext.Provider
          value={{
            available: true,
            editing: true,
            pages: [{ id: "home", name: "Home" }],
            moveToPage: jest.fn(),
          }}
        >
          <LayoutPageContext.Provider value="home">
            <WidgetCardHeader
              item={{
                component: "trops.composed.ComposedWidget3",
                uuid: "u-1",
              }}
              onConfigure={jest.fn()}
              onMove={jest.fn()}
              onSplitHorizontal={jest.fn()}
              onSplitVertical={jest.fn()}
              onDelete={jest.fn()}
            />
          </LayoutPageContext.Provider>
        </EditSelectionContext.Provider>
      </ThemeContext.Provider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Composed Widget 3 options" }),
    );
    const items = screen
      .getAllByRole("menuitem")
      .map((b) => b.textContent.trim());
    const layout = items.filter((t) =>
      /^(Move to another cell|Move to page|Split side by side|Split top and bottom|Remove)/.test(
        t,
      ),
    );
    expect(layout.map((t) => t.replace(/\s*▸$/, ""))).toEqual([
      "Move to another cell",
      "Move to page",
      "Split side by side",
      "Split top and bottom",
      "Remove",
    ]);
  });

  test("Select <widget> for merge is a checkbox before the title", () => {
    const onToggleSelect = jest.fn();
    renderHeader({ onToggleSelect, isSelectable: true });
    const box = screen.getByRole("checkbox", {
      name: "Select Composed Widget 3 for merge",
    });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(onToggleSelect).toHaveBeenCalled();
  });

  test("a cell that isn't next to the picked ones can't be ticked", () => {
    renderHeader({ onToggleSelect: jest.fn(), isSelectable: false });
    expect(
      screen.getByRole("checkbox", {
        name: "Select Composed Widget 3 for merge",
      }),
    ).toBeDisabled();
  });

  test("an empty cell is named by its number", () => {
    renderHeader({ item: null, cellNumber: "1.2", onToggleSelect: jest.fn() });
    expect(
      screen.getByRole("checkbox", { name: "Select cell 1.2 for merge" }),
    ).toBeInTheDocument();
  });
});
