/**
 * BudgetController.js
 *
 * Per-run cost capture and spend limits for bots (PRD US-019 / FR-017).
 * Records each run's token usage as a dollar cost (from the provider registry's
 * per-model pricing), accrues it to bot / workspace / global monthly buckets
 * (and daily ones, for day and week caps), and reports status: ok, warn
 * (≥80%), or exceeded (≥100%). A bot that has exceeded any applicable budget
 * is over-budget and should auto-pause; the user may explicitly (and audibly)
 * override to keep it running for the rest of that cap's period.
 *
 * A limit is { amount, period } — dollars a "day", "week" (from Monday) or
 * "month", in local time (DASH-324, budgetPeriod.js). Limits saved as a bare
 * number are that amount a month.
 *
 * Portable (NFR-006): persistence, pricing lookup, clock, and audit sink are
 * injected. No Electron.
 *
 *   new BudgetController({ persistence, getPricing, clock?, audit? })
 *     persistence: { read(): object, write(obj): void }
 *       // { budgets, spend, days, overrides }
 *       //   budgets:   scopeKey → number (a month) | { amount, period }
 *       //   spend:     "YYYY-MM" → scopeKey → bucket (local month)
 *       //   days:      "YYYY-MM-DD" → scopeKey → { usd } (local day; the
 *       //              last DAYS_KEPT days, for day and week caps)
 *       //   overrides: period key ("YYYY-MM", "w:YYYY-MM-DD",
 *       //              "d:YYYY-MM-DD") → botId → true
 *     getPricing:  (providerId, model) => { input, output } | null   // USD per 1M tokens
 *     clock:       () => number (epoch ms)
 *     audit:       (entry) => void
 *     defaultBudget: (botId) => number|null   // a bot's monthly limit when it
 *                                             // has none
 *     onNewDay:  () => void   // called once when the local day changes
 *                             // (checked every few minutes), so bots held by
 *                             // a day or week cap can run again
 */
"use strict";

const { runCost, normalizeUsage } = require("./runCost");
const {
  PERIODS,
  readBudget,
  dayKey,
  monthKey,
  periodWindow,
} = require("./budgetPeriod");

const WARN_AT = 0.8;
// Daily buckets older than this are dropped (a week needs 7, a month 31).
const DAYS_KEPT = 40;
const NEW_DAY_CHECK_MS = 5 * 60 * 1000;

// A team's workflow (John 2026-12-16: the budget is the workflow's, so a
// team with several workflows gets one each). Today every team has one,
// "main"; `id` is "<workspaceId>" or "<workspaceId>/<workflow>".
const MAIN_WORKFLOW = "main";
const workflowId = (id) =>
  String(id).includes("/") ? String(id) : `${id}/${MAIN_WORKFLOW}`;

function scopeKey(scope, id) {
  if (scope === "global") return "global";
  if (scope === "workspace") return `workspace:${id}`;
  if (scope === "workflow") return `workflow:${workflowId(id)}`;
  if (scope === "bot") return `bot:${id}`;
  throw new Error(`BudgetController: unknown scope "${scope}"`);
}

function stateFor(spent, budget) {
  if (!(budget > 0)) return "ok"; // no limit set
  const pct = spent / budget;
  if (pct >= 1) return "exceeded";
  if (pct >= WARN_AT) return "warn";
  return "ok";
}

const money = (n) => "$" + (Number(n) || 0).toFixed(2);

// Most-restrictive wins.
const RANK = { ok: 0, warn: 1, exceeded: 2 };

const workflowOf = (workspaceId, workflow) =>
  `${workspaceId}/${workflow || MAIN_WORKFLOW}`;

/**
 * A team's budget is its workflow's (John 2026-12-16): a saved
 * "workspace:<id>" limit moves to "workflow:<id>/main", and the team's
 * spend so far is its workflow's (each team has had one workflow), so a
 * workflow bucket starts from it. Idempotent; saved with the next write.
 */
