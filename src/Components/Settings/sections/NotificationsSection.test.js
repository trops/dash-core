/**
 * Settings › Notifications (DASH-305): a list page — "All notifications"
 * pinned, then every widget that sends notifications, searchable and
 * filtered; the picked one's switches flat on the right; one Save.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { NotificationsSection } from "./NotificationsSection";
import { SettingsLeaveGuard } from "../settingsLeaveGuard";

jest.mock("../../../ComponentManager", () => ({
  ComponentManager: {
    resolve: (name) =>
      ({
        SlackInbox: {
          displayName: "Slack Inbox",
          package: "@trops/slack",
          notifications: [
            {
              key: "mention",
              displayName: "Mentions",
              description: "When someone mentions you",
              defaultEnabled: true,
            },
            {
              key: "dm",
              displayName: "Direct messages",
              defaultEnabled: false,
            },
          ],
        },
        GmailList: {
          displayName: "Gmail",
          package: "@trops/google",
          notifications: [
            { key: "new", displayName: "New mail", defaultEnabled: true },
          ],
        },
        Clock: { displayName: "Clock" },
      })[name] || null,
  },
}));

const workspaces = [
  {
    id: 1,
    name: "Work",
    layout: [
      { component: "SlackInbox", uuid: "s1" },
      { component: "Clock", uuid: "c1" },
    ],
  },
  { id: 2, name: "Home", layout: [{ component: "GmailList", uuid: "g1" }] },
];

beforeEach(() => {
  window.mainApi = {
    notifications: {
      getPreferences: jest.fn().mockResolvedValue({
        globalEnabled: true,
        doNotDisturb: false,
        instances: { s1: { dm: true } },
      }),
      setGlobal: jest.fn().mockResolvedValue({}),
      setPreferences: jest.fn().mockResolvedValue({}),
    },
  };
});
afterEach(() => {
  delete window.mainApi;
});

const sw = (name) => screen.getByRole("switch", { name });

function renderPage(setDirty = null) {
  render(
    <SettingsLeaveGuard.Provider value={{ setDirty }}>
      <NotificationsSection workspaces={workspaces} />
    </SettingsLeaveGuard.Provider>,
  );
}

test("the list: All notifications, then the widgets that send them, A to Z", async () => {
  renderPage();
  const list = await screen.findByRole("list", { name: "Notifications" });
  const rows = within(list)
    .getAllByRole("button")
    .map((b) => b.textContent);
  expect(rows[0]).toMatch(/^All notifications/);
  expect(rows[1]).toMatch(/^Gmail/);
  expect(rows[2]).toMatch(/^Slack Inbox/);
  expect(within(list).queryByText("Clock")).toBeNull();
});

test("All notifications: the master switch and Do Not Disturb, saved with Save", async () => {
  const setDirty = jest.fn();
  renderPage(setDirty);
  await waitFor(() => expect(sw("Notifications enabled")).toBeChecked());
  fireEvent.click(sw("Do Not Disturb"));
  expect(window.mainApi.notifications.setGlobal).not.toHaveBeenCalled();
  expect(setDirty).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(window.mainApi.notifications.setGlobal).toHaveBeenCalledWith({
      doNotDisturb: true,
    }),
  );
  await waitFor(() => expect(setDirty).toHaveBeenLastCalledWith(false));
});

test("a widget's switches: saved values, then its changes on Save", async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Slack Inbox/ }));
  expect(
    screen.getByRole("heading", { level: 1, name: "Slack Inbox" }),
  ).toBeInTheDocument();
  expect(sw("Mentions")).toBeChecked();
  expect(sw("Direct messages")).toBeChecked();
  fireEvent.click(sw("Mentions"));
  // Moving to another widget keeps the edit for Save.
  fireEvent.click(screen.getByRole("button", { name: /Gmail/ }));
  fireEvent.click(sw("New mail"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(window.mainApi.notifications.setPreferences).toHaveBeenCalledWith(
      "s1",
      { mention: false },
    ),
  );
  expect(window.mainApi.notifications.setPreferences).toHaveBeenCalledWith(
    "g1",
    { new: false },
  );
});

test("Discard drops the edits", async () => {
  renderPage();
  await waitFor(() => expect(sw("Notifications enabled")).toBeChecked());
  fireEvent.click(sw("Notifications enabled"));
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(sw("Notifications enabled")).toBeChecked();
  expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
});

test("search and the dashboard filter narrow the list; Clear resets them", async () => {
  renderPage();
  const list = await screen.findByRole("list", { name: "Notifications" });
  fireEvent.change(screen.getByPlaceholderText("Search widgets"), {
    target: { value: "slack" },
  });
  expect(within(list).queryByRole("button", { name: /Gmail/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(
    within(list).getByRole("button", { name: /Gmail/ }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Dashboard"), {
    target: { value: "Home" },
  });
  expect(
    within(list).queryByRole("button", { name: /Slack Inbox/ }),
  ).toBeNull();
  expect(screen.getByText("Widgets · 1 of 2")).toBeInTheDocument();
});

test("no widgets with notifications: says so", async () => {
  render(<NotificationsSection workspaces={[]} />);
  expect(
    await screen.findByText(/No widgets with notifications yet/),
  ).toBeInTheDocument();
});

describe("where, what and when (app-navigation AC22)", () => {
  const WAYS = [
    { id: "mac", kind: "mac", name: "This Mac" },
    {
      id: "way_t",
      kind: "connection",
      name: "Telegram",
      to: { chat: { type: "string", value: "John" } },
    },
  ];
  const withWays = (more = {}) =>
    window.mainApi.notifications.getPreferences.mockResolvedValue({
      ways: WAYS,
      defaultWay: "way_t",
      when: { approval: true, failed: true, finished: false, budget: true },
      ...more,
    });
  const save = () =>
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  const saved = () => window.mainApi.notifications.setGlobal;

  test("nothing added: this Mac is the default and can't be removed", async () => {
    renderPage();
    const ways = await screen.findByTestId("message-ways");
    expect(ways).toHaveTextContent("This Mac");
    expect(ways).toHaveTextContent("Default");
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
    expect(sw("A bot needs my OK")).toBeChecked();
    expect(sw("A job fails")).toBeChecked();
    expect(sw("A job finishes")).not.toBeChecked();
  });

  test("Make default, Tell me when and the hours wait for Save", async () => {
    withWays();
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Make This Mac the default" }),
    );
    fireEvent.click(sw("A job finishes"));
    fireEvent.click(sw("Only during set hours"));
    expect(
      screen.getByText(/comes as one message at 9:00 AM/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Days" }), {
      target: { value: "every" },
    });
    expect(saved()).not.toHaveBeenCalled();
    save();
    await waitFor(() =>
      expect(saved()).toHaveBeenCalledWith({
        defaultWay: "mac",
        when: { approval: true, failed: true, finished: true, budget: true },
        hours: { on: true, days: "every", from: "09:00", to: "17:00" },
      }),
    );
  });

  test("removing the default makes this Mac the default", async () => {
    withWays();
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove Telegram" }),
    );
    save();
    await waitFor(() =>
      expect(saved()).toHaveBeenCalledWith({
        ways: [WAYS[0]],
        defaultWay: "mac",
      }),
    );
  });

  describe("Approve by replying (AC22a)", () => {
    const label = "Approve by replying in Slack";
    const ways = (replies) => [
      WAYS[0],
      { ...WAYS[1], connection: "Slack", ...(replies ? { replies } : {}) },
    ];
    const setReplies = (r) => {
      window.mainApi.bots = { setMessageReplies: jest.fn(async () => r) };
      return window.mainApi.bots.setMessageReplies;
    };

    test("off until Save turns it on, then it says whose ok it waits for", async () => {
      withWays({ ways: ways() });
      const set = setReplies({ ways: [] });
      renderPage();
      await screen.findByText(label);
      expect(screen.getAllByText(/^Approve by replying/)).toHaveLength(1);
      expect(sw(label)).not.toBeChecked();
      fireEvent.click(sw(label));
      expect(set).not.toHaveBeenCalled();
      withWays({ ways: ways({ user: null }) });
      save();
      await waitFor(() => expect(set).toHaveBeenCalledWith("way_t", true));
      expect(
        await screen.findByText(
          'Almost on: Dash sent a message to John. Reply "ok" to it, so Dash knows which Slack account is yours.',
        ),
      ).toBeInTheDocument();
      expect(sw(label)).toBeChecked();
      expect(saved()).not.toHaveBeenCalled();
    });

    test("on: whose replies count; off again on Save", async () => {
      withWays({ ways: ways({ user: { id: "U1", name: "Sam" } }) });
      const set = setReplies({ ways: [] });
      renderPage();
      await screen.findByText(/Only replies from Sam count\./);
      fireEvent.click(sw(label));
      save();
      await waitFor(() => expect(set).toHaveBeenCalledWith("way_t", false));
    });

    test("one that can't be answered says why", async () => {
      withWays({ ways: ways() });
      setReplies({ error: "Slack has no way to read replies." });
      renderPage();
      fireEvent.click(await screen.findByRole("switch", { name: label }));
      save();
      expect(
        await screen.findByText(/Slack has no way to read replies/),
      ).toBeInTheDocument();
    });
  });

  test("one that didn't take the last message says so", async () => {
    withWays({ problems: { way_t: { at: "x", error: "chat not found" } } });
    renderPage();
    expect(
      await screen.findByText(/It showed on this Mac instead/),
    ).toHaveTextContent("chat not found");
  });
});
