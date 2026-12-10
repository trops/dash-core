import React, { useEffect } from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { GridCellFrame } from "./GridCellFrame";
import { __resetIssuesStore } from "../../../hooks/useIssues";
import { mockIssuesApi } from "../../../__mocks__/mockIssuesApi";
import { retryWidget } from "../../Issues/issueActions";

/**
 * A grid cell's widget must stay mounted when the dashboard switches
 * between view and edit mode (create-entry phase 1c). Before, view mode
 * drew the widget bare (or in a popout wrapper declared inside the grid's
 * render — a new component type every render) and edit mode drew it in a
 * card, so React rebuilt every widget, reconnecting its providers.
 */

let mounts = 0;
function Widget() {
  useEffect(() => {
    mounts += 1;
  }, []);
  return <div>widget body</div>;
}

// Stands in for the drag/drop cell body: one component type in both modes.
const Body = ({ children }) => <div>{children}</div>;

function frame(editing, extra = {}) {
  return (
    <GridCellFrame
      editing={editing}
      header={<div>edit header</div>}
      footer={<div>edit footer</div>}
      {...extra}
    >
      <Body>
        <Widget />
      </Body>
    </GridCellFrame>
  );
}

beforeEach(() => {
  mounts = 0;
});

describe("GridCellFrame", () => {
  test("the widget mounts once across view → edit → view", () => {
    const { rerender } = render(frame(false));
    rerender(frame(true));
    rerender(frame(false));
    expect(mounts).toBe(1);
    expect(screen.getByText("widget body")).toBeInTheDocument();
  });

  test("header and footer show only while editing", () => {
    const { rerender } = render(frame(false));
    expect(screen.queryByText("edit header")).toBeNull();
    expect(screen.queryByText("edit footer")).toBeNull();
    rerender(frame(true));
    expect(screen.getByText("edit header")).toBeInTheDocument();
    expect(screen.getByText("edit footer")).toBeInTheDocument();
  });

  test("view mode: a ⋯ in the corner pops it out — shown on hover or keyboard focus; editing has none", () => {
    const onPopout = jest.fn();
    const { rerender } = render(
      frame(false, { onPopout, label: "Important Emails" }),
    );
    const menu = screen.getByTestId("widget-frame-menu");
    expect(menu.className).toMatch(/opacity-0/);
    fireEvent.mouseEnter(screen.getByTestId("widget-frame"));
    expect(menu.className).toMatch(/opacity-100/);
    fireEvent.mouseLeave(screen.getByTestId("widget-frame"));
    expect(menu.className).toMatch(/opacity-0/);
    // Keyboard: focusing the ⋯ shows it.
    const button = screen.getByLabelText("Important Emails widget menu");
    fireEvent.focus(button);
    expect(menu.className).toMatch(/opacity-100/);
    fireEvent.click(button);
    fireEvent.click(screen.getByText("Pop out"));
    expect(onPopout).toHaveBeenCalled();
    rerender(frame(true, { onPopout, label: "Important Emails" }));
    expect(screen.queryByLabelText("Important Emails widget menu")).toBeNull();
  });

  test("the WidgetMenu board's menu (DASH-314): its items, a count on Events", () => {
    const calls = [];
    const item = (label, extra = {}) => ({
      label,
      onClick: () => calls.push(label),
      ...extra,
    });
    render(
      frame(false, {
        label: "Open tickets",
        onPopout: () => {},
        menuItems: [
          item("Settings"),
          item("Events", { badge: 1 }),
          item("Pop out"),
          item("Move or resize…"),
          item("Remove from dashboard", { danger: true }),
        ],
      }),
    );
    fireEvent.click(screen.getByLabelText("Open tickets widget menu"));
    for (const name of [
      "Settings",
      "Pop out",
      "Move or resize…",
      "Remove from dashboard",
    ]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByText("Events").parentElement).toHaveTextContent(
      "Events1",
    );
    fireEvent.click(screen.getByText("Move or resize…"));
    expect(calls).toEqual(["Move or resize…"]);
  });

  test("no menu without a popout handler", () => {
    render(frame(false, { label: "Important Emails" }));
    expect(screen.queryByLabelText(/widget menu/)).toBeNull();
  });
});

describe("GridCellFrame — bare when viewing, a card when editing (DASH-290)", () => {
  test("viewing adds no card, padding or title", () => {
    const { container } = render(frame(false, { label: "A" }));
    const cls = container.firstChild.className;
    expect(cls).not.toMatch(/dr-card|border|rounded|p-\d|px-/);
    expect(screen.queryByText("A")).toBeNull();
  });

  test("editing is one card with 12px corners", () => {
    const { container } = render(frame(true, { label: "A" }));
    expect(container.firstChild.className).toMatch(/rounded-xl/);
    // The EditMode board's card (DASH-319): solid, a dashed accent edge.
    // Not dr-card, whose !important solid hairline would hide the dash.
    expect(container.firstChild.className).not.toMatch(/dr-card/);
    expect(container.firstChild.style.borderStyle).toBe("dashed");
    expect(container.firstChild.style.background).toBe("var(--solid)");
  });

  test("what's drawn in the widget's place is framed only while editing", () => {
    const { WidgetFrameContext } = require("./widgetFrameContext");
    const Probe = () => (
      <WidgetFrameContext.Consumer>
        {(framed) => <span>{framed ? "framed" : "bare"}</span>}
      </WidgetFrameContext.Consumer>
    );
    const { rerender } = render(
      <GridCellFrame editing={false}>
        <Probe />
      </GridCellFrame>,
    );
    expect(screen.getByText("bare")).toBeInTheDocument();
    rerender(
      <GridCellFrame editing>
        <Probe />
      </GridCellFrame>,
    );
    expect(screen.getByText("framed")).toBeInTheDocument();
  });
});

