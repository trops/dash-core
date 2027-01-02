import { aboutText, homeCards, openedText, homeJobs } from "./homeCards";

const NOW = new Date(2027, 0, 1, 15, 0).getTime(); // a Friday
const ago = (ms) => new Date(NOW - ms).toISOString();
const MIN = 60000;
const DAY = 24 * 60 * MIN;

describe("homeCards", () => {
  it("says when a dashboard was last opened", () => {
    expect(openedText(ago(20 * 1000), NOW)).toBe("Opened just now");
    expect(openedText(ago(MIN), NOW)).toBe("Opened 1 minute ago");
    expect(openedText(ago(60 * MIN), NOW)).toBe("Opened an hour ago");
    expect(openedText(ago(3 * 60 * MIN), NOW)).toBe("Opened 3 hours ago");
    expect(openedText(ago(DAY), NOW)).toBe("Opened yesterday");
    expect(openedText(ago(3 * DAY), NOW)).toBe("Opened Tuesday");
    expect(openedText(ago(9 * DAY), NOW)).toBe("Opened last week");
    expect(openedText(ago(20 * DAY), NOW)).toBe("Opened 2 weeks ago");
    expect(openedText(ago(40 * DAY), NOW)).toBe("Opened last month");
    expect(openedText(ago(90 * DAY), NOW)).toBe("Opened October 2026");
    expect(openedText(undefined, NOW)).toBe("");
  });

  it("puts the last opened first and keeps the others' order", () => {
    const cards = homeCards(
      [
        { id: 1, name: "A" },
        { id: 2, name: "B" },
        { id: 3, name: "C" },
        { id: 4, name: "D" },
      ],
      [
        { workspaceId: 3, openedAt: ago(DAY) },
        { workspaceId: "4", openedAt: ago(MIN) },
      ],
      [],
      NOW,
    );
    expect(cards.map((c) => c.name)).toEqual(["D", "C", "A", "B"]);
    expect(cards[2].opened).toBe("");
  });

  it("describes one by its brief, else by what's in it", () => {
    expect(aboutText({ brief: { goal: "Ship on Fridays" } }, 2)).toBe(
      "Ship on Fridays",
    );
    expect(aboutText({ layout: [] }, 1)).toBe("1 bot");
    expect(aboutText({ layout: [] }, 0)).toBe("");
  });
});

describe("homeJobs", () => {
  const job = (id, status, createdAt, workspaceId = 1) => ({
    id,
    status,
    createdAt,
    workspaceId,
  });
  const ws = [{ id: 1, name: "Woodshop" }];

  it("what waits on you, then running, then the newest; five at most", () => {
    const jobs = [
      job("new", "done", "2027-01-05"),
      job("run", "running", "2027-01-02"),
      job("ask", "needs-you", "2027-01-01"),
      job("old", "failed", "2027-01-03"),
    ];
    expect(homeJobs(jobs, ws).map((r) => r.job.id)).toEqual([
      "ask",
      "run",
      "new",
      "old",
    ]);
    expect(homeJobs([...jobs, ...jobs], ws)).toHaveLength(5);
  });

  it("leaves out jobs of dashboards this profile doesn't have", () => {
    const jobs = [
      job("mine", "done", "2027-01-01", "1"),
      job("theirs", "running", "2027-01-02", 2),
      job("nowhere", "running", "2027-01-02", null),
    ];
    expect(homeJobs(jobs, ws)).toEqual([
      { job: jobs[0], dashboard: "Woodshop" },
    ]);
  });
});
