import React from "react";
import { AlertBanner, TextArea } from "@trops/dash-react";
import { STEP_LISTS } from "./stepsView";

/**
 * A bot's setup, teardown and always (DASH-221): fixed steps around its AI
 * work — each one provider tool call ({ name, tool: "<provider> › <tool>",
 * args }) or one command ({ name, run, in }) — edited as JSON.
 */
export function BotStepsSection({ texts, onChange, error }) {
  return (
    <div className="flex flex-col gap-4" data-testid="bot-steps">
      <span className="text-xs opacity-50">
        Fixed steps that run the same way every time, with no AI: one call to a
        connection&apos;s tool or one command each, in order. Use them for
        chores around the bot&apos;s work: take a ticket, make a folder, push,
        open a pull request, comment. Values like {"{workRoot}"}, {"{repo.url}"}
        , {"{item.id}"}, {"{setup.<name>.<field>}"} and {"{answer.<field>}"}{" "}
        fill in as they run.
      </span>
      {STEP_LISTS.map(({ id, label, help }) => (
        <div key={id} className="flex flex-col gap-1">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-xs opacity-50">{help}</span>
          <TextArea
            value={texts[id] || ""}
            onChange={(v) => onChange(id, v)}
            placeholder={`[ { "name": "…", "tool": "<connection> › <tool>", "args": { } } ]`}
            rows={3}
            autoGrow
            className="font-mono text-xs"
            data-testid={`bot-steps-${id}`}
          />
        </div>
      ))}
      {error ? <AlertBanner variant="error" message={error} /> : null}
    </div>
  );
}
