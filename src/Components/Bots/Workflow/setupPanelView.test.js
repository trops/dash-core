/**
 * DASH-337 (the owner's call, 2026-12-15) — what the Setup panel, its
 * header button and the "can't take work yet" banner show: each step's
 * bot, in workflow order, with what it needs, from the last Check setup.
 */
import {
  bannerText,
  fixOf,
  problemList,
  setupFails,
  setupGroups,
  setupLabel,
  namesText,
  offBotsOf,
} from "./setupPanelView";

const triage = { id: "t", name: "Triage" };
const coder = { id: "c", name: "Coder" };
const lead = { id: "l", name: "Planner", role: "lead" };

const AI = { key: "ai", kind: "ai-login", label: "AI model: Claude", ok: true };
const ghBad = {
  key: "tracker:tickets",
  kind: "tracker",
  label: "Ticket source: GitHub Issues",
  ok: false,
  text: "GitHub Issues isn't connected",
  source: "github",
  reason: "not-connected",
  need: "connect:github",
  todo: "connect GitHub Issues",
};
const check = (bots, team = []) => ({
  ok: false,
  problems: [],
  off: [],
  needs: { bots, team },
});

describe("bots that are off", () => {
  const helper = (id) => ({ id, name: "Tickets", doesJob: { bot: "tk" } });
  const line = [helper("s1"), { id: "c", name: "Coder" }, helper("s2")];
  it("counts a helper once, however many steps it has", () => {
    const groups = setupGroups({ line, pausedIds: new Set(["tk", "c"]) });
    expect(offBotsOf(groups)).toEqual([
      { id: "tk", name: "Tickets" },
      { id: "c", name: "Coder" },
    ]);
    expect(bannerText(problemList(groups))).toMatch(
      /^Tickets: turn it on, and 1 more/,
    );
  });
  it("says so when a bot is on, and nothing without who's off", () => {
    const on = setupGroups({ line, pausedIds: new Set() });
    expect(on[0].items[0]).toMatchObject({ kind: "on", ok: true, text: "On" });
    expect(problemList(on)).toEqual([]);
    expect(setupGroups({ line })[0].items).toEqual([]);
  });
  it("names five, then how many more", () => {
    expect(namesText(["A"])).toBe("A");
    expect(namesText(["A", "B", "C"])).toBe("A, B and C");
    expect(namesText([..."ABCDEFGH"])).toBe("A, B, C, D, E and 3 more");
  });
});

describe("setupGroups", () => {
  it("a group per step's bot, in workflow order; the lead isn't a step", () => {
    const g = setupGroups({
      check: check([
        { botId: "t", name: "Triage", items: [AI] },
        { botId: "c", name: "Coder", items: [AI, ghBad] },
      ]),
      line: [coder, lead, triage],
    });
    expect(g.map((x) => x.name)).toEqual(["Coder", "Triage"]);
    expect(g[0]).toMatchObject({ fails: 1 });
    expect(g[1]).toMatchObject({ fails: 0 });
    // Passing rows stay listed.
    expect(g[0].items.map((i) => i.label)).toEqual([
      "AI model: Claude",
      "Ticket source: GitHub Issues",
    ]);
  });

  it("what's no one bot's goes under the first step's bot", () => {
    const team = [
      { key: "work-folder", kind: "setting", ok: false, need: "f" },
    ];
    const g = setupGroups({
      check: check([{ botId: "t", name: "Triage", items: [] }], team),
      line: [triage, coder],
    });
    expect(g[0].items).toEqual(team);
    expect(g[1].items).toEqual([]);
  });

  it("with no check yet, a bot's empty settings as saved now", () => {
    const g = setupGroups({
      check: null,
      line: [triage],
      status: {
        ready: false,
        bots: [
          {
            botId: "t",
            missing: [{ name: "slack", label: "Slack account", owner: "bot" }],
          },
        ],
      },
    });
    expect(g[0].items[0]).toMatchObject({
      kind: "setting",
      label: "Slack account",
      ok: false,
      need: "set:t:slack",
    });
  });

  it("an older check with no needs: the bot's problems", () => {
    const g = setupGroups({
      check: {
        ok: false,
        problems: [
          { kind: "provider", bot: "Coder", provider: "GitHub", message: "x" },
        ],
      },
      line: [coder],
    });
    expect(g[0].items).toHaveLength(1);
    expect(g[0].items[0]).toMatchObject({ ok: false, text: "x" });
  });
});

