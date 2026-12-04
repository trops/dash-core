/**
 * Privacy & Security's bots (DASH-96): bot grants are split from the
 * widgets', named, and a grant whose bot is gone is flagged.
 */
import { splitBotGrants, askAgainText, botKey } from "./botGrants";

const ROWS = [
  {
    widgetId: "ai-built.notesfolder.NotesFolder",
    granted: { servers: { Notes: { tools: ["read_note"] } } },
  },
  {
    widgetId: "bot_mwwgg84p_heckst_1",
    granted: { servers: { "3D Print Folders": { tools: ["*"] } } },
  },
  {
    widgetId: "bot_gone_000",
    granted: { servers: { Gmail: { tools: ["search"] }, Files: {} } },
  },
  { widgetId: "bot_empty_1", granted: { servers: {} } },
  {
    widgetId: "dash_lead",
    granted: { servers: { Jira: { tools: ["getJiraIssue"] } } },
  },
];
const BOTS = [
  { id: "bot_mwwgg84p_heckst_1", name: "Spool Designer" },
  { id: "bot_empty_1", name: "Quiet" },
  { id: "dash_lead", name: "Dash Lead" },
];

test("widgets stay widgets; bots come out by name, the deleted ones last", () => {
  const { widgetRows, botGrants } = splitBotGrants(ROWS, BOTS);
  expect(widgetRows.map((r) => r.widgetId)).toEqual([
    "ai-built.notesfolder.NotesFolder",
  ]);
  expect(botGrants).toEqual([
    {
      botId: "dash_lead",
      name: "Dash Lead",
      exists: true,
      servers: ["Jira"],
    },
    {
      botId: "bot_mwwgg84p_heckst_1",
      name: "Spool Designer",
      exists: true,
      servers: ["3D Print Folders"],
    },
    {
      botId: "bot_gone_000",
      name: "bot_gone_000",
      exists: false,
      servers: ["Files", "Gmail"],
    },
  ]);
});

test("a bot grant with nothing in it isn't listed; no input is fine", () => {
  expect(
    splitBotGrants(ROWS, BOTS).botGrants.some((b) => b.botId === "bot_empty_1"),
  ).toBe(false);
  expect(splitBotGrants()).toEqual({ widgetRows: [], botGrants: [] });
});

test("the words and keys", () => {
  expect(askAgainText("Spool Designer")).toBe(
    "Spool Designer will ask again before using these tools.",
  );
  expect(botKey("bot_1")).toBe("bot:bot_1");
});
