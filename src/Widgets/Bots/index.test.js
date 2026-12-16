import { BOT_WIDGET_CONFIGS, registerBotWidgets } from "./index";

jest.mock("../../Widget", () => ({ Widget: ({ children }) => children }));
jest.mock("../../Components/Bots/useTeamBots", () => ({
  useTeamBots: () => ({}),
}));

describe("built-in bot widgets (TEAM-012)", () => {
  it("registers the built-in bot widgets under dash.bots", () => {
    const registered = [];
    registerBotWidgets({
      registerWidget: (c, key) => registered.push([c.id, key, c.type]),
    });
    expect(registered).toEqual([
      ["dash.bots.BotResults", "dash.bots.BotResults", "widget"],
      ["dash.bots.BotActivity", "dash.bots.BotActivity", "widget"],
      // The DashWidgets board's (DASH-314).
      ["dash.bots.StartJob", "dash.bots.StartJob", "widget"],
      ["dash.bots.JobRun", "dash.bots.JobRun", "widget"],
      ["dash.bots.TalkToBot", "dash.bots.TalkToBot", "widget"],
      ["dash.bots.Team", "dash.bots.Team", "widget"],
    ]);
  });

  it("uses the ids the main process places (botController BOT_WIDGETS)", () => {
    const fs = require("fs");
    const path = require("path");
    const ctrl = fs.readFileSync(
      path.join(__dirname, "../../../electron/controller/botController.js"),
      "utf8",
    );
    // The two Show on dashboard places; the DashWidgets board's are added
    // from the edit panel's Add tab (DASH-319).
    for (const c of BOT_WIDGET_CONFIGS.slice(0, 2))
      expect(ctrl).toContain(`"${c.id}"`);
  });

  it("Bot results: its bot is its showResult listener; Title is its setting (DASH-332)", () => {
    expect(BOT_WIDGET_CONFIGS[0].eventHandlers).toEqual(["showResult"]);
    expect(Object.keys(BOT_WIDGET_CONFIGS[0].userConfig)).toEqual(["title"]);
  });
});
