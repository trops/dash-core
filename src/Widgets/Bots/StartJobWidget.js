import React, { useEffect, useMemo, useState } from "react";
import {
  Button,
  InputText,
  Panel,
  SelectInput,
  useStatusTokens,
} from "@trops/dash-react";
import { Widget } from "../../Widget";
import { useTeamBots } from "../../Components/Bots/useTeamBots";
import { useJobs } from "../../hooks/useJobs";
import { entryBot, teamCantStart } from "../../Components/Bots/teamRun";
import { jobNumberText, startedJob } from "../../Components/Jobs/jobText";
import { WidgetHead, botsApi, useWidgetTokens } from "./dashWidgetParts";
import { useScheduleOnly } from "../../hooks/useScheduleOnly";

/**
 * The bots a job can start with: the team's first bot in work order, then
 * the others, then its lead. [{ id, name }]
 */
export function startChoices(team) {
  const members = ((team && team.members) || []).filter(Boolean);
  const first = entryBot(members);
  const rest = members.filter((b) => !first || b.id !== first.id);
  const lead = team && team.lead ? [team.lead] : [];
  return [...(first ? [first] : []), ...rest, ...lead].map((b) => ({
    id: b.id,
    name: b.name,
  }));
}

// The job a Start set going (jobText.js; the lead's job card uses it too).
export { startedJob };

/**
 * StartJobContent — Start a job (DASH-314, the DashWidgets board): what to
 * do, which bot starts it (the team's first bot in work order by default),
 * and Start. It starts the way the team strip's Run now does (the team's
 * setup must let it), with the task as the bot's prompt; the job it made
 * is named once Dash has it ("Started job #14").
 */
export const StartJobContent = ({ dashboardId, team }) => {
  const { muted } = useWidgetTokens();
  const status = useStatusTokens();
  const choices = useMemo(() => startChoices(team), [team]);
  const [task, setTask] = useState("");
  const [botId, setBotId] = useState("");
  const [note, setNote] = useState(null);
  const [since, setSince] = useState(null);
  const [busy, setBusy] = useState(false);
  const { jobs } = useJobs(dashboardId ?? null, {
    limit: 5,
    skip: dashboardId == null || !since,
  });
  const job = startedJob(jobs, since);
  // Only its schedule starts it (DASH-321): Start shows disabled, saying so.
  const scheduleOnly = useScheduleOnly(dashboardId ?? null);

  useEffect(() => {
    if (!botId && choices.length) setBotId(choices[0].id);
  }, [botId, choices]);

  const start = async () => {
    const api = botsApi();
    const text = task.trim();
    if (!api || !api.run || !text || !botId) return;
    setBusy(true);
    const cant = await teamCantStart(dashboardId, (team && team.bots) || []);
    if (cant.text) {
      setBusy(false);
      setNote({ ok: false, text: cant.text });
      return;
    }
    setSince(Date.now());
    setNote({ ok: true, text: "Started" });
    setBusy(false);
    try {
      const res = await api.run(botId, text);
      if (res && (res.skipped || res.status === "failed")) {
        setNote({
          ok: false,
          text: res.reason || res.error || "It didn't start.",
        });
      }
    } catch (e) {
      setNote({ ok: false, text: (e && e.message) || "It didn't start." });
    }
  };

  const shown =
    note && note.ok && job
      ? `Started job ${jobNumberText(job)}`
      : note?.text || scheduleOnly;
  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      <WidgetHead title="Start a job" />
      <label className={`text-xs ${muted}`} htmlFor={`sj-${dashboardId}`}>
        Task
      </label>
      <InputText
        id={`sj-${dashboardId}`}
        name="task"
        value={task}
        onChange={(e) => setTask(e && e.target ? e.target.value : e)}
        placeholder="What should the team do?"
      />
      <div className="flex flex-row items-center gap-2">
        <div className="flex-1 min-w-0">
          <SelectInput
            ariaLabel="Start with"
            value={botId}
            options={choices.map((b) => ({
              value: b.id,
              label: `Start with ${b.name}`,
            }))}
            onChange={(v) => setBotId(v && v.target ? v.target.value : v)}
          />
        </div>
        <Button
          title="Start"
          onClick={start}
          disabled={!!scheduleOnly || busy || !task.trim() || !botId}
        />
      </div>
      {shown ? (
        <span
          role="status"
          className={`text-xs ${note && note.ok ? status.success.text || "" : muted}`}
        >
          {shown}
        </span>
      ) : null}
    </div>
  );
};

/** The widget: start a job on this dashboard's team. */
export const StartJobWidget = (props) => {
  const team = useTeamBots(props.dashboardId ?? null);
  return (
    <Widget {...props} width="w-full" height="h-full">
      <Panel>
        <StartJobContent dashboardId={props.dashboardId} team={team} />
      </Panel>
    </Widget>
  );
};

export default StartJobWidget;
