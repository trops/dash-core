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
import { IssuesPage } from "./IssuesPage";
import { __resetIssuesStore } from "../../hooks/useIssues";
import { mockIssuesApi } from "../../__mocks__/mockIssuesApi";
import { AppContext } from "../../Context/App/AppContext";

const today = (h, m) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const widgetIssue = {
  id: "i1",
  status: "open",
  severity: "problem",
  // Its provider is down (said by the main process), so Reconnect may fix it.
  cause: "provider",
  title: "Shopping List: Notes MCP › search_notes failed",
  message: "connect ECONNREFUSED 127.0.0.1:3845",
  hint: "Notes MCP's server isn't answering — it may not be running. Reconnect starts it again.",
  shown: "Notes aren't available right now.",
  call: {
    provider: "Notes MCP",
    tool: "search_notes",
    args: '{"query":"shopping list","limit":20}',
    error: "connect ECONNREFUSED 127.0.0.1:3845",
  },
  firstAt: today(0, 30),
  lastAt: today(0, 45),
  count: 12,
  recent: [
    { at: today(0, 45), message: "connect ECONNREFUSED 127.0.0.1:3845" },
    { at: today(0, 40), message: "connect ECONNREFUSED 127.0.0.1:3845" },
  ],
  asset: {
    kind: "widget",
    name: "Shopping List",
    component: "acme.notes.ShoppingList",
    itemId: "7-a-3",
    workspaceId: "7",
    dashboardName: "Life HQ",
    // Its place (issues PRD): Fix with AI reaches this very copy.
    id: "a-3",
    gridItemId: "g-1",
    scope: "main",
    packageId: "@acme/notes",
  },
};
const botIssue = {
  id: "i2",
  status: "open",
  severity: "warning",
  cause: "warning",
  title: "Morning Summary: Gmail wasn't connected when the run started",
  message:
    "Gmail wasn't connected when the run started, so it answered without it.",
  call: null,
  firstAt: today(0, 20),
  lastAt: today(0, 20),
  count: 1,
  recent: [{ at: today(0, 20), message: "Gmail wasn't connected" }],
  asset: {
    kind: "bot",
    name: "Morning Summary",
    botId: "b1",
    workspaceId: "7",
  },
};
const providerIssue = {
  id: "i3",
  status: "open",
  severity: "problem",
  cause: "sign-in",
  title: "Home Assistant MCP: sign-in expired",
  message: "401 Unauthorized",
  hint: "Sign in to Home Assistant MCP again.",
  call: null,
  firstAt: today(0, 10),
  lastAt: today(0, 10),
  count: 1,
  recent: [],
  asset: {
    kind: "provider",
    name: "Home Assistant MCP",
    provider: "Home Assistant MCP",
  },
};
const oldIssue = {
  ...widgetIssue,
  id: "i4",
  status: "resolved",
  resolvedAt: today(0, 5),
  title: "Weather couldn't show",
  asset: {
    ...widgetIssue.asset,
    name: "Weather",
    itemId: "8-b-1",
    workspaceId: "8",
  },
};

const workspaces = [
  { id: 7, name: "Life HQ" },
  { id: 8, name: "Smart Home" },
];

function renderPage(props = {}, providers = {}) {
  return render(
    <AppContext.Provider value={{ providers }}>
      <IssuesPage workspaces={workspaces} {...props} />
    </AppContext.Provider>,
  );
}

let t;
beforeEach(() => {
  t = mockIssuesApi([widgetIssue, botIssue, providerIssue, oldIssue]);
});
afterEach(() => {
  __resetIssuesStore();
  delete window.mainApi;
});

const rows = () => screen.getAllByTestId("issue-row");
// A row's button (its ×N sits beside it, outside the button).
const pick = (n) =>
  fireEvent.click(within(rows()[n]).getAllByRole("button")[0]);
const detail = () => screen.getByTestId("issue-detail");
// The fixes shown as buttons (not the ··· for the rest).
const fixButtons = (fix) =>
  within(fix)
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-label") !== "More fixes")
    .map((b) => b.textContent);
// A fix: its button, or its item behind ···.
const clickFix = (name) => {
  const b = screen.queryByRole("button", { name });
  if (b) return fireEvent.click(b);
  fireEvent.click(screen.getByRole("button", { name: "More fixes" }));
  return fireEvent.click(screen.getByText(name));
};

