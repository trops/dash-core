/**
 * JobLedger.js — the job ledger on the job's page (DASH-229).
 *
 *   JobLedger  "What the bots know": each bot's summary and handoff, as the
 *              bots after it read them, and Save ledger.json
 *   StepGiven  "What this bot was given": on a step, its prompt or its
 *              program and settings
 */
import React, { useState } from "react";
import { Button3 } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useLogTones } from "../LeadWorkspace/BuildLogRows";
import { HandoffCard } from "./StepMessage";
import { handoffCard } from "./stepView";
import { givenView, ledgerJson, ledgerRows, ledgerTitle } from "./ledgerView";

function saveLedger(job) {
  try {
    const blob = new Blob([ledgerJson(job)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `job-${job.number || job.id}-ledger.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (_e) {
    // Nothing to save to: the ledger stays on the page.
  }
}

export const JobLedger = ({ job }) => {
  const { muted, strong } = useConfigTokens();
  const [open, setOpen] = useState(false);
  const rows = ledgerRows(job);
  if (!rows.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="job-ledger">
      <button
        type="button"
        className={`self-start text-sm font-medium ${strong}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid="job-ledger-toggle"
      >
        {`${open ? "▾" : "▸"} ${ledgerTitle(rows)}`}
      </button>
      {open ? (
        <div className="flex flex-col gap-3">
          <span className={`text-xs ${muted}`}>
            Every bot in this job reads all of this: each bot&apos;s summary and
            its whole handoff.
          </span>
          {rows.map((r) => (
            <div
              key={r.botId}
              className="flex flex-col gap-1"
              data-testid="job-ledger-entry"
            >
              <span className={`text-sm ${strong}`}>
                {r.botName} <span className={muted}>· {r.status}</span>
              </span>
              {r.summary ? (
                <span className={`text-xs ${muted}`}>
                  {r.summary.split("\n")[0]}
                </span>
              ) : null}
              {r.handoff ? (
                <HandoffCard card={handoffCard(r.handoff, job)} />
              ) : null}
              {r.problem ? (
                <span className="text-xs" data-testid="job-ledger-problem">
                  {r.problem}
                </span>
              ) : null}
            </div>
          ))}
          <Button3
            title="Save ledger.json"
            size="sm"
            onClick={() => saveLedger(job)}
          />
        </div>
      ) : null}
    </div>
  );
};

export const StepGiven = ({ step }) => {
  const { muted } = useLogTones();
  const { hairline, fieldBg, strong } = useConfigTokens();
  const [open, setOpen] = useState(false);
  const given = givenView(step);
  if (!given) return null;
  return (
    <div className="flex flex-col gap-1" data-testid="job-step-given">
      <button
        type="button"
        className={`self-start text-xs underline ${muted}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {open ? "Hide what this bot was given" : "What this bot was given"}
      </button>
      {open && given.kind === "prompt" ? (
        <pre
          data-testid="job-step-given-prompt"
          className={`w-full max-h-80 overflow-auto p-3 rounded-md border font-mono text-xs whitespace-pre-wrap break-words ${hairline} ${fieldBg} ${strong}`}
        >
          {given.text}
        </pre>
      ) : null}
      {open && given.kind === "program" ? (
        <span
          className={`text-xs ${muted}`}
          data-testid="job-step-given-program"
        >
          {`It ran the program ${given.use}${given.settings.length ? ` with ${given.settings.join(", ")}` : ""}, on the job's ledger.`}
        </span>
      ) : null}
    </div>
  );
};
