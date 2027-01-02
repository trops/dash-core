import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { WidgetIssueChip } from "./WidgetIssueChip";
import { WidgetProblems } from "./IssueParts";
import { __resetIssuesStore } from "../../hooks/useIssues";
import { mockIssuesApi } from "../../__mocks__/mockIssuesApi";

const at = (h, m) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const issue = {
  id: "i1",
  status: "open",
  severity: "problem",
  title: "Shopping List: Notes MCP › search_notes failed",
  message: "connect ECONNREFUSED 127.0.0.1:3845",
  hint: "Notes MCP's server isn't answering — it may not be running.",
  call: {
    provider: "Notes MCP",
    tool: "search_notes",
    args: '{"query":"shopping list"}',
    error: "connect ECONNREFUSED 127.0.0.1:3845",
  },
  firstAt: at(0, 30),
  lastAt: at(0, 45),
  count: 12,
  recent: [
    { at: at(0, 45), message: "connect ECONNREFUSED 127.0.0.1:3845" },
    { at: at(0, 31), message: "Worked — 14 notes" },
  ],
  asset: {
    kind: "widget",
    name: "Shopping List",
    component: "acme.notes.ShoppingList",
    itemId: "7-a-3",
    workspaceId: "7",
  },
};

// The issue is from 00:45 today: at 1:00 or later it's past, whenever this
// runs. Just after midnight it was still to come, and the chip stayed hidden.
beforeEach(() => {
  const now = Math.max(Date.now(), Date.parse(at(1, 0)));
  jest.spyOn(Date, "now").mockReturnValue(now);
});

afterEach(() => {
  jest.restoreAllMocks();
  __resetIssuesStore();
  delete window.mainApi;
});

describe("WidgetIssueChip (issues PRD)", () => {
  it("shows nothing when the copy has no open issues", async () => {
    const t = mockIssuesApi([issue]);
    render(
      <WidgetIssueChip
        component="acme.notes.ShoppingList"
        itemId="7-a-9"
        workspaceId="7"
      />,
    );
    await waitFor(() => expect(t.api.list).toHaveBeenCalled());
    expect(screen.queryByTestId("widget-issue-chip")).toBeNull();
  });

  it("a red chip with the count; hover shows the newest issue", async () => {
    mockIssuesApi([issue]);
    render(
      <WidgetIssueChip
        component="acme.notes.ShoppingList"
        itemId="7-a-3"
        workspaceId={7}
      />,
    );
    const chip = await screen.findByTestId("widget-issue-chip");
    expect(chip).toHaveTextContent("1 problem");
    fireEvent.mouseEnter(chip.parentElement);
    const card = screen.getByTestId("widget-issue-card");
    expect(
      within(card).getByText("Shopping List: Notes MCP › search_notes failed"),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(
        /connect ECONNREFUSED 127\.0\.0\.1:3845\. 12 times since/,
      ),
    ).toBeInTheDocument();
    // Hover, then click: the card stays open (pinned); leaving keeps it.
    fireEvent.click(chip);
    fireEvent.mouseLeave(chip.parentElement);
    expect(screen.getByTestId("widget-issue-card")).toBeInTheDocument();
    fireEvent.click(chip);
    expect(screen.queryByTestId("widget-issue-card")).toBeNull();
  });

  it("opens on the page, not in the cell, so nothing cuts it off", async () => {
    mockIssuesApi([issue]);
    const { container } = render(
      <WidgetIssueChip
        component="acme.notes.ShoppingList"
        itemId="7-a-3"
        workspaceId="7"
        align="right"
      />,
    );
    const chip = await screen.findByTestId("widget-issue-chip");
    fireEvent.mouseEnter(chip.parentElement);
    const card = screen.getByTestId("widget-issue-card");
    expect(container).not.toContainElement(card);
    expect(parseInt(card.parentElement.style.left, 10)).toBeGreaterThanOrEqual(
      0,
    );
    // Moving onto the card keeps it open; leaving it closes it.
    fireEvent.mouseOut(chip, { relatedTarget: card });
    expect(screen.getByTestId("widget-issue-card")).toBeInTheDocument();
    fireEvent.mouseOut(card, { relatedTarget: document.body });
    expect(screen.queryByTestId("widget-issue-card")).toBeNull();
  });

  it("in the first column, moves right to stay clear of the sidebar", async () => {
    mockIssuesApi([issue]);
    const rects = {
      grid: { left: 356, right: 1200, top: 88, bottom: 760 },
      cell: { left: 356, right: 633, top: 88, bottom: 760 },
      chip: { left: 501, right: 593, top: 97, bottom: 121 },
    };
    const at = jest
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function rect() {
        const r = this.matches("[data-cell]")
          ? rects.cell
          : this.matches("[data-grid]")
            ? rects.grid
            : rects.chip;
        return { ...r, width: r.right - r.left, height: r.bottom - r.top };
      });
    window.innerWidth = 1200;
    window.innerHeight = 800;
    render(
      <div data-grid style={{ overflow: "hidden" }}>
        <div data-cell="1.1" style={{ overflow: "hidden" }}>
          <WidgetIssueChip
            component="acme.notes.ShoppingList"
            itemId="7-a-3"
            workspaceId="7"
            align="right"
          />
        </div>
      </div>,
    );
    fireEvent.click(await screen.findByTestId("widget-issue-chip"));
    const card = screen.getByTestId("widget-issue-card");
    expect(card.parentElement.style.left).toBe("364px");
    at.mockRestore();
  });

  it("See what went wrong opens the panel at Problems; Retry runs this copy again", async () => {
    mockIssuesApi([issue]);
    const onSee = jest.fn();
    // This copy's cell (GridCellFrame) takes the retry.
    const retried = jest.fn((e) => {
      e.detail.handled = true;
    });
    window.addEventListener("dash:retry-widget", retried);
    render(
      <WidgetIssueChip
        component="acme.notes.ShoppingList"
        itemId="7-a-3"
        workspaceId="7"
        onSee={onSee}
      />,
    );
    fireEvent.click(await screen.findByTestId("widget-issue-chip"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retried).toHaveBeenCalled();
    expect(retried.mock.calls[0][0].detail).toMatchObject({
      component: "acme.notes.ShoppingList",
      itemId: "7-a-3",
      workspaceId: "7",
    });
    expect(screen.getByRole("status")).toHaveTextContent("Retrying…");
    fireEvent.click(
      screen.getByRole("button", { name: "See what went wrong" }),
    );
    expect(onSee).toHaveBeenCalledWith(expect.objectContaining({ id: "i1" }));
    window.removeEventListener("dash:retry-widget", retried);
  });

  it("without a panel, See what went wrong opens the Issues page on it", async () => {
    mockIssuesApi([issue]);
    const opened = jest.fn();
    window.addEventListener("dash:open-page", opened);
    render(
      <WidgetIssueChip
        component="acme.notes.ShoppingList"
        itemId="7-a-3"
        workspaceId="7"
      />,
    );
    fireEvent.click(await screen.findByTestId("widget-issue-chip"));
    fireEvent.click(
      screen.getByRole("button", { name: "See what went wrong" }),
    );
    expect(opened.mock.calls[0][0].detail).toEqual({
      page: "issues",
      issueId: "i1",
    });
    window.removeEventListener("dash:open-page", opened);
  });
});