test("the list: Issues, search, Open / Muted / Resolved, grouped by kind", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(screen.getByRole("heading", { name: "Issues" })).toBeInTheDocument();
  expect(screen.getByPlaceholderText("Search issues")).toBeInTheDocument();
  expect(
    within(screen.getByRole("radiogroup", { name: "Status" }))
      .getAllByRole("radio")
      .map((r) => r.textContent),
  ).toEqual(["Open", "Muted", "Resolved"]);
  expect(
    screen.getAllByTestId("issue-group").map((g) => g.textContent),
  ).toEqual(["Widgets", "Bots", "Connections"]);
  // No add button.
  expect(screen.queryByRole("button", { name: /^\+/ })).toBeNull();
});

test("a row: its dot, title, where, and ×N when it happened more than once", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  const first = rows()[0];
  expect(
    within(first).getByText("Shopping List: Notes MCP › search_notes failed"),
  ).toBeInTheDocument();
  expect(within(first).getByText("widget on Life HQ")).toBeInTheDocument();
  expect(within(first).getByTestId("issue-row-count")).toHaveTextContent("×12");
  // Once: no count.
  expect(within(rows()[1]).queryByTestId("issue-row-count")).toBeNull();
  expect(within(rows()[2]).getByText("connection")).toBeInTheDocument();
});

test("search finds issues by title, name and dashboard", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.change(screen.getByPlaceholderText("Search issues"), {
    target: { value: "morning" },
  });
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(screen.getAllByTestId("issue-group")[0]).toHaveTextContent("Bots");
  fireEvent.change(screen.getByPlaceholderText("Search issues"), {
    target: { value: "life hq" },
  });
  await waitFor(() => expect(rows()).toHaveLength(1));
  fireEvent.change(screen.getByPlaceholderText("Search issues"), {
    target: { value: "nothing like this" },
  });
  expect(await screen.findByText("No issues match.")).toBeInTheDocument();
});

test("Resolved shows the resolved ones", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.click(screen.getByRole("radio", { name: "Resolved" }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(
    within(rows()[0]).getByText("Weather couldn't show"),
  ).toBeInTheDocument();
  expect(detail()).toHaveTextContent(/Resolved today/);
  expect(
    within(detail()).queryByRole("button", { name: "Mark resolved" }),
  ).toBeNull();
});

test("the detail header: alert tile, Issue · where, the title, Mark resolved and Mute", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  const header = screen.getByTestId("issue-header");
  expect(header).toHaveTextContent("Issue · widget on Life HQ");
  expect(
    within(header).getByRole("heading", {
      name: "Shopping List: Notes MCP › search_notes failed",
    }),
  ).toBeInTheDocument();
  expect(
    within(header).getByRole("button", { name: "Mark resolved" }),
  ).toBeInTheDocument();
  expect(
    within(header).getByRole("button", { name: "Mute" }),
  ).toBeInTheDocument();
});

test("the detail's sections, in order: What happened, Fix it, Error", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  const d = detail();
  expect(
    within(d)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent),
  ).toEqual(["What happened", "Fix it", "Error"]);
  const what = screen.getByTestId("issue-what");
  expect(what).toHaveTextContent(/Notes MCP's server isn't answering/);
  expect(what).toHaveTextContent(
    `The widget showed "Notes aren't available right now."`,
  );
  expect(what).toHaveTextContent(/Happened 12 times since .*, last today/);
  const error = screen.getByTestId("issue-error");
  expect(error).toHaveTextContent(
    "Notes MCP › search_notes: connect ECONNREFUSED 127.0.0.1:3845",
  );
  expect(error).toHaveTextContent(
    'Asked with { "query": "shopping list", "limit": 20 }',
  );
});

test("a row opens its detail", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  pick(2);
  expect(
    within(detail()).getByText("Home Assistant MCP: sign-in expired"),
  ).toBeInTheDocument();
  expect(within(rows()[2]).getAllByRole("button")[0]).toHaveAttribute(
    "aria-current",
    "true",
  );
  expect(screen.getByTestId("issue-header")).toHaveTextContent(
    "Issue · connection",
  );
});

test("Mark resolved resolves it and it leaves the open list", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Mark resolved" }));
  });
  expect(t.api.resolve).toHaveBeenCalledWith("i1");
  await waitFor(() => expect(rows()).toHaveLength(2));
});

