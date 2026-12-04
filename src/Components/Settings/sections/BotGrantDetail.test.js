/**
 * BotGrantDetail (DASH-96): a bot's grants as on its page, its settings one
 * click away, Ask again for everything through the bot page's own path;
 * a deleted bot's grant is flagged and revoked.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BotGrantDetail } from "./BotGrantDetail";

const ROWS = [
  { kind: "tool", provider: "3D Print Folders", tool: "*", folders: ["."] },
];

beforeEach(() => {
  window.mainApi = {
    bots: {
      listAlwaysAllowed: jest.fn().mockResolvedValue(ROWS),
      forgetAlwaysAllowed: jest.fn().mockResolvedValue([]),
    },
    widgetMcp: { revoke: jest.fn().mockResolvedValue({}) },
  };
});
afterEach(() => {
  delete window.mainApi;
});

const SPOOL = {
  botId: "bot_1",
  name: "Spool Designer",
  exists: true,
  servers: ["3D Print Folders"],
};

test("its grants in the bot page's words, no stale warning", async () => {
  render(<BotGrantDetail grant={SPOOL} />);
  expect(
    await screen.findByText("All its tools · 3D Print Folders"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Anywhere in 3D Print Folders's files"),
  ).toBeInTheDocument();
  expect(screen.queryByText(/stale/i)).not.toBeInTheDocument();
  expect(
    screen.getByText("Spool Designer will ask again before using these tools."),
  ).toBeInTheDocument();
});

test("Open bot settings opens the bot at its settings", () => {
  const opened = jest.fn();
  window.addEventListener("dash:open-bot", opened);
  render(<BotGrantDetail grant={SPOOL} />);
  fireEvent.click(screen.getByText("Open bot settings ›"));
  expect(opened.mock.calls[0][0].detail).toMatchObject({
    botId: "bot_1",
    tab: "settings",
  });
  window.removeEventListener("dash:open-bot", opened);
});

test("Ask again for everything goes through the bot page's Ask again", async () => {
  const onChanged = jest.fn();
  render(<BotGrantDetail grant={SPOOL} onChanged={onChanged} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Ask again for everything" }),
  );
  await waitFor(() =>
    expect(window.mainApi.bots.forgetAlwaysAllowed).toHaveBeenCalledWith(
      "bot_1",
      ROWS[0],
    ),
  );
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
  expect(window.mainApi.widgetMcp.revoke).not.toHaveBeenCalled();
});

test("a deleted bot's grant is flagged and revoked", async () => {
  const onChanged = jest.fn();
  render(
    <BotGrantDetail
      grant={{
        botId: "bot_gone",
        name: "bot_gone",
        exists: false,
        servers: ["Gmail"],
      }}
      onChanged={onChanged}
    />,
  );
  expect(screen.getByText("This bot no longer exists.")).toBeInTheDocument();
  expect(screen.queryByText("Open bot settings ›")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
  await waitFor(() =>
    expect(window.mainApi.widgetMcp.revoke).toHaveBeenCalledWith("bot_gone"),
  );
  await waitFor(() => expect(onChanged).toHaveBeenCalled());
});