describe("WidgetProblems — the panel's Problems section", () => {
  it("says what went wrong: call, asked with, error, last, likely cause, earlier", () => {
    render(<WidgetProblems issues={[issue]} />);
    const box = screen.getByTestId("widget-problems");
    expect(within(box).getByText("What went wrong")).toBeInTheDocument();
    expect(within(box).getByText(/^12 times since/)).toBeInTheDocument();
    expect(
      within(box).getByText("Notes MCP › search_notes"),
    ).toBeInTheDocument();
    expect(
      within(box).getByText('{ "query": "shopping list" }'),
    ).toBeInTheDocument();
    expect(
      within(box).getByText("connect ECONNREFUSED 127.0.0.1:3845"),
    ).toBeInTheDocument();
    expect(within(box).getByText(/^Today /)).toBeInTheDocument();
    expect(
      within(box).getByText(/^Likely cause: Notes MCP's server/),
    ).toBeInTheDocument();
    expect(within(box).getByText("Earlier")).toBeInTheDocument();
    expect(within(box).getByText("Worked — 14 notes")).toBeInTheDocument();
  });

  it("Open provider, Fix with AI and Show in Debug Console", () => {
    const open = jest.fn();
    window.mainApi = { debug: { open } };
    const events = [];
    const keep = (e) => events.push(e);
    window.addEventListener("dash:open-page", keep);
    window.addEventListener("dash:edit-widget-with-ai", keep);
    render(<WidgetProblems issues={[issue]} />);
    fireEvent.click(screen.getByRole("button", { name: "Open Notes MCP" }));
    fireEvent.click(screen.getByRole("button", { name: "Fix with AI" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Show in Debug Console" }),
    );
    window.removeEventListener("dash:open-page", keep);
    window.removeEventListener("dash:edit-widget-with-ai", keep);
    expect(events[0].detail).toEqual({
      page: "providers",
      providerName: "Notes MCP",
    });
    expect(events[1].detail.error).toMatch(/\(12 times\)/);
    expect(open).toHaveBeenCalled();
  });

  it("no Debug Console in this app: no button for it", () => {
    window.mainApi = {};
    render(<WidgetProblems issues={[issue]} />);
    expect(
      screen.queryByRole("button", { name: "Show in Debug Console" }),
    ).toBeNull();
  });
});