function migrateToWorkflows(d) {
  for (const key of Object.keys(d.budgets)) {
    const m = /^workspace:(.+)$/.exec(key);
    if (!m) continue;
    const to = scopeKey("workflow", m[1]);
    if (!(to in d.budgets)) d.budgets[to] = d.budgets[key];
    delete d.budgets[key];
  }
  for (const buckets of [...Object.values(d.spend), ...Object.values(d.days)]) {
    if (!buckets || typeof buckets !== "object") continue;
    for (const key of Object.keys(buckets)) {
      const m = /^workspace:(.+)$/.exec(key);
      if (!m) continue;
      const to = scopeKey("workflow", m[1]);
      if (!buckets[to]) buckets[to] = { ...buckets[key] };
    }
  }
}

class BudgetController {
  constructor({
    persistence,
    getPricing,
    clock,
    audit,
    defaultBudget,
    onNewDay,
  } = {}) {
    if (!persistence || typeof persistence.read !== "function") {
      throw new Error(
        "BudgetController: persistence with read()/write() is required",
      );
    }
    this._persistence = persistence;
    this._getPricing = getPricing || (() => null);
    this._now = clock || (() => Date.now());
    this._audit = audit || (() => {});
    this._defaultBudget = defaultBudget || (() => null);
    if (typeof onNewDay === "function") this._watchNewDay(onNewDay);
  }

  /** Calls onNewDay once each time the local day changes. */
  _watchNewDay(onNewDay, everyMs = NEW_DAY_CHECK_MS) {
    this._day = this.currentDay();
    this._dayTimer = setInterval(() => this.checkNewDay(onNewDay), everyMs);
    if (typeof this._dayTimer.unref === "function") this._dayTimer.unref();
  }

  /** @returns {boolean} whether the local day changed since the last check */
  checkNewDay(onNewDay) {
    const day = this.currentDay();
    if (day === this._day) return false;
    this._day = day;
    if (onNewDay) onNewDay();
    return true;
  }

  /** Stops the new-day check. */
  stop() {
    if (this._dayTimer) clearInterval(this._dayTimer);
    this._dayTimer = null;
  }

  _load() {
    const d = this._persistence.read() || {};
    if (!d.budgets) d.budgets = {};
    if (!d.spend) d.spend = {};
    if (!d.days) d.days = {};
    if (!d.overrides) d.overrides = {};
    migrateToWorkflows(d);
    return d;
  }

  _save(d) {
    this._persistence.write(d);
  }

  /**
   * Set a scope's limit. @param scope "bot"|"workflow"|"global" ("workspace"
   *   is read as its team's workflow: a team's budget moved there)
   * @param cap  { amount, period } | a number (dollars a month) | null (none)
   *
   * A bot's cap is saved as { amount, period }; a dashboard's or the overall
   * monthly limit stays a number, as it always was.
   */
  setBudget(scope, id, cap) {
    const key = scopeKey(scope === "workspace" ? "workflow" : scope, id);
    const c = readBudget(cap);
    const d = this._load();
    if (!c) delete d.budgets[key];
    else if (scope === "bot" || c.period !== "month") d.budgets[key] = c;
    else d.budgets[key] = c.amount;
    this._save(d);
    this._audit({
      type: "budget-set",
      scope: key,
      monthlyUsd: c ? c.amount : null,
      ...(c ? { period: c.period } : {}),
    });
    return d.budgets[key];
  }

  /** @returns {object} scopeKey → limit as saved (number or { amount, period }) */
  getBudgets() {
    return { ...this._load().budgets };
  }

  /** @returns {object} scopeKey → { amount, period } (every saved shape read) */
  getCaps() {
    const out = {};
    for (const [key, v] of Object.entries(this._load().budgets)) {
      const c = readBudget(v);
      if (c) out[key] = c;
    }
    return out;
  }

  /** A scope's limit as { amount, period }, the bot default included. */
  _capFor(d, key, botId) {
    const own = readBudget(d.budgets[key]);
    if (own) return { cap: own, fromDefault: false };
    if (botId && key === scopeKey("bot", botId)) {
      const def = readBudget(this._defaultBudget(botId));
      if (def) return { cap: def, fromDefault: true };
    }
    return null;
  }