test("Clear resolved: only on Resolved with issues, and it asks first", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(screen.queryByRole("button", { name: "Clear resolved" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Resolved" }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Clear resolved" }));
  expect(t.api.clearResolved).not.toHaveBeenCalled();
  expect(screen.getByText("Clear resolved issues?")).toBeInTheDocument();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  });
  expect(t.api.clearResolved).toHaveBeenCalled();
  await waitFor(() =>
    expect(screen.getByText("No resolved issues.")).toBeInTheDocument(),
  );
  expect(screen.queryByRole("button", { name: "Clear resolved" })).toBeNull();
});

test("Fix it: the quickest fix is the primary button", async () => {
  renderPage(
    {},
    {
      "Notes MCP": {
        providerClass: "mcp",
        mcpConfig: { command: "notes" },
        credentials: {},
      },
    },
  );
  await waitFor(() => expect(rows()).toHaveLength(3));
  const fix = screen.getByTestId("issue-fix");
  expect(fixButtons(fix)).toEqual([
    "Reconnect Notes MCP",
    "Retry the call",
    "Open the widget",
  ]);
  fireEvent.click(within(fix).getByRole("button", { name: "More fixes" }));
  expect(within(fix).getByText("Fix with AI")).toBeInTheDocument();
});

test("every fix stays reachable: widget, bot and provider", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  let fix = screen.getByTestId("issue-fix");
  // Notes MCP isn't an MCP provider here: Open it.
  expect(fixButtons(fix)).toEqual([
    "Open Notes MCP",
    "Retry the call",
    "Open the widget",
  ]);
  fireEvent.click(within(fix).getByRole("button", { name: "More fixes" }));
  expect(within(fix).getByText("Fix with AI")).toBeInTheDocument();
  pick(1);
  fix = screen.getByTestId("issue-fix");
  expect(
    within(fix)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["Open the bot", "Fix with AI"]);
  const events = [];
  const keep = (e) => events.push(e);
  window.addEventListener("dash:open-bot", keep);
  fireEvent.click(within(fix).getByRole("button", { name: "Open the bot" }));
  window.removeEventListener("dash:open-bot", keep);
  expect(events[0].detail).toMatchObject({ botId: "b1" });
  pick(2);
  fix = screen.getByTestId("issue-fix");
  expect(
    within(fix)
      .getAllByRole("button")
      .map((b) => b.textContent),
  ).toEqual(["Open Home Assistant MCP", "Fix with AI"]);
});

test("Fix it: three buttons at most; the rest behind ···", async () => {
  t.set([{ ...widgetIssue }]);
  renderPage(
    {},
    {
      "Notes MCP": {
        providerClass: "mcp",
        mcpConfig: { command: "notes" },
        credentials: {},
      },
    },
  );
  await waitFor(() => expect(rows()).toHaveLength(1));
  const fix = screen.getByTestId("issue-fix");
  // Reconnect, Retry, Open the widget, Fix with AI: four fixes.
  expect(
    within(fix)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-label") !== "More fixes")
      .map((b) => b.textContent),
  ).toEqual(["Reconnect Notes MCP", "Retry the call", "Open the widget"]);
  expect(within(fix).getByTestId("overflow-menu")).toBeInTheDocument();
  fireEvent.click(within(fix).getByRole("button", { name: "More fixes" }));
  const events = [];
  const keep = (e) => events.push(e);
  window.addEventListener("dash:edit-widget-with-ai", keep);
  fireEvent.click(await within(fix).findByText("Fix with AI"));
  window.removeEventListener("dash:edit-widget-with-ai", keep);
  expect(events).toHaveLength(1);
});

test("an MCP provider with its own sign-in command offers Sign in", async () => {
  renderPage(
    {},
    {
      "Home Assistant MCP": {
        providerClass: "mcp",
        mcpConfig: { command: "ha", authCommand: "ha login" },
        credentials: {},
      },
    },
  );
  await waitFor(() => expect(rows()).toHaveLength(3));
  pick(2);
  expect(
    screen.getByRole("button", { name: "Sign in to Home Assistant MCP" }),
  ).toBeInTheDocument();
});

