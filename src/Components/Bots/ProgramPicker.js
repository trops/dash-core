/**
 * ProgramPicker.js — the bot settings form for a bot set to "None: run a
 * program" (DASH-221): which program, what it does in plain words, and its
 * settings. Every word shown comes from the program's own explanation.
 */
import React from "react";
import { Checkbox, InputText, SelectInput } from "@trops/dash-react";
import {
  pickProgram,
  programExplanation,
  programFields,
  programOf,
  programOptions,
  withSetting,
} from "./programView";

function Field({ field, onChange }) {
  if (field.type === "boolean") {
    return (
      <Checkbox
        label={field.label}
        checked={!!field.value}
        onChange={(on) => onChange(!!on)}
      />
    );
  }
  if (field.type === "select" && Array.isArray(field.options)) {
    return (
      <SelectInput
        label={field.label}
        value={String(field.value ?? "")}
        onChange={onChange}
        options={field.options.map((o) => ({
          value: String(o),
          label: String(o),
        }))}
      />
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm">{field.label}</span>
      <InputText
        value={
          field.value === undefined || field.value === null
            ? ""
            : String(field.value)
        }
        onChange={onChange}
      />
    </div>
  );
}

/** step: { use, with } or null; onChange(step). */
export default function ProgramPicker({ step, onChange }) {
  const program = programOf(step && step.use);
  const explanation = programExplanation(step && step.use);
  const fields = programFields(step);
  return (
    <div className="flex flex-col gap-3" data-testid="bot-program">
      <SelectInput
        label="Program"
        value={(step && step.use) || ""}
        onChange={(id) => onChange(pickProgram(id))}
        options={programOptions()}
        placeholder="Pick what this bot runs"
      />
      <span className="text-xs opacity-50">
        This bot runs the same steps every time, with no AI: no model, no
        instructions and no cost. What starts it, its checks and what it hands
        on work as for any bot.
      </span>
      {program ? (
        <div
          className="flex flex-col gap-2"
          data-testid="bot-program-explanation"
        >
          {explanation.map((e) => (
            <div key={e.title} className="flex flex-col gap-0.5">
              <span className="text-xs font-medium">{e.title}</span>
              <span className="text-xs opacity-75">{e.text}</span>
            </div>
          ))}
        </div>
      ) : null}
      {fields.map((f) => (
        <div
          key={f.name}
          className="flex flex-col gap-1"
          data-testid={`bot-program-setting-${f.name}`}
        >
          <Field
            field={f}
            onChange={(v) => onChange(withSetting(step, f.name, v))}
          />
          <span className="text-xs opacity-50">{f.description}</span>
        </div>
      ))}
    </div>
  );
}
