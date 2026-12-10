/**
 * newBotWiring (DASH-288): DashboardStage opens Add bot (NewBotModal) for
 * every new bot from Create, the Bots view or a form kept in Recent — one
 * window whether or not it goes on a dashboard, never the Bots view's old
 * inline form — and opens the created bot's Bot settings window.
 */
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "DashboardStage.js"), "utf8");

describe("DashboardStage — dash:new-bot", () => {
  test("listens for Create's blank bot and copy", () => {
    expect(src).toMatch(/window\.addEventListener\("dash:new-bot", handler\)/);
  });
  test("always Add bot's window, with the dashboard it joins (found by id as text or number)", () => {
    expect(src).toMatch(
      /\(w\) => w && String\(w\.id\) === String\(d\.workspaceId\)/,
    );
    expect(src).toMatch(
      /setNewBotRequest\(\{[\s\S]{0,300}workspaceId: ws \? ws\.id : null,\s*seq: Date\.now\(\),/,
    );
  });
  test("saved, its Bot settings window opens", () => {
    expect(src).toMatch(
      /<NewBotModal[\s\S]{0,500}onSaved=\{\(bot\) => \{[\s\S]{0,300}setBotPageRequest\(\{ botId: bot\.id, tab: "activity" \}\)/,
    );
  });
  test("saved, whoever asked hears the bot (DASH-321: the Workflow step's make a new one)", () => {
    expect(src).toMatch(
      /newBotMadeRef\.current =\s*typeof d\.onMade === "function" \? d\.onMade : null/,
    );
    expect(src).toMatch(
      /onSaved=\{\(bot\) => \{\s*const made = newBotMadeRef\.current;[\s\S]{0,120}if \(made\) made\(bot\);/,
    );
  });
  test("the Bots view no longer opens a new bot's form", () => {
    expect(src).not.toMatch(/focusBot\(ws\.id, "__new__"/);
    expect(src).not.toMatch(/onFocusApplied=/);
  });
});
