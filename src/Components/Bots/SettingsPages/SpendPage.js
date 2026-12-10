import React, { useEffect, useState } from "react";
import {
  Button3,
  ButtonIcon3,
  Field,
  InputText,
  SelectInput,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { useRecentRuns } from "../BotSpending";
import { useSpending } from "../useSpending";
import { money } from "../spendingText";
import { SELECT_PAD } from "./parts";

const DAY = 24 * 60 * 60 * 1000;
// A cap is an amount a day, a week (from Monday) or a month (DASH-324).
export const PERIODS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
const PERIOD_WORD = { day: "a day", week: "a week", month: "a month" };
const PERIOD_NOW = { day: "today", week: "this week", month: "this month" };
// What "A cap" starts at: the old first preset.
export const FIRST_CAP = { amount: 5, period: "month" };

const cents = (usd) =>
  usd >= 1 ? money(usd) : `${Math.max(1, Math.round(usd * 100))}¢`;

/**
 * The last 7 days of a bot's runs, in the board's words: "About 2¢ a run ·
 * 41 runs · $0.84 in all". Runs a Claude plan covers cost nothing in
 * dollars, so they say so. Pure.
 * @param {object[]} runs  bots.getRuns rows ({ startedAt, cost })
 * @param {number} now
 */
export function weekLine(runs, now = Date.now()) {
  const week = (runs || []).filter((r) => {
    const at = Date.parse((r && r.startedAt) || "");
    return at && now - at <= 7 * DAY;
  });
  if (!week.length) return "No runs in the last 7 days.";
  const n = `${week.length} run${week.length === 1 ? "" : "s"}`;
  const paid = week.filter(
    (r) => r.cost && !r.cost.includedInPlan && typeof r.cost.usd === "number",
  );
  const usd = paid.reduce((a, r) => a + r.cost.usd, 0);
  if (!paid.length) return `${n} · covered by your Claude plan`;
  return `About ${cents(usd / paid.length)} a run · ${n} · ${money(usd)} in all`;
}

const AMOUNT = /^(\d+(\.\d*)?|\.\d+)$/;

/** A positive dollar amount, cents allowed ("5", "2.50", "$7.5"), or null. */
export function parseAmount(text) {
  const raw = text === null || text === undefined ? "" : String(text);
  const t = raw.trim().replace(/^\$/, "");
  if (!AMOUNT.test(t)) return null;
  const amount = Math.round(Number(t) * 100) / 100;
  return amount > 0 ? amount : null;
}

/** "5" / "2.50" — an amount as the field shows it. */
export function amountText(amount) {
  if (typeof amount !== "number") return "";
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

/** The bot's cap from its Spending row ({ budget, period }), or null. */
export function capOf(row) {
  if (!row || typeof row.budget !== "number" || !(row.budget > 0)) return null;
  return {
    amount: row.budget,
    period: PERIOD_WORD[row.period] ? row.period : "month",
  };
}

/** "$5 a day", "$7.50 a week", "$20 a month"; "No cap". */
export function capText(cap) {
  if (!cap) return "No cap";
  return `$${amountText(cap.amount)} ${PERIOD_WORD[cap.period] || "a month"}`;
}

/** What the cap means, under its buttons. */
export function capHint(name, row) {
  const cap = capOf(row);
  if (!cap) return `${name} can spend without a limit.`;
  const spent =
    typeof row.periodUsd === "number" ? row.periodUsd : Number(row.usd) || 0;
  const used = Math.round((spent / cap.amount) * 100);
  return `At the cap, ${name} pauses and its jobs wait in your Inbox. About ${used}% used ${PERIOD_NOW[cap.period]}.`;
}

/**
 * Spending (the Bot settings board, DASH-313): the last 7 days, then the
 * spending cap — No cap, or a cap: an amount in dollars a Day, Week or
 * Month (DASH-324). Saved on its own (not with the footer's Save), as the
 * budget always was: choosing a cap, its period, and its amount (on Enter or
 * on leaving the field). Over the cap: Keep running today / this week /
 * this month.
 */
export const SpendPage = ({ bot }) => {
  const t = useDashTokens();
  const status = useStatusTokens();
  const runs = useRecentRuns(bot.id);
  const { summary, setBudget, keepRunning } = useSpending();
  const row = ((summary && summary.bots) || []).find((b) => b.id === bot.id);
  const cap = capOf(row);
  const name = bot.name || "This bot";
  // The amount as typed; back to the saved one whenever that changes.
  const savedAmount = cap ? cap.amount : null;
  const [draft, setDraft] = useState(amountText(savedAmount));
  useEffect(() => {
    setDraft(amountText(savedAmount));
  }, [savedAmount]);
  const typed = parseAmount(draft);
  const bad = cap !== null && typed === null;
  const now = PERIOD_NOW[(cap && cap.period) || "month"];

  const save = (next) => setBudget("bot", bot.id, next);
  const saveAmount = () => {
    if (!cap || typed === null || typed === cap.amount) return;
    save({ amount: typed, period: cap.period });
  };
  const savePeriod = (period) => {
    if (!cap || !PERIOD_WORD[period] || period === cap.period) return;
    save({ amount: typed === null ? cap.amount : typed, period });
  };

  return (
    <div className="flex flex-col gap-3" data-testid="bot-spending">
      <Field
        label="Last 7 days"
        hint={runs === null ? "Loading…" : weekLine(runs)}
        testId="bot-spend-week"
      />
      <Field
        label="Spending cap"
        hint={
          bad
            ? "Enter an amount in dollars, like 5 or 2.50."
            : capHint(name, row)
        }
        hintBelow
        testId="bot-budget"
      >
        <div className="flex flex-col gap-2">
          <div className="flex flex-row flex-wrap gap-2">
            <ButtonIcon3
              size="sm"
              shape="square"
              className="font-medium"
              text="No cap"
              selected={cap === null}
              ariaPressed={cap === null}
              onClick={() => (cap ? save(null) : null)}
            />
            <ButtonIcon3
              size="sm"
              shape="square"
              className="font-medium"
              text={cap ? capText(cap) : "A cap"}
              selected={cap !== null}
              ariaPressed={cap !== null}
              onClick={() => (cap ? null : save(FIRST_CAP))}
            />
          </div>
          {cap ? (
            <div
              className="flex flex-row flex-wrap items-center gap-2"
              data-testid="bot-budget-cap"
            >
              <span className={`text-sm ${t.muted}`}>$</span>
              <div className="w-28">
                <InputText
                  ariaLabel="Cap amount"
                  height="h-9"
                  inputClassName="text-sm"
                  value={draft}
                  onChange={setDraft}
                  onBlur={saveAmount}
                  onKeyDown={(e) => {
                    if (e && e.key === "Enter") saveAmount();
                  }}
                  inputMode="decimal"
                  aria-invalid={bad ? "true" : undefined}
                />
              </div>
              <span className={`text-sm ${t.muted}`}>a</span>
              <div className="w-32">
                <SelectInput
                  padding={SELECT_PAD}
                  ariaLabel="Cap period"
                  placeholder=""
                  value={cap.period}
                  onChange={savePeriod}
                  options={PERIODS}
                />
              </div>
            </div>
          ) : null}
        </div>
      </Field>
      {row && row.over ? (
        <div
          className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm ${status.warning.bg} ${status.warning.border}`}
          data-testid="bot-budget-over"
        >
          <span className={status.warning.text}>
            {`Over its cap: ${name} won't run until you raise it or keep it running ${now}.`}
          </span>
          <div>
            <Button3
              title={`Keep running ${now}`}
              size="sm"
              onClick={() => keepRunning(bot.id)}
            />
          </div>
        </div>
      ) : null}
      <span className={`text-sm ${t.muted}`}>
        Runs on Claude Code are covered by your Claude plan, so they count as
        tokens, not dollars.
      </span>
    </div>
  );
};

export default SpendPage;
