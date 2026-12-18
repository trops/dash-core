import { jobButtonCounts } from "./jobsPanelView";
import { needsYou, jobNeedsHere } from "../Bots/BotNotifications/needsYou";
import { goalCounts } from "../Goals/goalText";
import { jobCounts } from "./jobText";

// DASH-330: the team bar's "N needs you" and the lead's Inbox count the same
// jobs. A goal left "ready" outside any open job showed "1 needs you" on the
// bar while the Inbox said "Nothing needs you".
describe("jobButtonCounts — the team bar counts what the Inbox lists", () => {
  const ws = "1797000000001";
  const running = {
    id: "job_13",
    number: 13,
    workspaceId: ws,
    status: "running",
    steps: [{ id: "s1", botName: "Coder", status: "running" }],
  };
  const waiting = {
    id: "job_14",
    number: 14,
    workspaceId: ws,
    status: "needs-you",
    steps: [
      { id: "s2", botId: "b_p", botName: "Planner", status: "needs-you" },
    ],
  };
  const strayGoal = { id: "goal_x", status: "ready" };

  it("a goal waiting outside any job isn't counted: bar and Inbox both 0", () => {
    const items = needsYou({ jobs: [running], dashboards: { [ws]: "CF" } });
    const counts = jobButtonCounts(
      goalCounts([strayGoal]),
      jobCounts([running]),
      jobNeedsHere(items, ws),
    );
    expect(items).toHaveLength(0);
    expect(counts).toEqual({ running: 1, needYou: 0 });
  });

  it("a job waiting on you: the bar says 1 and the Inbox lists that job", () => {
    const items = needsYou({
      jobs: [running, waiting],
      dashboards: { [ws]: "CF" },
    });
    const here = jobNeedsHere(items, ws);
    const counts = jobButtonCounts(
      goalCounts([]),
      jobCounts([running, waiting]),
      here,
    );
    expect(counts.needYou).toBe(1);
    expect(items.map((n) => n.job && n.job.id)).toEqual(["job_14"]);
  });
});
