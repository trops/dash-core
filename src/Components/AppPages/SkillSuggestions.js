import React, { useCallback, useEffect, useState } from "react";
import { Button3, SectionLabel, StatusBadge } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

const api = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.skills) ||
  null;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "about 38k tokens and 11 minutes" */
export function costText(p) {
  const k =
    p.extraTokens >= 1000
      ? `${Math.round(p.extraTokens / 1000)}k`
      : String(p.extraTokens);
  const min = Math.round((p.extraSeconds || 0) / 60);
  return `${plural(p.extraRuns, "extra run")}, about ${k} tokens${min ? ` and ${min} min` : ""}`;
}

/** What Create is asked for a suggestion: the evidence, and the choice of fix. */
export function suggestionRequest(p) {
  const reasons = (p.reasons || []).map((r) => `- ${r}`).join("\n");
  return [
    `My bot "${p.botName}" keeps failing its "${p.check}" check and then fixing it: ${p.hit} of its last ${p.episodes} jobs. What the check said:`,
    reasons,
    `Make a skill that teaches it to pass "${p.check}" the first time, and give it to ${p.botName}. Read the bot first (read_bot).`,
    "If a skill isn't the right fix — code could do it every time (a setup step or a check), a setting is wrong, or its instructions cause it — say so and suggest that instead.",
  ].join("\n");
}

/** "3/9 → 0/4 first tries failed it" */
const outcomeText = (o) =>
  `${o.before.firstTryFails}/${o.before.episodes} → ${o.after.firstTryFails}/${o.after.episodes} first tries failed it`;

const tokenChange = (o) => {
  if (!o.before.tokensPerEpisode || !o.after.episodes) return null;
  const pct = Math.round(
    ((o.after.tokensPerEpisode - o.before.tokensPerEpisode) /
      o.before.tokensPerEpisode) *
      100,
  );
  return `${pct > 0 ? "+" : ""}${pct}% tokens per job`;
};

/**
 * Suggested skills (bot-skills PRD, DASH-273): bots that keep failing the
 * same check and fixing it, with what it cost; Make a skill with AI opens
 * Create with the evidence; and, for ones you added a skill for, whether
 * first tries started passing.
 */
export const SkillSuggestions = ({ onCount = null }) => {
  const { muted, hairline } = useConfigTokens();
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    const a = api();
    if (!a) return;
    const d = (await a.suggestions()) || { open: [], added: [] };
    setData(d);
    if (onCount) onCount(d.open.length);
  }, [onCount]);
  useEffect(() => {
    load();
  }, [load]);
  if (!data) return <span className={`text-sm ${muted}`}>Looking…</span>;
  const act = async (p, action) => {
    await api().actOnSuggestion(p.key, action);
    if (action === "start") {
      window.dispatchEvent(
        new CustomEvent("dash:open-workspace", {
          detail: {
            key: "role:dashlead",
            making: { kind: "skill", from: "skills" },
            // In its reply box, for you to read and send.
            draft: suggestionRequest(p),
          },
        }),
      );
    }
    load();
  };
  return (
    <div className="flex flex-col gap-4" data-testid="skill-suggestions">
      <span className={`text-sm ${muted}`}>
        Bots that keep failing the same check, then fixing it on a later try. A
        skill that teaches the fix saves those tries.
      </span>
      {!data.open.length ? (
        <span className={`text-sm ${muted}`} data-testid="suggestions-none">
          No bot keeps failing the same check right now.
        </span>
      ) : null}
      {data.open.map((p) => (
        <div
          key={p.key}
          className={`flex flex-col gap-2 rounded-lg border p-3 ${hairline}`}
        >
          <span className="flex flex-row flex-wrap items-center gap-2">
            <span className="text-sm font-medium">
              {p.botName} failed “{p.check}” in {p.hit} of its last{" "}
              {plural(p.episodes, "job")}, then fixed it
            </span>
            {p.started ? (
              <StatusBadge state="neutral" label="You started a skill" />
            ) : null}
          </span>
          <span className={`text-xs ${muted}`}>
            Those tries cost {costText(p)}.
          </span>
          <ul className={`text-xs list-disc pl-5 ${muted}`}>
            {p.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <span className="flex flex-row gap-2">
            <Button3
              title="Make a skill with AI"
              size="sm"
              onClick={() => act(p, "start")}
            />
            <Button3
              title="Dismiss"
              size="sm"
              onClick={() => act(p, "dismiss")}
            />
          </span>
        </div>
      ))}
      {data.added.length ? (
        <div className="flex flex-col gap-2" data-testid="suggestions-added">
          <SectionLabel text="Did it help?" />
          {data.added.map((a) => {
            const tc = tokenChange(a.outcome);
            return (
              <div
                key={a.key}
                className={`flex flex-col gap-1 rounded-lg border p-3 ${hairline}`}
              >
                <span className="text-sm font-medium">
                  {a.skills.join(", ")} for {a.botName} — “{a.check}”
                </span>
                <span className={`text-xs ${muted}`}>
                  {a.outcome.after.episodes
                    ? `${outcomeText(a.outcome)}${tc ? ` · ${tc}` : ""}`
                    : "No jobs since it was added yet."}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

export default SkillSuggestions;
