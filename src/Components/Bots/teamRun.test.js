/**
 * teamRun (DASH-311): a team's Run now and self-test, shared by the team
 * strip and the command bar — the same entry bot, checks and words for
 * any dashboard's team, with or without its strip.
 */
import { entryBot, runResultText, runTeam, testTeam } from "./teamRun";
import { _resetSetupStore, rememberSetupCheck } from "./teamSetupStore";
import { rememberDashboards } from "../../utils/dashboardWorkflow";

const triage = {
  id: "b1",
  name: "Triage",
  workspaceId: 3,
  schedules: [{ cron: "0 9 * * 1-5" }],
};
const planner = {
  id: "b2",
  name: "Planner",
  workspaceId: 3,
  subscriptions: [{ eventType: "bot:local/triage[b1].completed" }],
};
const lead = { id: "l", name: "Lead", role: "lead", workspaceId: 3 };
const other = { id: "x", name: "Elsewhere", workspaceId: 9 };

function withApi(over = {}) {
  window.mainApi = {
    bots: {
      list: jest.fn(async () => [lead, planner, triage, other]),
      getTeamValues: jest.fn(async () => ({ declared: [], values: {} })),
      getPauseState: jest.fn(async () => ({ global: false, bots: [] })),
      run: jest.fn(async () => ({ status: "completed" })),
      testTeam: jest.fn(async () => ({ jobId: "j1", item: { id: "T-1" } })),
      ...over,
    },
  };
  return window.mainApi.bots;
}

afterEach(() => {
  delete window.mainApi;
  _resetSetupStore();
});

describe("teamRun", () => {
  it("a bot on several teams runs from each, for that team (DASH-347)", async () => {
    const shared = {
      id: "s1",
      name: "Shared",
      workspaceId: 9,
      teams: ["9", "3"],
    };
    const api = withApi({ list: jest.fn(async () => [lead, shared]) });
    const r = await runTeam(3);
    expect(r.ok).toBe(true);
    expect(api.run).toHaveBeenCalledWith("s1", undefined, false, {
      workspaceId: 3,
    });
  });

  it("runs the team's first bot in work order, read without its strip", async () => {
    const api = withApi();
    const onStart = jest.fn();
    const r = await runTeam(3, { onStart });
    // It runs for this team (DASH-347).
    expect(api.run).toHaveBeenCalledWith("b1", undefined, false, {
      workspaceId: 3,
    });
    expect(onStart).toHaveBeenCalledWith("Running…");
    expect(r).toMatchObject({ ok: true, text: "It worked." });
    expect(entryBot([planner, triage]).id).toBe("b1");
  });

  it("a paused entry bot: it worked, and it's still paused", async () => {
    withApi({ getPauseState: jest.fn(async () => ({ bots: ["b1"] })) });
    const r = await runTeam(3);
    expect(r.text).toBe("It worked. Triage is still paused — turn it on?");
  });

  it("a team that can't take work doesn't run, and says why", async () => {
    const needs = {
      ...triage,
      settings: [{ name: "workFolder", label: "Work folder", required: true }],
      settingValues: {},
    };
    const api = withApi({ list: jest.fn(async () => [lead, planner, needs]) });
    const r = await runTeam(3);
    expect(api.run).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/^This team can't take work yet/);
    expect(r.fix).toBeTruthy();
  });

  it("what Check setup found stops it too", async () => {
    const api = withApi();
    rememberSetupCheck(3, {
      ok: false,
      problems: [
        { kind: "provider", botId: "b1", message: "Jira doesn't start." },
      ],
    });
    const r = await runTeam(3);
    expect(api.run).not.toHaveBeenCalled();
    expect(r.text).toMatch(/Triage has 1 problem/);
  });

  it("a team with only its lead has nothing to run", async () => {
    withApi({ list: jest.fn(async () => [lead]) });
    const r = await runTeam(3);
    expect(r).toMatchObject({ ok: false, fix: null });
  });

  it("the run's result in words", () => {
    expect(runResultText({ skipped: true, reason: "busy" })).toBe(
      "It didn't run: busy.",
    );
    expect(runResultText({ status: "failed", error: "x" })).toBe(
      "The run failed: x.",
    );
    expect(runResultText({ status: "stopped" })).toBe(
      "It was stopped before it finished.",
    );
  });

  it("the self-test starts on the test item, or says why not", async () => {
    withApi();
    expect(await testTeam(3)).toEqual({
      ok: true,
      text: "The self-test started on T-1.",
      jobId: "j1",
    });
    withApi({
      testTeam: jest.fn(async () => ({
        error: "Set the team's test item first.",
      })),
    });
    expect(await testTeam(3)).toMatchObject({
      ok: false,
      text: "Set the team's test item first.",
      fix: true,
    });
  });
});

// DASH-321: a workflow that only runs on its schedule.
describe("teamRun — schedule only", () => {
  afterEach(() => rememberDashboards([]));

  it("Run now, Test and a team's can-start say why, and nothing runs", async () => {
    const api = withApi();
    rememberDashboards([{ id: 3, workflow: { byHand: false } }]);
    const r = await runTeam(3);
    expect(r).toMatchObject({
      ok: false,
      text: "This workflow only runs on its schedule",
      fix: null,
    });
    expect(api.run).not.toHaveBeenCalled();
    const t = await testTeam(3);
    expect(t).toMatchObject({
      ok: false,
      text: "This workflow only runs on its schedule",
    });
    expect(api.testTeam).not.toHaveBeenCalled();
  });

  it("the engine's refusal reads the same, with nothing to fix in setup", async () => {
    withApi({
      testTeam: jest.fn(async () => ({
        error: "This workflow only runs on its schedule",
        scheduleOnly: true,
      })),
    });
    const t = await testTeam(3);
    expect(t).toEqual({
      ok: false,
      text: "This workflow only runs on its schedule",
      fix: null,
    });
  });
});
