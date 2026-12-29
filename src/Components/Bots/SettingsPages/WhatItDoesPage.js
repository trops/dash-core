import React, { useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  Caption,
  Card,
  Field,
  FontAwesomeIcon,
  InputText,
  SelectInput,
  TextArea,
  useDashTokens,
} from "@trops/dash-react";
import { SELECT_ROOM } from "./parts";
import { newJob, othersWith, stepWords, swapConnection } from "../helperJobs";

/** One job's fields, in place of its steps while it's edited. */
function JobEditor({ job, state, used, onRemove }) {
  const change = (patch) => state.changeJob(job.id, patch);
  return (
    <div
      className="flex flex-col gap-3 px-4 py-3"
      style={{ borderTop: "1px solid var(--hairline)" }}
    >
      <Field label="Name">
        <InputText
          ariaLabel="Name"
          value={job.name}
          onChange={(name) => change({ name })}
        />
      </Field>
      <Field label="What it does, in one sentence">
        <InputText
          ariaLabel="What it does, in one sentence"
          value={job.says || ""}
          onChange={(says) => change({ says })}
        />
      </Field>
      {(job.params || []).map((p, i) => (
        <Field key={p.key} label={`${p.label || p.key} choices, one per line`}>
          <TextArea
            rows={3}
            autoGrow
            ariaLabel={`${p.label || p.key} choices`}
            value={(p.options || []).join("\n")}
            onChange={(text) =>
              change({
                params: job.params.map((x, at) =>
                  at === i ? { ...x, options: text.split("\n") } : x,
                ),
              })
            }
          />
        </Field>
      ))}
      <Field label="Its steps">
        <TextArea
          rows={6}
          autoGrow
          className="font-mono text-xs"
          ariaLabel="Its steps"
          value={state.stepsOf(job)}
          onChange={(text) => state.setSteps(job.id, text)}
        />
      </Field>
      <Caption>
        Each step is one call to a connection&apos;s tool or one command, in
        order. Its &quot;note&quot; is the line people read here.
      </Caption>
      <div>
        <Button3
          title="Remove job"
          size="sm"
          danger="text"
          disabled={used}
          onClick={onRemove}
        />
        {used ? <Caption>A workflow uses it.</Caption> : null}
      </div>
    </div>
  );
}

/**
 * What it does (bot-teams TEAM-018 AC35): a helper bot's connection and its
 * jobs, each with its steps in words and where a workflow uses it.
 */
export const WhatItDoesPage = ({ form }) => {
  const t = useDashTokens();
  const { bot, helper, jobUses, selectedServers, setSelectedServers } = form;
  const { availableServers, bots, setToolSelections } = form;
  const [open, setOpen] = useState(null);
  const jobs = helper.jobs || [];
  const server = selectedServers[0] || "";
  const others = bot && server ? othersWith(bot, bots, server) : [];
  const pickServer = (name) => {
    if (name === server) return;
    helper.setJobs(swapConnection(jobs, server, name));
    setSelectedServers([name, ...selectedServers.slice(1)]);
    // The same tools stay allowed on the new one.
    setToolSelections(({ [server]: tools, ...rest }) =>
      tools ? { ...rest, [name]: tools } : rest,
    );
  };
  return (
    <>
      <Card variant="outline" padding="p-0">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-col min-w-0">
            <span className={`text-sm font-semibold ${t.text}`}>
              Works with
            </span>
            <Caption>
              {!server
                ? "Pick the connection its jobs use"
                : others.length
                  ? `Also on ${others.map((b) => b.name).join(", ")}`
                  : "The only bot on this team that has it"}
            </Caption>
          </div>
          <SelectInput
            padding={SELECT_ROOM}
            ariaLabel="Works with"
            placeholder="Pick a connection"
            value={server}
            options={availableServers
              .filter((s) => !s.connector || s.serverName === server)
              .map((s) => ({ value: s.serverName, label: s.label }))}
            onChange={pickServer}
          />
        </div>
      </Card>
      {jobs.map((job) => {
        const uses = jobUses[job.id] || [];
        const editing = open === job.id;
        return (
          <Card key={job.id} variant="outline" padding="p-0">
            <div
              className="flex items-center justify-between gap-3 px-4 py-3"
              data-testid={`helper-job-${job.id}`}
            >
              <div className="flex flex-col min-w-0">
                <span className={`text-sm font-semibold ${t.text}`}>
                  {job.name || "New job"}
                </span>
                <Caption>
                  {uses.length ? `Used: ${uses.join(", ")}` : "Not used yet"}
                </Caption>
              </div>
              <Button2
                size="sm"
                title={editing ? "Close" : "Edit"}
                ariaLabel={`${editing ? "Close" : "Edit"} ${job.name || "new job"}`}
                onClick={() => setOpen(editing ? null : job.id)}
              />
            </div>
            {editing ? (
              <JobEditor
                job={job}
                state={helper}
                used={uses.length > 0}
                onRemove={() => {
                  setOpen(null);
                  helper.setJobs(jobs.filter((j) => j.id !== job.id));
                }}
              />
            ) : (
              (job.steps || []).map((s, i) => (
                <div
                  key={s.name || i}
                  className={`flex gap-2 px-4 py-2 text-sm ${t.text}`}
                  style={{ borderTop: "1px solid var(--hairline)" }}
                >
                  <span className="shrink-0 w-4">{i + 1}.</span>
                  <span className="min-w-0">{stepWords(s)}</span>
                </div>
              ))
            )}
          </Card>
        );
      })}
      {helper.error ? (
        <AlertBanner variant="error" message={helper.error} />
      ) : null}
      <div>
        <Button2
          size="sm"
          ariaLabel="Add a job"
          onClick={() => {
            const job = newJob(jobs);
            helper.setJobs([...jobs, job]);
            setOpen(job.id);
          }}
        >
          <span className="flex items-center gap-1.5">
            <FontAwesomeIcon icon="plus" />
            Add a job
          </span>
        </Button2>
      </div>
    </>
  );
};

export default WhatItDoesPage;
