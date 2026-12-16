/**
 * BudgetController.test.js
 *
 * Cost math, multi-scope monthly accrual, warn/exceeded thresholds, most-
 * restrictive status, budget override, and monthly keying — all with injected
 * persistence, pricing, and clock (no Electron, deterministic).
 */
"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const BudgetController = require("./BudgetController");

function memPersistence(initial) {
  let blob = initial
    ? JSON.parse(JSON.stringify(initial))
    : { budgets: {}, spend: {}, overrides: {} };
  return {
    read: () => blob,
    write: (o) => {
      blob = JSON.parse(JSON.stringify(o));
    },
  };
}

const OPUS = { input: 5, output: 25 }; // USD / 1M tokens

function make(overrides = {}) {
  let nowMs = Date.UTC(2026, 8, 15); // 2026-09 (Sept)
  const audits = [];
  const bc = new BudgetController({
    persistence: memPersistence(),
    getPricing:
      overrides.getPricing || ((p, m) => (m === "opus" ? OPUS : null)),
    clock: () => nowMs,
    audit: (e) => audits.push(e),
    ...(overrides.defaultBudget
      ? { defaultBudget: overrides.defaultBudget }
      : {}),
  });
  return {
    bc,
    audits,
    setNow: (ms) => {
      nowMs = ms;
    },
  };
}

const usage = (i, o) => ({ inputTokens: i, outputTokens: o });

describe("BudgetController.recordUsage — cost", () => {
  it("computes cost from per-model pricing", () => {
    const { bc } = make();
    const r = bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 100_000),
    });
    // 1M in * $5/M + 0.1M out * $25/M = 5 + 2.5
    assert.equal(r.cost, 7.5);
    assert.equal(r.estimated, false);
  });

  it("flags estimated (tokens only) when pricing is unknown", () => {
    const { bc } = make();
    const r = bc.recordUsage({
      botId: "b1",
      providerId: "xai",
      model: "grok-unknown",
      usage: usage(1_000_000, 0),
    });
    assert.equal(r.cost, 0);
    assert.equal(r.estimated, true);
    const spend = bc.getSpend();
    assert.equal(spend["bot:b1"].inputTokens, 1_000_000);
  });

  it("accrues to bot, workspace, and global buckets", () => {
    const { bc } = make();
    bc.recordUsage({
      botId: "b1",
      workspaceId: "w1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    const spend = bc.getSpend();
    assert.equal(spend["bot:b1"].usd, 5);
    assert.equal(spend["workspace:w1"].usd, 5);
    assert.equal(spend["global"].usd, 5);
  });

  it("accumulates across runs in the same month", () => {
    const { bc } = make();
    const u = {
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    };
    bc.recordUsage(u);
    bc.recordUsage(u);
    assert.equal(bc.getSpend()["bot:b1"].usd, 10);
  });
});

describe("BudgetController.status / thresholds", () => {
  it("reports ok / warn (≥80%) / exceeded (≥100%)", () => {
    const { bc } = make();
    bc.setBudget("bot", "b1", 10);
    const u1 = {
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    };
    // $5 → 50% ok
    bc.recordUsage(u1);
    assert.equal(bc.status("b1").overall, "ok");
    // +$3 → $8 = 80% warn
    bc.recordUsage({ ...u1, usage: usage(600_000, 0) });
    assert.equal(bc.status("b1").overall, "warn");
    // +$2 → $10 = 100% exceeded
    bc.recordUsage({ ...u1, usage: usage(400_000, 0) });
    assert.equal(bc.status("b1").overall, "exceeded");
  });

  it("takes the most-restrictive scope (bot exceeded, global ok → exceeded)", () => {
    const { bc } = make();
    bc.setBudget("bot", "b1", 5);
    bc.setBudget("global", null, 1000);
    bc.recordUsage({
      botId: "b1",
      workspaceId: "w1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    const s = bc.status("b1", "w1");
    assert.equal(s.overall, "exceeded");
    assert.ok(s.scopes.find((x) => x.scope === "global").state === "ok");
  });

  it("scopes without a budget are ignored", () => {
    const { bc } = make();
    bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(9_000_000, 0),
    });
    assert.equal(bc.status("b1").overall, "ok"); // no budget set anywhere
    assert.equal(bc.isOverBudget("b1"), false);
  });
});