describe("GridCellFrame — select to edit (phase 1c)", () => {
  test("clicking the frame while editing selects the widget", () => {
    const onSelect = jest.fn();
    render(frame(true, { onSelect, label: "Important Emails" }));
    fireEvent.click(screen.getByText("widget body"));
    expect(onSelect).toHaveBeenCalled();
  });

  test("keyboard: Enter on the focused frame selects it", () => {
    const onSelect = jest.fn();
    render(frame(true, { onSelect, label: "Important Emails" }));
    const cell = screen.getByRole("group", { name: "Important Emails" });
    fireEvent.keyDown(cell, { key: "Enter" });
    expect(onSelect).toHaveBeenCalled();
  });

  test("view mode never selects", () => {
    const onSelect = jest.fn();
    render(frame(false, { onSelect }));
    fireEvent.click(screen.getByText("widget body"));
    expect(onSelect).not.toHaveBeenCalled();
  });

  test("marks selected, related and dimmed states", () => {
    const { rerender, container } = render(frame(true, { selected: true }));
    expect(container.firstChild).toHaveAttribute("data-state", "selected");
    rerender(frame(true, { related: true }));
    expect(container.firstChild).toHaveAttribute("data-state", "related");
    rerender(frame(true, { dimmed: true }));
    expect(container.firstChild).toHaveAttribute("data-state", "dimmed");
    rerender(frame(false, { selected: true }));
    expect(container.firstChild).not.toHaveAttribute("data-state");
  });
});

describe("GridCellFrame — one themed card while editing (design audit)", () => {
  const { ThemeContext } = require("@trops/dash-react");
  const theme = {
    "border-neutral-dark": "border-neutral-700",
    "border-primary-medium": "border-primary-500",
  };
  const themed = (editing, extra) => (
    <ThemeContext.Provider value={{ currentTheme: theme }}>
      {frame(editing, extra)}
    </ThemeContext.Provider>
  );

  test("the edit frame is a rounded hairline card in the theme's neutral border", () => {
    const { container } = render(themed(true));
    const cls = container.firstChild.className;
    expect(cls).toMatch(/rounded-xl/);
    expect(cls).toMatch(/border-neutral-700/);
    expect(cls).not.toMatch(/border-dashed|border-gray-|border-blue-/);
    expect(screen.queryByTestId("widget-frame-edge")).toBeNull();
  });

  test("selected draws the theme's primary edge over the card", () => {
    render(themed(true, { selected: true }));
    expect(screen.getByTestId("widget-frame-edge").className).toMatch(
      /border-2 border-primary-500/,
    );
  });

  test("view mode never shows the selection edge", () => {
    render(themed(false, { selected: true }));
    expect(screen.queryByTestId("widget-frame-edge")).toBeNull();
  });
});

describe("GridCellFrame — a copy with open issues (issues PRD)", () => {
  const issue = {
    id: "i1",
    status: "open",
    severity: "problem",
    title: "Shopping List: Notes MCP › search_notes failed",
    message: "connect ECONNREFUSED",
    count: 1,
    lastAt: new Date().toISOString(),
    asset: {
      kind: "widget",
      component: "acme.notes.ShoppingList",
      itemId: "uuid-3",
      workspaceId: "7",
    },
  };
  const target = {
    component: "acme.notes.ShoppingList",
    itemId: "uuid-3",
    workspaceId: 7,
  };
  afterEach(() => {
    __resetIssuesStore();
    delete window.mainApi;
  });

  test("view mode: the chip sits in the top-right corner (with the ⋯), and the cell gets the problem edge", async () => {
    mockIssuesApi([issue]);
    render(
      frame(false, {
        issueTarget: target,
        onPopout: () => {},
        label: "Shopping List",
      }),
    );
    const chip = await screen.findByTestId("widget-issue-chip");
    const corner = screen.getByTestId("widget-frame-corner");
    expect(corner).toContainElement(chip);
    expect(corner.className).toMatch(/absolute top-1 right-1/);
    expect(
      within(corner).getByLabelText("Shopping List widget menu"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("widget-frame-edge").className).toMatch(
      /border-2 border-red-500/,
    );
  });

  test("edit mode: no chip in the frame (the header has it), but a problem edge", async () => {
    mockIssuesApi([issue]);
    render(frame(true, { issueTarget: target }));
    await act(async () => {});
    expect(screen.queryByTestId("widget-issue-chip")).toBeNull();
    expect(screen.getByTestId("widget-frame-edge").className).toMatch(
      /border-2 border-red-500/,
    );
  });

  test("no open issues: no chip, no problem edge", async () => {
    mockIssuesApi([]);
    render(frame(false, { issueTarget: target }));
    await act(async () => {});
    expect(screen.queryByTestId("widget-issue-chip")).toBeNull();
    expect(screen.queryByTestId("widget-frame-edge")).toBeNull();
  });

  test("Retry remounts only the matching copy", async () => {
    mockIssuesApi([]);
    render(
      <>
        {frame(false, { issueTarget: target })}
        {frame(false, { issueTarget: { ...target, itemId: "uuid-9" } })}
      </>,
    );
    expect(mounts).toBe(2);
    let res;
    act(() => {
      res = retryWidget(issue);
    });
    expect(res.state).toBe("retrying");
    expect(res.message).toBe("Retrying…");
    expect(mounts).toBe(3);
  });

  test("Retry with no matching copy on screen opens its dashboard", () => {
    const opened = jest.fn();
    window.addEventListener("dash:open-built-dashboard", opened);
    const res = retryWidget(issue);
    window.removeEventListener("dash:open-built-dashboard", opened);
    expect(res.state).toBe("opening");
    expect(opened.mock.calls[0][0].detail).toEqual({ id: "7" });
  });
});