test("widget actions: Retry runs this copy, Fix with AI sends its place and the error, Open the widget opens its dashboard", async () => {
  const onOpenWorkspace = jest.fn();
  const events = [];
  const keep = (e) => events.push(e);
  // Its cell on the open dashboard takes the retry.
  const cell = (e) => {
    e.detail.handled = true;
  };
  window.addEventListener("dash:retry-widget", cell);
  window.addEventListener("dash:retry-widget", keep);
  window.addEventListener("dash:widget-installed", keep);
  window.addEventListener("dash:edit-widget-with-ai", keep);
  renderPage({ onOpenWorkspace });
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.click(screen.getByRole("button", { name: "Retry the call" }));
  expect(screen.getByRole("status")).toHaveTextContent("Retrying…");
  clickFix("Fix with AI");
  fireEvent.click(screen.getByRole("button", { name: "Open the widget" }));
  window.removeEventListener("dash:retry-widget", cell);
  window.removeEventListener("dash:retry-widget", keep);
  window.removeEventListener("dash:widget-installed", keep);
  window.removeEventListener("dash:edit-widget-with-ai", keep);

  // Only this copy — never every copy of the widget everywhere.
  expect(events.map((e) => e.type)).not.toContain("dash:widget-installed");
  expect(events[0].type).toBe("dash:retry-widget");
  expect(events[0].detail).toMatchObject({
    component: "acme.notes.ShoppingList",
    itemId: "7-a-3",
    workspaceId: "7",
  });
  expect(events[1].type).toBe("dash:edit-widget-with-ai");
  expect(events[1].detail).toMatchObject({
    widgetComponentName: "acme.notes.ShoppingList",
    widgetId: "a-3",
    gridItemId: "g-1",
    workspaceId: "7",
    scope: "main",
    sourcePackage: "@acme/notes",
  });
  expect(events[1].detail.error).toMatch(
    /^Notes MCP › search_notes failed: connect ECONNREFUSED 127\.0\.0\.1:3845 \(12 times\)/,
  );
  expect(onOpenWorkspace).toHaveBeenCalledWith(workspaces[0]);
});

test("Retry when its dashboard isn't open: opens it, and says so", async () => {
  const onOpenWorkspace = jest.fn();
  renderPage({ onOpenWorkspace });
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.click(screen.getByRole("button", { name: "Retry the call" }));
  expect(onOpenWorkspace).toHaveBeenCalledWith(workspaces[0]);
  expect(screen.getByRole("status")).toHaveTextContent("Opening its dashboard");
});

test("Fix with AI on an older issue without its place sends the widget and error only", async () => {
  t.set([
    {
      ...widgetIssue,
      asset: {
        kind: "widget",
        name: "Shopping List",
        component: "acme.notes.ShoppingList",
        itemId: "7-a-3",
        workspaceId: "7",
      },
    },
  ]);
  const events = [];
  const keep = (e) => events.push(e);
  window.addEventListener("dash:edit-widget-with-ai", keep);
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(1));
  clickFix("Fix with AI");
  window.removeEventListener("dash:edit-widget-with-ai", keep);
  expect(events[0].detail.widgetComponentName).toBe("acme.notes.ShoppingList");
  expect(events[0].detail.workspaceId).toBe("7");
  expect(events[0].detail).not.toHaveProperty("widgetId");
  expect(events[0].detail).not.toHaveProperty("gridItemId");
});

test("Reconnect stops and starts an MCP provider's server", async () => {
  const dashApi = {
    mcpStopServer: jest.fn((name, ok) => ok()),
    mcpStartServer: jest.fn((name, cfg, creds, ok) => ok({}, { tools: [] })),
  };
  renderPage(
    { dashApi },
    {
      "Notes MCP": {
        providerClass: "mcp",
        mcpConfig: { command: "notes" },
        credentials: {},
      },
    },
  );
  await waitFor(() => expect(rows()).toHaveLength(3));
  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Reconnect Notes MCP" }),
    );
  });
  expect(dashApi.mcpStopServer).toHaveBeenCalledWith(
    "Notes MCP",
    expect.any(Function),
    expect.any(Function),
  );
  expect(dashApi.mcpStartServer.mock.calls[0][0]).toBe("Notes MCP");
  expect(t.api.resolveAsset).toHaveBeenCalledWith({
    kind: "provider",
    provider: "Notes MCP",
  });
  expect(
    await screen.findByText("Notes MCP started again."),
  ).toBeInTheDocument();
});