describe("BudgetController.isOverBudget + override", () => {
  it("is over budget when a budget is exceeded", () => {
    const { bc } = make();
    bc.setBudget("bot", "b1", 5);
    bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(2_000_000, 0),
    });
    assert.equal(bc.isOverBudget("b1"), true);
  });

  it("an audited override lets the bot run despite exceeding", () => {
    const { bc, audits } = make();
    bc.setBudget("bot", "b1", 5);
    bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(2_000_000, 0),
    });
    assert.equal(bc.isOverBudget("b1"), true);
    bc.resumeOverBudget("b1");
    assert.equal(bc.isOverBudget("b1"), false);
    assert.ok(audits.some((a) => a.type === "budget-override"));
  });
});

// A test of a bot never saved (bot-test-run): no bot to charge, but its
// dashboard's and the global limits still count and still hold it.
describe("BudgetController — usage with no bot", () => {
  it("counts toward the dashboard, global and provider totals only", () => {
    const { bc } = make();
    bc.setBudget("global", null, 5);
    bc.recordUsage({
      botId: null,
      workspaceId: "w1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(2_000_000, 0),
    });
    const spend = bc.getSpend();
    assert.ok(spend["workspace:w1"].usd > 0);
    assert.ok(spend.global.usd > 0);
    assert.ok(spend["provider:anthropic"].usd > 0);
    assert.equal(spend["bot:null"], undefined);
    assert.equal(bc.isOverBudget(null, "w1"), true);
    assert.deepEqual(
      bc.status(null, "w1").scopes.map((s) => s.scope),
      ["global"],
    );
  });
});

describe("BudgetController monthly keying", () => {
  it("spend and overrides reset the next month", () => {
    const ctx = make();
    ctx.bc.setBudget("bot", "b1", 5);
    ctx.bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(2_000_000, 0),
    });
    ctx.bc.resumeOverBudget("b1");
    assert.equal(ctx.bc.isOverBudget("b1"), false); // overridden this month

    ctx.setNow(new Date(2026, 9, 1).getTime()); // next month (Oct, local)
    // Fresh month: no spend → not over budget; override doesn't carry over.
    assert.equal(ctx.bc.getSpend()["bot:b1"], undefined);
    assert.equal(ctx.bc.isOverBudget("b1"), false);
    assert.equal(ctx.bc.status("b1").overall, "ok");
  });
});

describe("BudgetController.setBudget/getBudgets", () => {
  it("sets and clears budgets", () => {
    const { bc } = make();
    bc.setBudget("global", null, 200);
    bc.setBudget("bot", "b1", 10);
    // A bot's cap is saved as { amount, period } (DASH-324); a number is a
    // month's. The overall limit stays a number.
    assert.deepEqual(bc.getBudgets(), {
      global: 200,
      "bot:b1": { amount: 10, period: "month" },
    });
    bc.setBudget("bot", "b1", null); // clear
    assert.deepEqual(bc.getBudgets(), { global: 200 });
  });
});

describe("BudgetController — the run cost rule (CRE-012)", () => {
  it("Claude Code runs add plan tokens but no dollars", () => {
    const { bc } = make({ getPricing: () => OPUS });
    const r = bc.recordUsage({
      botId: "b1",
      providerId: "claude-code",
      model: "opus",
      usage: { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 200 },
    });
    assert.equal(r.cost, 0);
    const spend = bc.getSpend();
    const bot = spend["bot:b1"];
    assert.equal(bot.usd, 0);
    assert.equal(bot.planTokens, 1700);
    assert.equal(bot.cacheTokens, 200);
    // Their API price at the time, shown but never counted against budgets.
    assert.ok(bot.planUsd > 0);
    assert.ok(bc.botStatus("b1").spent.planUsd > 0);
  });

  it("API runs price cache reads at 0.1× input", () => {
    const { bc } = make({ getPricing: () => OPUS });
    const r = bc.recordUsage({
      botId: "b2",
      providerId: "anthropic",
      model: "opus",
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000 },
    });
    assert.ok(Math.abs(r.cost - 0.5) < 1e-9);
    assert.equal(bc.getSpend()["bot:b2"].planTokens, undefined);
  });
});

