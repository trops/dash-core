import { renderHook, act, waitFor } from "@testing-library/react";
import {
  useIssues,
  useIssueCounts,
  useWidgetIssues,
  isIssueOfWidget,
  WIDGET_PROBLEM_WAIT_MS,
  __resetIssuesStore,
} from "./useIssues";

const widgetIssue = {
  id: "i1",
  status: "open",
  severity: "problem",
  title: "Shopping List: Notes MCP › search_notes failed",
  asset: {
    kind: "widget",
    name: "Shopping List",
    component: "acme.notes.ShoppingList",
    itemId: "7-a-3",
    workspaceId: "7",
  },
  count: 2,
  lastAt: "2026-11-11T08:02:00.000Z",
};
const botIssue = {
  id: "i2",
  status: "open",
  severity: "warning",
  title: "Morning Summary: Gmail wasn't connected",
  asset: { kind: "bot", name: "Morning Summary", botId: "b1" },
  count: 1,
  lastAt: "2026-11-11T07:36:00.000Z",
};
const resolvedIssue = {
  id: "i3",
  status: "resolved",
  severity: "problem",
  title: "Notes MCP couldn't start",
  asset: { kind: "provider", provider: "Notes MCP" },
  count: 1,
  lastAt: "2026-11-10T07:00:00.000Z",
};

function setup(initial = [widgetIssue, botIssue, resolvedIssue]) {
  let all = initial;
  const listeners = new Map();
  let n = 0;
  const api = {
    list: jest.fn(async (f = {}) =>
      all.filter(
        (i) =>
          (f.status === "all" || i.status === (f.status || "open")) &&
          (!f.kind || i.asset.kind === f.kind) &&
          (f.workspaceId == null ||
            String(i.asset.workspaceId) === String(f.workspaceId)),
      ),
    ),
    counts: jest.fn(),
  };
  window.mainApi = {
    issues: api,
    on: jest.fn((channel, fn) => {
      const id = `l${++n}`;
      listeners.set(id, { channel, fn });
      return id;
    }),
    removeListener: jest.fn((channel, id) => listeners.delete(id)),
  };
  return {
    api,
    listeners,
    set: (next) => {
      all = next;
    },
    emit: async () => {
      for (const { channel, fn } of [...listeners.values()]) {
        if (channel === "issues:changed") fn({}, { counts: {} });
      }
    },
  };
}

afterEach(() => {
  __resetIssuesStore();
  delete window.mainApi;
});

describe("useIssues (issues PRD)", () => {
  it("lists issues by filter and re-reads on issues:changed", async () => {
    const t = setup();
    const { result } = renderHook(() => useIssues({ status: "open" }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.issues.map((i) => i.id)).toEqual(["i1", "i2"]);

    t.set([widgetIssue]);
    await act(async () => t.emit());
    await waitFor(() =>
      expect(result.current.issues.map((i) => i.id)).toEqual(["i1"]),
    );
  });

  it("passes kind and dashboard to the main process", async () => {
    const t = setup();
    const { result } = renderHook(() =>
      useIssues({ status: "open", kind: "widget", workspaceId: "7" }),
    );
    await waitFor(() => expect(result.current.issues).toHaveLength(1));
    expect(t.api.list).toHaveBeenCalledWith({
      status: "open",
      kind: "widget",
      workspaceId: "7",
    });
  });

  it("stops listening when unmounted", async () => {
    const t = setup();
    const { unmount } = renderHook(() => useIssues({}));
    await waitFor(() => expect(t.listeners.size).toBeGreaterThan(0));
    unmount();
    expect(t.listeners.size).toBe(0);
  });

  it("works without the Issues api (nothing to show)", async () => {
    window.mainApi = {};
    const { result } = renderHook(() => useIssues({}));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.issues).toEqual([]);
  });
});