test("a bot's Fix with AI opens Ask AI with a draft", async () => {
  const events = [];
  const keep = (e) => events.push(e);
  window.addEventListener("dash:open-workspace", keep);
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  pick(1);
  clickFix("Fix with AI");
  window.removeEventListener("dash:open-workspace", keep);
  expect(events[0].detail.key).toBe("role:dashlead");
  // The error is quoted, as data.
  expect(events[0].detail.draft).toBe(
    "Morning Summary had a problem: Gmail wasn't connected when the run started. The error said: \"Gmail wasn't connected when the run started, so it answered without it\". Help me fix it.",
  );
});

test("a bot warning with no likely cause: its first line in plain words, the message in Error", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  pick(1);
  expect(screen.getByTestId("issue-what")).toHaveTextContent(
    /so it answered without it/,
  );
  expect(screen.getByTestId("issue-error")).toHaveTextContent(
    /so it answered without it/,
  );
  expect(screen.getByTestId("issue-what")).toHaveTextContent(
    /Happened once, today/,
  );
});

test("a bot warning about a provider offers Reconnect for it", async () => {
  t.set([
    {
      ...botIssue,
      title: "Morning Summary: Notes MCP wasn't available",
      message: "Notes MCP didn't start.",
      related: { provider: "Notes MCP" },
    },
  ]);
  renderPage(
    {},
    {
      "Notes MCP": {
        providerClass: "mcp",
        mcpConfig: { command: "notes" },
        credentials: {},
      },
    },
  );
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(
    screen.getByRole("button", { name: "Reconnect Notes MCP" }),
  ).toBeInTheDocument();
});

test("an expired sign-in without its own sign-in command offers Reconnect", async () => {
  renderPage(
    {},
    {
      "Home Assistant MCP": {
        providerClass: "mcp",
        mcpConfig: { url: "https://ha.example/mcp" },
        credentials: {},
      },
    },
  );
  await waitFor(() => expect(rows()).toHaveLength(3));
  pick(2);
  expect(
    screen.getByRole("button", { name: "Reconnect Home Assistant MCP" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Sign in to Home Assistant MCP" }),
  ).toBeNull();
});

test("nothing wrong: an empty state", async () => {
  t.set([]);
  renderPage();
  expect(await screen.findByText("No problems")).toBeInTheDocument();
});

test("a link to one issue opens on it", async () => {
  renderPage({ issueLink: { issueId: "i2", nonce: 1 } });
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(
    within(detail()).getByText(
      "Morning Summary: Gmail wasn't connected when the run started",
    ),
  ).toBeInTheDocument();
});

test("a call that failed on what it was given offers no Reconnect", async () => {
  t = mockIssuesApi([
    {
      ...widgetIssue,
      cause: "call",
      message: "getaddrinfo ENOTFOUND bad.example",
      call: { ...widgetIssue.call, error: "getaddrinfo ENOTFOUND bad.example" },
    },
  ]);
  renderPage(
    {},
    { "Notes MCP": { providerClass: "mcp", mcpConfig: {}, credentials: {} } },
  );
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(screen.getByRole("button", { name: "Retry the call" })).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Reconnect Notes MCP" }),
  ).toBeNull();
});

test("a provider's JSON error reads plainly; Show raw shows all of it", async () => {
  const json = JSON.stringify({
    success: false,
    error: {
      code: "VALIDATION_FAILED",
      message: "API error: 400 - 400: Bad Request",
    },
  });
  t = mockIssuesApi([
    {
      ...widgetIssue,
      cause: "call",
      message: "API error: 400 - 400: Bad Request",
      call: { ...widgetIssue.call, error: json },
    },
  ]);
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(1));
  const detail = screen.getByTestId("issue-detail");
  expect(detail.textContent).toContain("API error: 400 - 400: Bad Request");
  expect(screen.queryByTestId("issue-raw-error")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show raw" }));
  expect(screen.getByTestId("issue-raw-error").textContent).toContain(
    '"code": "VALIDATION_FAILED"',
  );
  fireEvent.click(screen.getByRole("button", { name: "Hide raw" }));
  expect(screen.queryByTestId("issue-raw-error")).toBeNull();
});

test("Mute: an icon button that asks first, then it moves to Muted", async () => {
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.click(
    within(screen.getByTestId("issue-header")).getByRole("button", {
      name: "Mute",
    }),
  );
  const confirm = await screen.findByTestId("mute-confirm");
  expect(confirm.textContent).toContain(
    "Mutes only this widget, this call, and this error",
  );
  expect(confirm.textContent).toContain("Shopping List (Life HQ)");
  expect(confirm.textContent).toContain("Notes MCP › search_notes");
  const buttons = screen.getAllByRole("button", { name: "Mute" });
  fireEvent.click(buttons[buttons.length - 1]);
  await waitFor(() => expect(t.api.mute).toHaveBeenCalledWith("i1"));
  await waitFor(() => expect(rows()).toHaveLength(2));
});

test("Muted: since when, how often since, and Unmute", async () => {
  t = mockIssuesApi([
    {
      ...widgetIssue,
      status: "muted",
      mutedAt: today(0, 40),
      mutedCount: 214,
    },
    botIssue,
  ]);
  renderPage();
  await waitFor(() => expect(rows()).toHaveLength(1));
  fireEvent.click(screen.getByRole("radio", { name: "Muted" }));
  await waitFor(() =>
    expect(
      within(rows()[0]).getByText(
        "Shopping List: Notes MCP › search_notes failed",
      ),
    ).toBeInTheDocument(),
  );
  expect(screen.getByTestId("issue-muted").textContent).toContain(
    "214 times since you muted it",
  );
  const header = screen.getByTestId("issue-header");
  expect(
    within(header).queryByRole("button", { name: "Mark resolved" }),
  ).toBeNull();
  expect(within(header).queryByRole("button", { name: "Mute" })).toBeNull();
  fireEvent.click(within(header).getByRole("button", { name: "Unmute" }));
  await waitFor(() => expect(t.api.unmute).toHaveBeenCalledWith("i1"));
  // It happened since it was muted: shown back in Open.
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "Open" })).toHaveAttribute(
      "aria-checked",
      "true",
    ),
  );
  await waitFor(() => expect(rows()).toHaveLength(2));
});

