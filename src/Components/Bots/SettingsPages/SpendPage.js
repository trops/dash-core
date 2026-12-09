import React from "react";
import {
  Button3,
  ButtonIcon3,
  Field,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { useRecentRuns } from "../BotSpending";
import { useSpending } from "../useSpending";
import { money } from "../spendingText";

const DAY = 24 * 60 * 60 * 1000;
// The board's caps: none, $5 or $20 a month (DASH-313).
export const CAPS = [null, 5, 20];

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

/** What the cap means, under its buttons. */
export function capHint(name, row) {
  const budget = row && typeof row.budget === "number" ? row.budget : null;
  if (budget === null) return `${name} can spend without a limit.`;
  const used =
    budget > 0 ? Math.round(((Number(row.usd) || 0) / budget) * 100) : 0;
  return `At the cap, ${name} pauses and its jobs wait in your Inbox. About ${used}% used this month.`;
}

/**
 * Spending (the Bot settings board, DASH-313): the last 7 days, then a
 * monthly cap — No cap, $5 or $20 a month. A cap set elsewhere to another
 * amount shows as its own button. Saved on its own (not with the footer's
 * Save), as the budget always was. Over the cap: Keep running this month.
 */
export const SpendPage = ({ bot }) => {
  const t = useDashTokens();
  const status = useStatusTokens();
  const runs = useRecentRuns(bot.id);
  const { summary, setBudget, keepRunning } = useSpending();
  const row = ((summary && summary.bots) || []).find((b) => b.id === bot.id);
  const budget = row && typeof row.budget === "number" ? row.budget : null;
  const caps = CAPS.includes(budget) ? CAPS : [...CAPS, budget];
  const name = bot.name || "This bot";
  return (
    <div className="flex flex-col gap-3" data-testid="bot-spending">
      <Field
        label="Last 7 days"
        hint={runs === null ? "Loading…" : weekLine(runs)}
        testId="bot-spend-week"
      />
      <Field
        label="Spending cap"
        hint={capHint(name, row)}
        hintBelow
        testId="bot-budget"
      >
        <div className="flex flex-row flex-wrap gap-2">
          {caps.map((c) => (
            <ButtonIcon3
              key={String(c)}
              size="sm"
              shape="square"
              className="font-medium"
              text={c === null ? "No cap" : `$${c} a month`}
              selected={budget === c}
              ariaPressed={budget === c}
              onClick={() => setBudget("bot", bot.id, c)}
            />
          ))}
        </div>
      </Field>
      {row && row.over ? (
        <div
          className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm ${status.warning.bg} ${status.warning.border}`}
          data-testid="bot-budget-over"
        >
          <span className={status.warning.text}>
            {`Over its cap: ${name} won't run until you raise it or keep it running this month.`}
          </span>
          <div>
            <Button3
              title="Keep running this month"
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
