import React, { useState } from "react";
import { Button2, Card, SelectInput, useDashTokens } from "@trops/dash-react";
import { isOnTeam } from "../teamUtils";
import { SELECT_PAD } from "./parts";
import { cleanIpcError } from "../../../utils/errorUtils";

const list = (v) => (Array.isArray(v) ? v : []);
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const join = (words) =>
  words.length < 3
    ? words.join(" and ")
    : `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;

/** What a lead still has that belongs on a working bot, in words. */
export function leadWorkText(lead) {
  const servers = list(lead && lead.mcpServers);
  const skills = list(lead && lead.skills);
  if (!servers.length && !skills.length) return null;
  const title = join([
    ...(servers.length ? [count(servers.length, "connection")] : []),
    ...(skills.length ? [count(skills.length, "skill")] : []),
  ]);
  const names = join([
    ...servers,
    ...(skills.length
      ? [`the skill${skills.length === 1 ? "" : "s"} ${skills.join(", ")}`]
      : []),
  ]);
  return {
    title: `This lead still has ${title}.`,
    names: `${names[0].toUpperCase()}${names.slice(1)}. Your bots do the work, so give them to one.`,
  };
}

/**
 * The two saves that move a lead's connections (with the tools picked for
 * them) and skills to a bot. The bot keeps what it has; for a connection
 * both have, its own tool choice stays. Saved first, so nothing is lost if
 * the second fails.
 */
export function moveSaves(lead, bot) {
  const has = list(bot.mcpServers);
  const added = list(lead.mcpServers).filter((s) => !has.includes(s));
  const picks = lead.toolSelections || {};
  return [
    {
      id: bot.id,
      mcpServers: [...has, ...added],
      toolSelections: {
        ...(bot.toolSelections || {}),
        ...Object.fromEntries(
          added.filter((s) => picks[s]).map((s) => [s, picks[s]]),
        ),
      },
      skills: [...new Set([...list(bot.skills), ...list(lead.skills)])],
    },
    {
      id: lead.id,
      mcpServers: [],
      toolSelections: {},
      skills: [],
      alwaysSkills: [],
    },
  ];
}

/**
 * A lead from before leads were built in (TEAM-002 AC12): it keeps using
 * its connections and skills until they're moved to one of its bots.
 */
export const MoveLeadWork = ({ lead, bots = [] }) => {
  const t = useDashTokens();
  const team = list(bots).filter(
    (b) =>
      b &&
      b.id !== lead.id &&
      b.role !== "lead" &&
      !b.step &&
      isOnTeam(b, lead.workspaceId),
  );
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const text = leadWorkText(lead);
  if (!text) return null;
  const target = team.find((b) => b.id === picked) || team[0] || null;
  const move = async () => {
    setBusy(true);
    setError(null);
    try {
      // As they are now, not as this window opened.
      const api = window.mainApi.bots;
      const [from, to] = await Promise.all([
        api.get(lead.id),
        api.get(target.id),
      ]);
      for (const save of moveSaves(from || lead, to || target)) {
        const r = await api.save(save);
        if (r && r.error) throw new Error(r.error);
      }
    } catch (e) {
      setError(cleanIpcError(e && e.message) || "They couldn't be moved.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card variant="outline" padding="px-3 py-2.5">
      <div className="flex flex-row items-center gap-4" data-testid="lead-move">
        <div className="flex flex-col gap-1 flex-1 min-w-0 text-sm">
          <span className={`font-semibold ${t.text}`}>{text.title}</span>
          <span className={t.text}>{text.names}</span>
          <span className={t.muted}>
            {error ||
              (target
                ? "The lead keeps using them until you do."
                : "Add a bot to this dashboard first. The lead keeps using them until then.")}
          </span>
        </div>
        {target ? (
          <SelectInput
            padding={SELECT_PAD}
            ariaLabel="Bot to give them to"
            value={target.id}
            onChange={setPicked}
            options={team.map((b) => ({ value: b.id, label: b.name }))}
          />
        ) : null}
        <Button2
          title={busy ? "Moving…" : "Move them"}
          disabled={!target || busy}
          onClick={move}
        />
      </div>
    </Card>
  );
};