  /**
   * Dollars a scope spent in the period `now` is in. A month is its monthly
   * bucket (all of it, from before daily buckets too); a day or week adds
   * up its daily buckets.
   */
  _spentIn(d, key, period, now = this._now()) {
    if (period === "month") {
      const b = d.spend[monthKey(now)];
      return (b && b[key] && b[key].usd) || 0;
    }
    let usd = 0;
    for (const day of periodWindow(period, now).days) {
      const b = d.days[day];
      usd += (b && b[key] && b[key].usd) || 0;
    }
    return usd;
  }

  /**
   * Dollars each scope spent in the period now is in (DASH-334, the team's
   * "Each bot this period"): the same buckets the caps count. An unknown
   * period is a month.
   * @param {string[]} keys  scope keys ("bot:<id>", "workspace:<id>", …)
   * @param {"day"|"week"|"month"} period
   * @returns {{ period: string, periodKey: string, usd: object }}
   *   usd: scopeKey → dollars
   */
  spentInPeriod(keys = [], period = "month") {
    const p = PERIODS.includes(period) ? period : "month";
    const d = this._load();
    const now = this._now();
    const usd = {};
    for (const key of Array.isArray(keys) ? keys : []) {
      usd[key] = this._spentIn(d, key, p, now);
    }
    return { period: p, periodKey: periodWindow(p, now).key, usd };
  }

  /**
   * Record a run's usage. Accrues cost to the bot/workspace/global buckets for
   * the current month.
   * @returns {{ cost: number, estimated: boolean, status: object }}
   */
  recordUsage({
    botId,
    workspaceId,
    workflow = null,
    providerId,
    model,
    usage,
  } = {}) {
    // One rule with the run record (runCost): API runs in dollars (cache
    // included), Claude Code runs included in the plan ($0 against budgets),
    // unknown prices as tokens only.
    const u = normalizeUsage(usage);
    const inTok = u.inputTokens;
    const outTok = u.outputTokens;
    const cacheTok = u.cacheReadTokens + u.cacheWriteTokens;
    const priced = runCost({
      providerId,
      usage,
      pricing: this._getPricing(providerId, model),
    });
    const cost = priced.usd;
    const estimated = priced.estimated;

    const d = this._load();
    const now = this._now();
    const mk = monthKey(now);
    const dk = dayKey(now);
    if (!d.spend[mk]) d.spend[mk] = {};
    if (!d.days[dk]) d.days[dk] = {};

    // No bot (a test of a bot never saved, bot-test-run): the dashboard,
    // global and provider totals only.
    const keys = [scopeKey("global")];
    if (workspaceId)
      keys.unshift(
        scopeKey("workspace", workspaceId),
        scopeKey("workflow", workflowOf(workspaceId, workflow)),
      );
    if (botId) keys.unshift(scopeKey("bot", botId));
    // Spending by AI provider too (the Spending view; no limits on it).
    if (providerId) keys.push(`provider:${providerId}`);
    for (const key of keys) {
      const bucket = d.spend[mk][key] || {
        usd: 0,
        inputTokens: 0,
        outputTokens: 0,
      };
      bucket.usd += cost;
      bucket.inputTokens += inTok;
      bucket.outputTokens += outTok;
      bucket.cacheTokens = (bucket.cacheTokens || 0) + cacheTok;
      // Tokens from runs a Claude plan covers (no dollars).
      if (priced.includedInPlan) {
        bucket.planTokens =
          (bucket.planTokens || 0) + inTok + outTok + cacheTok;
        // What they'd have cost on the API, at today's price — shown, never
        // counted against a budget.
        if (typeof priced.equivalentUsd === "number") {
          bucket.planUsd = (bucket.planUsd || 0) + priced.equivalentUsd;
        }
      }
      d.spend[mk][key] = bucket;
      // The day's dollars too, for day and week caps.
      const day = d.days[dk][key] || { usd: 0 };
      day.usd += cost;
      d.days[dk][key] = day;
    }
    this._pruneDays(d, now);
    this._save(d);

    this._audit({
      type: "usage",
      botId,
      workspaceId,
      cost,
      estimated,
      inTok,
      outTok,
    });
    return { cost, estimated, status: this.status(botId, workspaceId) };
  }