describe("problemList, setupFails, bannerText, setupLabel", () => {
  const groups = setupGroups({
    check: check([
      { botId: "t", name: "Triage", items: [ghBad] },
      { botId: "c", name: "Coder", items: [{ ...ghBad }, AI] },
    ]),
    line: [triage, coder],
  });

  it("a problem two bots share counts once", () => {
    expect(problemList(groups)).toEqual([
      { need: "connect:github", bot: "Triage", todo: "connect GitHub Issues" },
    ]);
  });

  it("the team can't take work while one fails; testing never counts", () => {
    expect(setupFails({ groups, check: { ok: false } })).toBe(true);
    const ok = setupGroups({
      check: check([{ botId: "t", items: [AI] }]),
      line: [triage],
    });
    expect(setupFails({ groups: ok, check: { ok: true } })).toBe(false);
    expect(
      setupFails({ groups: [], check: null, status: { ready: false } }),
    ).toBe(true);
  });

  it("the banner names the first problem", () => {
    expect(bannerText(problemList(groups))).toBe(
      "Triage: connect GitHub Issues.",
    );
    expect(
      bannerText([
        { bot: "Coder", todo: "connect GitHub" },
        { bot: "Coder", todo: "choose a Work folder" },
        { bot: "Triage", todo: "connect Jira" },
      ]),
    ).toBe("Coder: connect GitHub, and 2 more. Setup shows each.");
    expect(bannerText([])).toBe("");
  });

  it("the header button: Ready, N to fix, or checking", () => {
    expect(setupLabel({ checked: true, count: 0 })).toBe("Setup · Ready");
    expect(setupLabel({ checked: true, count: 3 })).toBe("Setup · 3 to fix");
    expect(setupLabel({ checked: false, checking: true })).toBe(
      "Setup · Checking…",
    );
  });
});

describe("fixOf: each fix opens the app's own create/edit place", () => {
  it("Connect: Settings › Providers adding that service", () => {
    expect(fixOf(ghBad, "c")).toEqual({
      label: "Connect",
      to: { createProvider: "github" },
    });
    expect(fixOf({ kind: "repo", ok: false, connect: "github" }, "c")).toEqual({
      label: "Connect",
      to: { createProvider: "github" },
    });
  });

  it("a shared value: Dashboard settings › Team; a bot's own: its window", () => {
    expect(
      fixOf(
        {
          kind: "setting",
          ok: false,
          setting: "workRoot",
          owner: "team",
          type: "folder",
        },
        "c",
      ),
    ).toEqual({ label: "Set in Team", to: { dashboardSettings: "team" } });
    expect(
      fixOf({ kind: "setting", ok: false, setting: "x", owner: "bot" }, "c"),
    ).toEqual({ label: "Fill in", to: { botId: "c" } });
  });

  it("the rest: the service, the bot, Settings › AI; commands turn on here", () => {
    expect(fixOf({ kind: "commands", ok: false }, "c").to).toEqual({
      turnOn: true,
    });
    expect(
      fixOf({ kind: "provider", ok: false, provider: "Slack" }, "t"),
    ).toEqual({
      label: "Go to it",
      to: { page: "providers", providerName: "Slack" },
    });
    expect(
      fixOf({ kind: "tracker", ok: false, reason: "not-granted" }, "t").to,
    ).toEqual({ botId: "t", tab: "tools" });
    expect(fixOf({ kind: "ai-login", ok: false }, "t")).toEqual({
      label: "Sign in",
      to: { settings: "ai-assistant" },
    });
    expect(fixOf({ kind: "repo", ok: false }, "t").to).toEqual({
      page: "providers",
    });
    expect(fixOf({ kind: "repo-check", ok: false }, "t").to).toEqual({
      botId: "t",
    });
    expect(fixOf({ kind: "ai-login", ok: true }, "t")).toBeNull();
  });
});

// A provider a downloaded team names that isn't in Dash: Connect adds it.
it("fixOf: a provider that isn't in Dash is Connect", () => {
  expect(
    fixOf(
      { kind: "provider", ok: false, provider: "Jira", connect: "atlassian" },
      "t",
    ),
  ).toEqual({ label: "Connect", to: { createProvider: "atlassian" } });
});