test("a bot whose model was retired: what happened, and what to use from now on", async () => {
  __resetIssuesStore();
  const modelIssue = {
    id: "i9",
    status: "open",
    severity: "warning",
    cause: "model",
    title: "Recipe Bot's model was retired",
    message:
      "Recipe Bot was set to claude-fable-5-preview, which is no longer offered, and Dash doesn't know what replaced it. So the run wasn't wasted, it ran on your Bots default (Latest Haiku, now Haiku 5.5) and finished.",
    model: { from: "claude-fable-5-preview", to: "claude-haiku-5-5" },
    call: null,
    firstAt: today(7, 2),
    lastAt: today(7, 2),
    count: 1,
    recent: [],
    asset: { kind: "bot", name: "Recipe Bot", botId: "b9", workspaceId: "7" },
  };
  const bots = {
    getSettings: jest.fn(async () => ({
      aiResolved: { defaults: { bots: { model: "latest:haiku" } } },
    })),
    list: jest.fn(async () => [{ id: "b9", name: "Recipe Bot" }]),
    save: jest.fn(async (d) => d),
  };
  const llm = {
    listModels: jest.fn(async () => ({
      models: [
        {
          value: "claude-haiku-5-5",
          label: "Claude Haiku 5.5",
          family: "haiku",
          status: "current",
        },
        {
          value: "claude-sonnet-5-5",
          label: "Claude Sonnet 5.5",
          family: "sonnet",
          status: "current",
        },
      ],
    })),
  };
  t = mockIssuesApi([modelIssue], { bots, llm });
  renderPage();
  const detail = await screen.findByTestId("issue-detail");
  expect(detail).toHaveTextContent("Recipe Bot's model was retired");
  expect(detail).toHaveTextContent("What happened");
  expect(within(detail).queryByText("Error")).toBeNull();
  const choice = within(detail).getByTestId("issue-model-choice");
  await waitFor(() =>
    expect(within(choice).getByLabelText("Use from now on")).toHaveTextContent(
      "Bots default (Latest Haiku)",
    ),
  );
  fireEvent.change(within(choice).getByLabelText("Use from now on"), {
    target: { value: "latest:sonnet" },
  });
  await act(async () => {
    fireEvent.click(within(choice).getByRole("button", { name: "Save" }));
  });
  expect(bots.save).toHaveBeenCalledWith({ id: "b9", model: "latest:sonnet" });
  expect(t.api.resolve).toHaveBeenCalledWith("i9");
});