describe("BudgetController.botStatus — the Bots dock (US-019)", () => {
  it("no limits: ok, not over, with its own spend", () => {
    const { bc } = make();
    bc.recordUsage({
      botId: "b1",
      workspaceId: "w1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    const st = bc.botStatus("b1", "w1");
    assert.equal(st.overall, "ok");
    assert.equal(st.over, false);
    assert.equal(st.limit, null);
    assert.equal(st.spent.usd, 5);
    assert.equal(st.spent.tokens, 1_000_000);
  });

  it("over a limit: over, the deciding limit named; kept running clears over", () => {
    const { bc } = make();
    bc.setBudget("bot", "b1", 4);
    bc.setBudget("workspace", "w1", 100);
    bc.recordUsage({
      botId: "b1",
      workspaceId: "w1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    let st = bc.botStatus("b1", "w1");
    assert.equal(st.overall, "exceeded");
    assert.equal(st.over, true);
    assert.equal(st.limit.scope, "bot:b1");
    assert.equal(st.limit.budget, 4);
    bc.resumeOverBudget("b1");
    st = bc.botStatus("b1", "w1");
    assert.equal(st.over, false);
    assert.equal(st.keptRunning, true);
  });

  it("80%: warn, still runs", () => {
    const { bc } = make();
    bc.setBudget("bot", "b1", 6);
    bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    const st = bc.botStatus("b1", null);
    assert.equal(st.overall, "warn");
    assert.equal(st.over, false);
  });
});

describe("BudgetController — spending by AI provider (US-019 AC5)", () => {
  it("each run also counts toward its provider", () => {
    const { bc } = make();
    bc.recordUsage({
      botId: "b1",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    bc.recordUsage({
      botId: "b2",
      providerId: "anthropic",
      model: "opus",
      usage: usage(1_000_000, 0),
    });
    const sp = bc.getSpend();
    assert.equal(sp["provider:anthropic"].usd, 10);
    assert.equal(bc.currentMonth(), "2026-09");
  });
});

describe("BudgetController — the default limit per bot (Settings › AI)", () => {
  const run = (botId) => ({
    botId,
    providerId: "anthropic",
    model: "opus",
    usage: usage(2_000_000, 0), // $10
  });

  it("a bot without its own limit gets the default and stops at it", () => {
    const { bc } = make({ defaultBudget: (id) => (id === "b1" ? 10 : null) });
    bc.recordUsage(run("b1"));
    const st = bc.status("b1");
    assert.equal(st.overall, "exceeded");
    assert.equal(st.scopes[0].budget, 10);
    assert.equal(st.scopes[0].fromDefault, true);
    assert.equal(bc.isOverBudget("b1"), true);
    // One the default doesn't cover (a lead): no limit.
    bc.recordUsage(run("lead"));
    assert.equal(bc.status("lead").overall, "ok");
  });

  it("the bot's own limit wins over the default", () => {
    const { bc } = make({ defaultBudget: () => 10 });
    bc.setBudget("bot", "b1", 50);
    bc.recordUsage(run("b1"));
    const st = bc.status("b1");
    assert.equal(st.overall, "ok");
    assert.equal(st.scopes[0].budget, 50);
    assert.equal(st.scopes[0].fromDefault, undefined);
  });
});

// ---- DASH-324: caps a day, a week or a month ------------------------------

const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
// $1 of Opus input.
const DOLLAR = usage(200_000, 0);

function spend(ctx, botId, times = 1, workspaceId) {
  for (let i = 0; i < times; i++) {
    ctx.bc.recordUsage({
      botId,
      workspaceId,
      providerId: "anthropic",
      model: "opus",
      usage: DOLLAR,
    });
  }
}

describe("BudgetController — reading caps saved before (DASH-324)", () => {
  it("a bare number (DASH-313's $5 / $20, the old field) is a month's cap", () => {
    for (const old of [5, 20, 12.5]) {
      const bc = new BudgetController({
        persistence: memPersistence({
          budgets: { "bot:b1": old },
          spend: { [new Date(local(2026, 12, 10)).getFullYear() + "-12"]: {} },
          overrides: {},
        }),
        clock: () => local(2026, 12, 10),
      });
      assert.deepEqual(bc.getCaps(), {
        "bot:b1": { amount: old, period: "month" },
      });
      const st = bc.status("b1");
      assert.equal(st.scopes[0].budget, old);
      assert.equal(st.scopes[0].period, "month");
      // Not rewritten by reading.
      assert.equal(bc.getBudgets()["bot:b1"], old);
    }
  });

  it("an old store (no days, month spend only) still enforces its monthly cap", () => {
    const bc = new BudgetController({
      persistence: memPersistence({
        budgets: { "bot:b1": 5 },
        spend: { "2026-12": { "bot:b1": { usd: 6 } } },
        overrides: {},
      }),
      clock: () => local(2026, 12, 10),
    });
    assert.equal(bc.isOverBudget("b1"), true);
    assert.equal(bc.botStatus("b1").limit.period, "month");
  });

  it("a month's override saved before still keeps the bot running", () => {
    const bc = new BudgetController({
      persistence: memPersistence({
        budgets: { "bot:b1": 5 },
        spend: { "2026-12": { "bot:b1": { usd: 6 } } },
        overrides: { "2026-12": { b1: true } },
      }),
      clock: () => local(2026, 12, 10),
    });
    assert.equal(bc.isOverBudget("b1"), false);
    assert.equal(bc.botStatus("b1").keptRunning, true);
  });

  it("setBudget takes { amount, period } and rounds to cents", () => {
    const { bc, audits } = make();
    bc.setBudget("bot", "b1", { amount: 7.499, period: "week" });
    assert.deepEqual(bc.getBudgets()["bot:b1"], {
      amount: 7.5,
      period: "week",
    });
    assert.deepEqual(audits.pop(), {
      type: "budget-set",
      scope: "bot:b1",
      monthlyUsd: 7.5,
      period: "week",
    });
    bc.setBudget("bot", "b1", { amount: 0, period: "day" }); // not a cap
    assert.equal(bc.getBudgets()["bot:b1"], undefined);
  });
});

describe("BudgetController — enforcing a cap per period (DASH-324)", () => {
  function at(ms) {
    let now = ms;
    const bc = new BudgetController({
      persistence: memPersistence(),
      getPricing: (p, m) => (m === "opus" ? OPUS : null),
      clock: () => now,
    });
    return {
      bc,
      setNow: (n) => {
        now = n;
      },
    };
  }

  it("day: under the cap runs, at it stops; the next day runs again", () => {
    const ctx = at(local(2026, 12, 10, 9)); // Thursday
    ctx.bc.setBudget("bot", "b1", { amount: 3, period: "day" });
    spend(ctx, "b1", 2);
    assert.equal(ctx.bc.isOverBudget("b1"), false); // $2 of $3
    assert.equal(ctx.bc.status("b1").scopes[0].spent, 2);
    spend(ctx, "b1", 1);
    assert.equal(ctx.bc.isOverBudget("b1"), true); // $3 of $3
    assert.match(
      ctx.bc.overDetail("b1"),
      /its \$3\.00 a day cap; \$3\.00 spent today/,
    );
    ctx.setNow(local(2026, 12, 10, 23));
    assert.equal(ctx.bc.isOverBudget("b1"), true); // still today
    ctx.setNow(local(2026, 12, 11, 0)); // local midnight
    assert.equal(ctx.bc.isOverBudget("b1"), false);
    assert.equal(ctx.bc.status("b1").scopes[0].spent, 0);
  });

  it("week: counts Monday to Sunday, across a month's end", () => {
    // Mon 2026-11-30 … Sun 2026-12-06.
    const ctx = at(local(2026, 11, 30, 10));
    ctx.bc.setBudget("bot", "b1", { amount: 3, period: "week" });
    spend(ctx, "b1", 2); // Monday, November
    ctx.setNow(local(2026, 12, 2)); // Wednesday, December
    assert.equal(ctx.bc.isOverBudget("b1"), false); // $2 of $3
    spend(ctx, "b1", 1);
    assert.equal(ctx.bc.isOverBudget("b1"), true); // $3 this week
    ctx.setNow(local(2026, 12, 6, 23)); // Sunday night
    assert.equal(ctx.bc.isOverBudget("b1"), true);
    ctx.setNow(local(2026, 12, 7, 0)); // Monday: a new week
    assert.equal(ctx.bc.isOverBudget("b1"), false);
    // The month bucket is December's only ($1), for the Spending view.
    assert.equal(ctx.bc.getSpend()["bot:b1"].usd, 1);
  });

  it("month: the calendar month in local time", () => {
    const ctx = at(local(2026, 12, 31, 22));
    ctx.bc.setBudget("bot", "b1", { amount: 2, period: "month" });
    spend(ctx, "b1", 1);
    assert.equal(ctx.bc.isOverBudget("b1"), false);
    spend(ctx, "b1", 1);
    assert.equal(ctx.bc.isOverBudget("b1"), true);
    assert.match(
      ctx.bc.overDetail("b1"),
      /a month cap; \$2\.00 spent this month/,
    );
    ctx.setNow(local(2027, 1, 1, 0));
    assert.equal(ctx.bc.isOverBudget("b1"), false);
  });

  it("Keep running lasts for the cap's period: today for a day cap", () => {
    const ctx = at(local(2026, 12, 10));
    ctx.bc.setBudget("bot", "b1", { amount: 1, period: "day" });
    spend(ctx, "b1", 1);
    assert.equal(ctx.bc.isOverBudget("b1"), true);
    ctx.bc.resumeOverBudget("b1");
    assert.equal(ctx.bc.isOverBudget("b1"), false);
    assert.equal(ctx.bc.botStatus("b1").keptRunning, true);
    ctx.setNow(local(2026, 12, 11));
    spend(ctx, "b1", 1);
    // A new day: over again, the override was for yesterday.
    assert.equal(ctx.bc.isOverBudget("b1"), true);
  });

  it("a workflow's monthly limit still applies next to a bot's day cap", () => {
    const ctx = at(local(2026, 12, 10));
    ctx.bc.setBudget("bot", "b1", { amount: 100, period: "day" });
    // A team's budget is its workflow's (John 2026-12-16).
    ctx.bc.setBudget("workspace", "w1", 2);
    assert.equal(ctx.bc.getBudgets()["workflow:w1/main"], 2); // still a number
    assert.equal(ctx.bc.getBudgets()["workspace:w1"], undefined);
    spend(ctx, "b1", 2, "w1");
    assert.equal(ctx.bc.isOverBudget("b1", "w1"), true);
    assert.match(
      ctx.bc.overDetail("b1", "w1"),
      /the workflow's \$2\.00 a month cap/,
    );
  });

  it("moves a saved team budget and its spend onto the team's workflow (John 2026-12-16)", () => {
    const ctx = at(local(2026, 12, 10));
    const d = ctx.bc._load();
    d.budgets["workspace:w1"] = 5;
    d.spend["2026-12"] = { "workspace:w1": { usd: 4 } };
    d.days["2026-12-10"] = { "workspace:w1": { usd: 4 } };
    ctx.bc._save(d);
    const b = ctx.bc.getBudgets();
    assert.equal(b["workflow:w1/main"], 5);
    assert.equal(b["workspace:w1"], undefined);
    spend(ctx, "b1", 1, "w1");
    // $4 before plus $1 now: the workflow's $5 is used up.
    assert.equal(ctx.bc.isOverBudget("b1", "w1"), true);
    const st = ctx.bc.status("b1", "w1");
    assert.equal(st.scopes[0].scope, "workflow:w1/main");
    assert.equal(st.scopes[0].spent, 5);
    // Another workflow of the same team has its own budget.
    ctx.bc.setBudget("workflow", "w1/nightly", 50);
    assert.equal(ctx.bc.getBudgets()["workflow:w1/nightly"], 50);
    assert.equal(ctx.bc.status("b1", "w1", "nightly").overall, "ok");
  });

  it("keeps 40 days of daily spend", () => {
    const ctx = at(local(2026, 10, 1));
    spend(ctx, "b1", 1);
    ctx.setNow(local(2026, 12, 10));
    spend(ctx, "b1", 1);
    const store = ctx.bc._load();
    assert.deepEqual(Object.keys(store.days), ["2026-12-10"]);
  });
});

describe("BudgetController — reasons and the Spending view (DASH-324)", () => {
  it("overReason keeps the words other screens match, then names the cap", () => {
    let now = local(2026, 12, 10);
    const bc = new BudgetController({
      persistence: memPersistence(),
      getPricing: () => OPUS,
      clock: () => now,
    });
    bc.setBudget("bot", "b1", { amount: 1, period: "week" });
    assert.equal(bc.overReason("b1"), null);
    spend({ bc }, "b1", 1);
    assert.equal(
      bc.overReason("b1"),
      "this bot is over its budget (its $1.00 a week cap; $1.00 spent this week)",
    );
    assert.equal(
      bc.heldText({ id: "b1", name: "Coder" }),
      "Coder is over its budget (its $1.00 a week cap; $1.00 spent this week), so it hasn't started.",
    );
  });

  it("getSpend adds periodUsd for day and week caps, and copies the buckets", () => {
    let now = local(2026, 12, 9);
    const bc = new BudgetController({
      persistence: memPersistence(),
      getPricing: () => OPUS,
      clock: () => now,
    });
    bc.setBudget("bot", "d", { amount: 5, period: "day" });
    bc.setBudget("bot", "w", { amount: 5, period: "week" });
    bc.setBudget("bot", "m", 5);
    bc.setBudget("bot", "idle", { amount: 5, period: "day" });
    spend({ bc }, "d", 2);
    spend({ bc }, "w", 2);
    spend({ bc }, "m", 2);
    now = local(2026, 12, 10);
    spend({ bc }, "d", 1);
    spend({ bc }, "w", 1);
    const s = bc.getSpend();
    assert.equal(s["bot:d"].usd, 3);
    assert.equal(s["bot:d"].periodUsd, 1); // today
    assert.equal(s["bot:w"].periodUsd, 3); // this week
    assert.equal(s["bot:m"].periodUsd, undefined); // a month: usd is it
    assert.equal(s["bot:idle"].periodUsd, 0);
    s["bot:d"].usd = 999;
    assert.equal(bc.getSpend()["bot:d"].usd, 3);
  });

  it("Keep running covers this month too (a dashboard's monthly limit)", () => {
    let now = local(2026, 12, 10);
    const bc = new BudgetController({
      persistence: memPersistence(),
      getPricing: () => OPUS,
      clock: () => now,
    });
    bc.setBudget("bot", "b1", { amount: 1, period: "day" });
    bc.setBudget("workspace", "w1", 1);
    spend({ bc }, "b1", 1, "w1");
    assert.equal(bc.isOverBudget("b1", "w1"), true);
    bc.resumeOverBudget("b1");
    assert.equal(bc.isOverBudget("b1", "w1"), false);
  });
});