  /** Drops daily buckets and day/week overrides older than DAYS_KEPT. */
  _pruneDays(d, now) {
    const oldest = dayKey(now - DAYS_KEPT * 24 * 60 * 60 * 1000);
    for (const k of Object.keys(d.days)) if (k < oldest) delete d.days[k];
    for (const k of Object.keys(d.overrides)) {
      const m = /^[dw]:(\d{4}-\d{2}-\d{2})$/.exec(k);
      if (m && m[1] < oldest) delete d.overrides[k];
    }
  }

  /**
   * Budget status for a bot across its applicable scopes. Each scope:
   * { scope, spent, budget (dollars), period, periodKey, pct, state }.
   * @returns {{ scopes: object[], overall: "ok"|"warn"|"exceeded" }}
   */
  status(botId, workspaceId, workflow = null) {
    const d = this._load();
    const now = this._now();
    const applicable = botId ? [scopeKey("bot", botId)] : [];
    if (workspaceId)
      applicable.push(scopeKey("workflow", workflowOf(workspaceId, workflow)));
    applicable.push(scopeKey("global"));

    const scopes = [];
    let overall = "ok";
    for (const key of applicable) {
      // A bot without its own limit gets the default (Settings › AI).
      const found = this._capFor(d, key, botId);
      if (!found) continue; // no limit for this scope
      const { cap, fromDefault } = found;
      const budget = cap.amount;
      const spent = this._spentIn(d, key, cap.period, now);
      const state = stateFor(spent, budget);
      scopes.push({
        scope: key,
        spent,
        budget,
        period: cap.period,
        periodKey: periodWindow(cap.period, now).key,
        pct: spent / budget,
        state,
        ...(fromDefault ? { fromDefault: true } : {}),
      });
      if (RANK[state] > RANK[overall]) overall = state;
    }
    return { scopes, overall };
  }

  /** Exceeded scopes the user hasn't kept the bot running over. */
  _blocking(d, st, botId) {
    return st.scopes.filter(
      (s) =>
        s.state === "exceeded" &&
        !(botId && d.overrides[s.periodKey] && d.overrides[s.periodKey][botId]),
    );
  }

  /**
   * Whether a bot should be paused for budget. True when any applicable budget
   * is exceeded in its period AND the user hasn't kept the bot running over
   * it for that period.
   */
  isOverBudget(botId, workspaceId) {
    const d = this._load();
    return this._blocking(d, this.status(botId, workspaceId), botId).length > 0;
  }

  /**
   * The limit stopping a bot, in words for its job, or "" when none:
   * " (its $5 a day cap; $5.20 spent today)".
   */
  overDetail(botId, workspaceId) {
    const d = this._load();
    const blocking = this._blocking(d, this.status(botId, workspaceId), botId);
    if (!blocking.length) return "";
    const s = blocking.reduce((a, b) => (b.pct > a.pct ? b : a));
    const whose = s.scope.startsWith("workflow:")
      ? "the workflow's"
      : s.scope === "global"
        ? "the overall"
        : "its";
    const now = { day: "today", week: "this week", month: "this month" };
    return ` (${whose} ${money(s.budget)} a ${s.period} cap; ${money(
      s.spent,
    )} spent ${now[s.period]})`;
  }

  /**
   * Why a bot can't start, for its run and job, or null:
   * "this bot is over its budget (its $5.00 a day cap; $5.20 spent today)".
   */
  overReason(botId, workspaceId) {
    if (!this.isOverBudget(botId, workspaceId)) return null;
    return `this bot is over its budget${this.overDetail(botId, workspaceId)}`;
  }

