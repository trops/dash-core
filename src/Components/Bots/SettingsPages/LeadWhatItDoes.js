import React from "react";
import { Card, Field, useDashTokens } from "@trops/dash-react";

/** What every lead does, in the words of its built-in instructions. */
export const LEAD_DOES = [
  "Knows this dashboard: its jobs, its workflow, its bots and the team settings.",
  "Answers your questions about them.",
  "Passes work to the right bot, and gives you its answer.",
  "When no bot can do it, offers to have one made.",
];

/** SOUL.md on a lead (TEAM-002 AC12): Dash's, so it's read, not edited. */
export const LeadWhatItDoes = () => {
  const t = useDashTokens();
  return (
    <Field label="What it does" testId="lead-what-it-does">
      <Card variant="outline" padding="px-3 py-2.5">
        <div className={`flex flex-col gap-1.5 text-sm ${t.text}`}>
          {LEAD_DOES.map((line) => (
            <span key={line}>{line}</span>
          ))}
          <span className={t.muted}>
            The same for every lead. Dash keeps it up to date.
          </span>
        </div>
      </Card>
    </Field>
  );
};
