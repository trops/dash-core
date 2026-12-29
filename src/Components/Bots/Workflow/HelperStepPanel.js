import React from "react";
import { Caption, Card, SelectInput, useDashTokens } from "@trops/dash-react";
import { prettyServer } from "../../Settings/details/botDetailOptions";
import { choicesOf, jobOf, jobPatch } from "../helperJobs";
import { SELECT_ROOM } from "../SettingsPages/parts";
import { StepOutcome } from "./StepOutcome";

/** One line: what it is, a note under it, and its control at the right. */
export function Row({ label, note = null, first = false, children }) {
  const t = useDashTokens();
  return (
    <div
      className="flex items-center justify-between gap-3 px-3 py-2.5"
      style={first ? undefined : { borderTop: "1px solid var(--hairline)" }}
    >
      <div className="flex flex-col min-w-0">
        <span className={`text-sm ${t.text}`}>{label}</span>
        {note ? <Caption>{note}</Caption> : null}
      </div>
      <div className="shrink-0" style={{ maxWidth: "60%" }}>
        {children}
      </div>
    </div>
  );
}

const STOP = "stop";
const CARRY_ON = "continue";

/**
 * A helper's step in the details panel (bot-teams TEAM-018 AC36): which of
 * its jobs it does here, that job's choices, what it works with, then
 * On success and On failure. No limits and no checks: it's the same fixed
 * steps every time.
 *
 * @param {object} bot      the step
 * @param {object} helper   the bot whose job it does
 * @param {(patch) => void} onChange  saves some of the step
 * @param {object} outcome  StepOutcome's props
 */
export function HelperStepPanel({ bot, helper, onChange, outcome }) {
  const job = jobOf(bot, helper);
  const failOn = bot.doesJob.ifFails === CARRY_ON ? CARRY_ON : STOP;
  const withNames = (helper.mcpServers || []).map(prettyServer).join(", ");
  return (
    <>
      <Card variant="outline" padding="p-0">
        <Row
          first
          label="What it does here"
          note="One of this bot's jobs. The same every time, no AI"
        >
          <SelectInput
            padding={SELECT_ROOM}
            ariaLabel="What it does here"
            value={job ? job.id : ""}
            placeholder="Pick a job"
            options={helper.jobs.map((j) => ({ value: j.id, label: j.name }))}
            onChange={(id) => onChange(jobPatch(bot, { job: id }))}
          />
        </Row>
        {choicesOf(bot, job).map((c) => (
          <Row key={c.key} label={c.label}>
            <SelectInput
              padding={SELECT_ROOM}
              ariaLabel={c.label}
              value={c.value}
              options={c.options.map((o) => ({ value: o, label: o }))}
              onChange={(v) =>
                onChange(jobPatch(bot, { choice: { [c.key]: v } }))
              }
            />
          </Row>
        ))}
        <Row label="Works with" note="The bot's own connection">
          <Caption>{withNames || "Nothing yet"}</Caption>
        </Row>
      </Card>
      <StepOutcome {...outcome} side="pass" />
      <StepOutcome
        {...outcome}
        side="fail"
        says={
          failOn === STOP
            ? "The job stops here"
            : "It's noted on the job, which goes on"
        }
        control={
          <SelectInput
            padding={SELECT_ROOM}
            ariaLabel="If it fails"
            value={failOn}
            options={[
              { value: STOP, label: "Stop the job" },
              { value: CARRY_ON, label: "Carry on" },
            ]}
            onChange={(v) => {
              const { ifFails: _f, ...rest } = bot.doesJob;
              onChange({
                doesJob: v === CARRY_ON ? { ...rest, ifFails: v } : rest,
              });
            }}
          />
        }
      />
    </>
  );
}

export default HelperStepPanel;
