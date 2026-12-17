import {
  SHOW_RESULT,
  linkResults,
  resultsBotOf,
  showsOptions,
  showsResults,
} from "./resultsLink";
import { getCurrentWiring } from "./listenerResolution";

const MAIL = {
  id: "bot_mail",
  ref: "local/mail-summarizer",
  name: "Mail summarizer",
  workspaceId: 9,
};
const CODER = { id: "bot_coder", name: "Coder", workspaceId: 9 };
const LEAD = { id: "bot_lead", name: "Inbox lead", role: "lead" };
const item = (extra = {}) => ({
  id: 4,
  component: "dash.bots.BotResults",
  dashboardId: 9,
  userPrefs: { title: "Unread email summary" },
  ...extra,
});
const ws = (it) => ({ id: 9, layout: [it] });

describe("Shows reads and writes the wiring Wiring lists (DASH-332)", () => {
  test("a widget takes a bot's result when it has a showResult handler", () => {
    expect(showsResults(null, { eventHandlers: [SHOW_RESULT] })).toBe(true);
    expect(showsResults({ eventHandlers: ["showTicket"] }, null)).toBe(false);
  });

  test("the bot it shows: its listener first, else the old botId", () => {
    expect(
      resultsBotOf(
        item({
          userPrefs: { botId: "bot_old" },
          listeners: {
            showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
          },
        }),
      ),
    ).toBe("bot_mail");
    expect(resultsBotOf(item({ userPrefs: { botId: "bot_old" } }))).toBe(
      "bot_old",
    );
    expect(resultsBotOf(item())).toBeNull();
  });

  test("its choices: each bot's result (no lead), then Nothing yet", () => {
    expect(showsOptions([MAIL, LEAD, CODER])).toEqual([
      { value: "bot_mail", label: "Mail summarizer's result" },
      { value: "bot_coder", label: "Coder's result" },
      { value: "", label: "Nothing yet" },
    ]);
  });

  test("picking a bot writes the wiring entry Wiring lists", () => {
    const { item: next, workspace } = linkResults(ws(item()), item(), MAIL);
    expect(next.listeners).toEqual({
      showResult: ["bot:local/mail-summarizer[bot_mail].completed"],
    });
    expect(getCurrentWiring(workspace)).toEqual([
      expect.objectContaining({
        receiverItemId: "4",
        handlerName: "showResult",
        sourceComponent: "bot:local/mail-summarizer",
        sourceItemId: "bot_mail",
        eventName: "completed",
      }),
    ]);
    expect(resultsBotOf(next)).toBe("bot_mail");
  });

  test("another bot replaces it; Nothing yet unwires it", () => {
    const wired = linkResults(ws(item()), item(), MAIL);
    const coder = linkResults(wired.workspace, wired.item, CODER);
    expect(coder.item.listeners.showResult).toEqual([
      "bot:local/coder[bot_coder].completed",
    ]);
    const none = linkResults(coder.workspace, coder.item, null);
    expect(none.item.listeners).toEqual({});
    expect(resultsBotOf(none.item)).toBeNull();
  });

  test("the old botId goes, and the saved workspace isn't touched", () => {
    const old = item({ userPrefs: { title: "T", botId: "bot_mail" } });
    const saved = ws(old);
    const next = linkResults(saved, old, null);
    expect(next.item.userPrefs).toEqual({ title: "T" });
    expect(resultsBotOf(next.item)).toBeNull();
    expect(saved.layout[0].userPrefs.botId).toBe("bot_mail");
  });

  test("the same string the main process writes", () => {
    const { botEventType } = require("../../electron/bots/botEvents");
    const { item: next } = linkResults(ws(item()), item(), CODER);
    expect(next.listeners.showResult).toEqual([
      botEventType(CODER, "completed"),
    ]);
  });
});
