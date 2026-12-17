import {
  sameWorkspace,
  dashboardOptions,
  groupBotsByTeam,
  triggerSummary,
  offTeamSubscriptions,
  botTeamIds,
  isOnTeam,
  asTeamMember,
  botsOnTeam,
  teamsWith,
  teamsWithout,
} from "./teamUtils";

const workspaces = [
  { id: 7, name: "Kitchen Sink" },
  { id: 9, name: "Kitchen Sink" },
  { id: 3, name: "Sales" },
];

describe("teamUtils", () => {
  it("sameWorkspace compares ids as strings; empty = unassigned", () => {
    expect(sameWorkspace(7, "7")).toBe(true);
    expect(sameWorkspace(null, "")).toBe(true);
    expect(sameWorkspace(undefined, null)).toBe(true);
    expect(sameWorkspace("7", "9")).toBe(false);
    expect(sameWorkspace("7", null)).toBe(false);
  });

  it("dashboardOptions numbers same-named dashboards", () => {
    expect(dashboardOptions(workspaces)).toEqual([
      { value: "7", label: "Kitchen Sink (1)" },
      { value: "9", label: "Kitchen Sink (2)" },
      { value: "3", label: "Sales" },
    ]);
    expect(dashboardOptions(null)).toEqual([]);
  });

  it("groupBotsByTeam groups by dashboard, Unassigned last", () => {
    const bots = [
      { id: "a", name: "A", workspaceId: "3" },
      { id: "b", name: "B", workspaceId: 7 },
      { id: "c", name: "C", workspaceId: null },
      { id: "d", name: "D", workspaceId: "404" }, // dashboard gone
      { id: "e", name: "E", workspaceId: "3" },
    ];
    const groups = groupBotsByTeam(bots, workspaces);
    expect(groups.map((g) => [g.label, g.bots.map((b) => b.id)])).toEqual([
      ["Kitchen Sink (1)", ["b"]],
      ["Sales", ["a", "e"]],
      ["Unassigned", ["c", "d"]],
    ]);
    expect(groups[2].workspaceId).toBeNull();
  });

  it("groupBotsByTeam omits empty teams and handles no bots", () => {
    expect(groupBotsByTeam([], workspaces)).toEqual([]);
  });

  it("triggerSummary describes schedule + events in plain words", () => {
    expect(triggerSummary({})).toBe("Runs manually");
    expect(
      triggerSummary({
        schedules: [{ cron: "0 7 * * 1-5" }],
        subscriptions: [],
      }),
    ).toBe("On a schedule");
    expect(
      triggerSummary({
        schedules: [{ cron: "0 7 * * *" }],
        subscriptions: [{ eventType: "x" }, { eventType: "y" }],
      }),
    ).toBe("On a schedule · on 2 events");
    expect(triggerSummary({ subscriptions: [{ eventType: "x" }] })).toBe(
      "On 1 event",
    );
  });

  it("offTeamSubscriptions finds widget events from other dashboards", () => {
    const subs = [
      { eventType: "W[1].x", source: { kind: "widget", workspaceId: "7" } },
      { eventType: "W[2].y", source: { kind: "widget", workspaceId: "9" } },
      { eventType: "legacy" },
      { eventType: "bot:x[b].completed", source: { kind: "bot" } },
    ];
    expect(offTeamSubscriptions(subs, "7").map((s) => s.eventType)).toEqual([
      "W[2].y",
    ]);
    // Unassigned bots hear every dashboard — nothing is off-team.
    expect(offTeamSubscriptions(subs, null)).toEqual([]);
  });
});

describe("a bot on several teams (DASH-347)", () => {
  const shared = {
    id: "a",
    name: "Coder",
    teams: ["7", "3"],
    workspaceId: "7",
  };
  const old = { id: "b", name: "Old", workspaceId: 9 };

  it("botTeamIds reads the list, or an older save's workspaceId", () => {
    expect(botTeamIds(shared)).toEqual(["7", "3"]);
    expect(botTeamIds(old)).toEqual(["9"]);
    expect(botTeamIds({ workspaceId: null })).toEqual([]);
  });

  it("isOnTeam is true on each of its teams", () => {
    expect(isOnTeam(shared, 3)).toBe(true);
    expect(isOnTeam(shared, "7")).toBe(true);
    expect(isOnTeam(shared, 9)).toBe(false);
    expect(isOnTeam({ teams: [] }, null)).toBe(true);
  });

  it("botsOnTeam lists it on each team, as it is there", () => {
    const team = botsOnTeam([shared, old], 3);
    expect(team.map((b) => [b.id, b.workspaceId])).toEqual([["a", "3"]]);
    expect(asTeamMember(shared, 9)).toBe(shared);
  });

  it("groupBotsByTeam shows it under every team it's on", () => {
    const groups = groupBotsByTeam([shared, old], workspaces);
    const named = (id) =>
      (groups.find((g) => g.workspaceId === id) || { bots: [] }).bots.map(
        (b) => b.id,
      );
    expect(named("7")).toEqual(["a"]);
    expect(named("3")).toEqual(["a"]);
    expect(named("9")).toEqual(["b"]);
  });

  it("teamsWith / teamsWithout are the saves that add and remove it", () => {
    expect(teamsWith(shared, 9)).toEqual(["7", "3", "9"]);
    expect(teamsWith(shared, 3)).toEqual(["7", "3"]);
    expect(teamsWithout(shared, "7")).toEqual(["3"]);
    expect(teamsWithout(old, 9)).toEqual([]);
  });
});