describe("useIssueCounts", () => {
  it("counts open issues per kind and follows changes", async () => {
    const t = setup();
    const { result } = renderHook(() => useIssueCounts());
    await waitFor(() => expect(result.current.total).toBe(2));
    expect(result.current).toEqual({
      total: 2,
      widget: 1,
      bot: 1,
      provider: 0,
    });
    t.set([]);
    await act(async () => t.emit());
    await waitFor(() => expect(result.current.total).toBe(0));
  });

  it("shares one subscription between many readers", async () => {
    const t = setup();
    renderHook(() => {
      useIssueCounts();
      useWidgetIssues("acme.notes.ShoppingList", "7-a-3", "7");
      useWidgetIssues("acme.notes.Other", "1", "7");
    });
    await waitFor(() => expect(t.api.list).toHaveBeenCalled());
    expect(t.listeners.size).toBe(1);
  });
});

describe("useWidgetIssues", () => {
  it("returns the open issues of one widget copy", async () => {
    setup();
    const { result } = renderHook(() =>
      useWidgetIssues("acme.notes.ShoppingList", "7-a-3", 7),
    );
    await waitFor(() => expect(result.current).toHaveLength(1));
    expect(result.current[0].id).toBe("i1");
  });

  it("another copy of the same widget has none", async () => {
    const t = setup();
    const { result } = renderHook(() =>
      useWidgetIssues("acme.notes.ShoppingList", "7-a-9", "7"),
    );
    await waitFor(() => expect(t.api.list).toHaveBeenCalled());
    expect(result.current).toEqual([]);
  });

  it("isIssueOfWidget matches component, copy and dashboard", () => {
    expect(
      isIssueOfWidget(widgetIssue, "acme.notes.ShoppingList", "7-a-3", "7"),
    ).toBe(true);
    expect(
      isIssueOfWidget(widgetIssue, "acme.notes.ShoppingList", null, null),
    ).toBe(true);
    expect(
      isIssueOfWidget(widgetIssue, "acme.notes.ShoppingList", "7-a-3", "8"),
    ).toBe(false);
    expect(isIssueOfWidget(botIssue, "acme.notes.ShoppingList")).toBe(false);
  });
});

describe("a widget's problem waits 2 seconds (John, 2027-01-01)", () => {
  const justNow = () => ({
    ...widgetIssue,
    firstAt: new Date().toISOString(),
    lastAt: new Date().toISOString(),
  });
  const read = () =>
    renderHook(() => ({
      mine: useWidgetIssues("acme.notes.ShoppingList", "7-a-3", "7"),
      counts: useIssueCounts(),
    }));

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("shows, and counts, once it has been open for 2 seconds", async () => {
    setup([justNow(), botIssue]);
    const { result } = read();
    await act(async () => {});
    expect(result.current.mine).toEqual([]);
    // A bot's problem doesn't wait.
    expect(result.current.counts).toMatchObject({ total: 1, widget: 0 });
    act(() => jest.advanceTimersByTime(WIDGET_PROBLEM_WAIT_MS - 100));
    expect(result.current.mine).toEqual([]);
    act(() => jest.advanceTimersByTime(100));
    expect(result.current.mine).toHaveLength(1);
    expect(result.current.counts).toMatchObject({ total: 2, widget: 1 });
  });

  it("one that clears by itself before that never shows", async () => {
    const t = setup([justNow()]);
    const seen = [];
    renderHook(() => {
      const l = useWidgetIssues("acme.notes.ShoppingList", "7-a-3", "7");
      seen.push(l.length);
    });
    await act(async () => {});
    act(() => jest.advanceTimersByTime(600));
    t.set([]);
    await act(async () => t.emit());
    act(() => jest.advanceTimersByTime(5000));
    expect(Math.max(...seen)).toBe(0);
  });

  it("failing again doesn't start the wait over", async () => {
    const first = justNow();
    const t = setup([first]);
    const { result } = read();
    await act(async () => {});
    act(() => jest.advanceTimersByTime(1500));
    t.set([{ ...first, count: 9, lastAt: new Date().toISOString() }]);
    await act(async () => t.emit());
    expect(result.current.mine).toEqual([]);
    act(() => jest.advanceTimersByTime(500));
    expect(result.current.mine).toHaveLength(1);
  });

  it("the Issues page lists it right away", async () => {
    setup([justNow()]);
    const { result } = renderHook(() => useIssues({ status: "open" }));
    await act(async () => {});
    expect(result.current.issues).toHaveLength(1);
  });
});
