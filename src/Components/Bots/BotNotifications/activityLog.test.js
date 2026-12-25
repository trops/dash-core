/**
 * The Activity list's Open conversation: the conversation the run belongs
 * to — never an empty one.
 */
import { activityLog } from "./activityLog";

const lead = { id: "lead_w", name: "Woodworking Projects Lead", role: "lead" };
const row = (run) =>
  activityLog({
    runs: [
      {
        botId: "lead_w",
        workspaceId: "7",
        run: { status: "completed", endedAt: "2026-11-20T08:57:00Z", ...run },
      },
    ],
    bots: [lead],
    current: "7",
  })[0];

describe("Open conversation in Activity", () => {
  test("a run with its conversation opens that one", () => {
    expect(
      row({ via: "mcp-task:claude", conversationId: "plan_1" }).open,
    ).toEqual({
      key: "lead:lead_w",
      recentId: "plan_1",
    });
  });
  test("a quick question over MCP has no conversation here: no link", () => {
    expect(row({ via: "mcp" }).open).toBeNull();
  });
  test("a lead's own run without one opens the lead, as before", () => {
    expect(row({ via: null }).open).toEqual({ key: "lead:lead_w" });
  });
});

test("an entry names the job its run was part of (DASH-170)", () => {
  const runs = [
    {
      botId: "rep",
      botName: "Reporter",
      workspaceId: "1",
      run: { status: "completed", startedAt: "r1", output: "Posted" },
    },
    {
      botId: "rep",
      botName: "Reporter",
      workspaceId: "1",
      run: { status: "completed", startedAt: "r2", output: "Alone" },
    },
  ];
  const job = { id: "job_42", number: 42 };
  const log = activityLog({
    runs,
    scope: "all",
    jobOf: (botId, runAt) => (botId === "rep" && runAt === "r1" ? job : null),
  });
  const byText = Object.fromEntries(log.map((l) => [l.text, l.job]));
  expect(byText.Posted).toEqual({ id: "job_42", number: 42 });
  expect(byText.Alone).toBeNull();
});

test("a lead's reply buttons and hand-off never show as code", () => {
  const only = '<replies>["Yes, build it", "Change something"]</replies>';
  expect(row({ output: `${only}\nWant me to build it?` }).text).toBe(
    "Want me to build it?",
  );
  expect(row({ output: only }).text).toBe("ran");
});
