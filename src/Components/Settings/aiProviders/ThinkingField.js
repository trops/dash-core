import React from "react";
import { Field, SelectInput } from "@trops/dash-react";
import { lengthOf, levelOf } from "../../../utils/thinkingLevels";
import { LENGTH_OPTIONS, levelOptions } from "./providerProfiles";

/** The level shown as set: its own, else what it gets, else the model's. */
const shownLevel = (rows, on) => {
  for (const row of rows) {
    const level = levelOf(row, on.levels);
    if (level) return level;
  }
  return on.recommended;
};

/**
 * How much it thinks: only the levels the picked model really has, greyed
 * with the reason when it has none (DASH-369; drawing 9).
 *
 * @param {object} on      levelsOf(): { levels, recommended, why }
 * @param {object[]} rows  whose setting counts, in order: the bot's own,
 *   then its job's default
 */
export const ThinkingSelect = ({
  on,
  rows,
  onChange,
  disabled = false,
  ariaLabel = "How much it thinks",
  ...look
}) =>
  on.levels.length ? (
    <SelectInput
      ariaLabel={ariaLabel}
      placeholder=""
      singleLine
      value={shownLevel(rows, on)}
      onChange={onChange}
      disabled={disabled}
      options={levelOptions(on)}
      {...look}
    />
  ) : (
    <SelectInput
      ariaLabel={ariaLabel}
      placeholder=""
      value="none"
      disabled
      options={[{ value: "none", label: "Not available" }]}
      {...look}
    />
  );

export const LengthSelect = ({
  rows,
  onChange,
  disabled = false,
  ariaLabel = "Answer length",
  ...look
}) => (
  <SelectInput
    ariaLabel={ariaLabel}
    placeholder=""
    singleLine
    value={rows.map(lengthOf).find(Boolean) || "normal"}
    onChange={onChange}
    disabled={disabled}
    options={LENGTH_OPTIONS}
    {...look}
  />
);

/** Both, each under its name. */
export const AnswerFields = ({
  on,
  rows,
  onThinking,
  onLength,
  disabled = false,
  ...look
}) => (
  <>
    <Field
      label="How much it thinks"
      hint={on.why || undefined}
      hintBelow={!!on.why}
    >
      <ThinkingSelect
        on={on}
        rows={rows}
        onChange={onThinking}
        disabled={disabled}
        {...look}
      />
    </Field>
    <Field label="Answer length">
      <LengthSelect
        rows={rows}
        onChange={onLength}
        disabled={disabled}
        {...look}
      />
    </Field>
  </>
);