  /** A held bot's job step: "Coder is over its budget (…), so it hasn't started." */
  heldText(bot) {
    const b = bot || {};
    const detail = this.overDetail(b.id, b.workspaceId);
    return `${b.name || "The bot"} is over its budget${detail}, so it hasn't started.`;
  }

  /**
   * Explicit, audited override to keep a budget-exceeded bot running for the
   * rest of each exceeded limit's period (US-019 AC6): today, this week or
   * this month. Cleared automatically when the period ends (overrides are
   * keyed by period).
   */
  resumeOverBudget(botId, workspaceId) {
    const d = this._load();
    const now = this._now();
    const mk = monthKey(now);
    const st = this.status(botId, workspaceId);
    // Every limit over now; none over → this month, as before.
    const keys = [
      ...new Set(
        st.scopes.filter((s) => s.state === "exceeded").map((s) => s.periodKey),
      ),
    ];
    // This month too, for the dashboard's and the overall (monthly) limits.
    if (!keys.includes(mk)) keys.push(mk);
    for (const k of keys) {
      if (!d.overrides[k]) d.overrides[k] = {};
      d.overrides[k][botId] = true;
    }
    this._save(d);
    this._audit({ type: "budget-override", botId, month: mk });
    return true;
  }

  /**
   * One bot's budget picture for the UI (US-019, Bots dock): its status
   * across the limits that apply, whether it's stopped for budget (over and
   * not kept running this month), and its own spend this month.
   * @returns {{ overall: "ok"|"warn"|"exceeded", over: boolean,
   *   keptRunning: boolean, scopes: object[], limit: object|null,
   *   spent: { usd: number, tokens: number, planTokens: number,
   *            planUsd: number } }}  planUsd: plan runs at API prices
   *   limit — the scope that decides (the most used one)
   */
  botStatus(botId, workspaceId) {
    const st = this.status(botId, workspaceId);
    const d = this._load();
    const mk = monthKey(this._now());
    const over = this._blocking(d, st, botId).length > 0;
    const mine = (d.spend[mk] && d.spend[mk][scopeKey("bot", botId)]) || {};
    const limit = st.scopes.length
      ? st.scopes.reduce((a, b) => (b.pct > a.pct ? b : a))
      : null;
    return {
      overall: st.overall,
      over,
      keptRunning: st.overall === "exceeded" && !over,
      scopes: st.scopes,
      limit,
      spent: {
        usd: mine.usd || 0,
        tokens:
          (mine.inputTokens || 0) +
          (mine.outputTokens || 0) +
          (mine.cacheTokens || 0),
        planTokens: mine.planTokens || 0,
        planUsd: mine.planUsd || 0,
      },
    };
  }

  /** "2026-10" — the month spending is counted in now (local time). */
  currentMonth() {
    return monthKey(this._now());
  }

  /** "2026-10-07" — the local day now; a new one can free day/week caps. */
  currentDay() {
    return dayKey(this._now());
  }

  /**
   * Spend buckets for a month (default current). This month's also carry
   * periodUsd for day and week caps: what was spent today / this week.
   * @returns {object}
   */
  getSpend(mk) {
    const d = this._load();
    const now = this._now();
    const month = mk || monthKey(now);
    const out = {};
    for (const [k, b] of Object.entries(d.spend[month] || {}))
      out[k] = { ...b };
    if (month !== monthKey(now)) return out;
    for (const [key, v] of Object.entries(d.budgets)) {
      const cap = readBudget(v);
      if (!cap || cap.period === "month") continue;
      out[key] = {
        ...(out[key] || { usd: 0, inputTokens: 0, outputTokens: 0 }),
        periodUsd: this._spentIn(d, key, cap.period, now),
      };
    }
    return out;
  }
}

module.exports = BudgetController;
module.exports.WARN_AT = WARN_AT;
module.exports.MAIN_WORKFLOW = MAIN_WORKFLOW;
module.exports.scopeKey = scopeKey;
