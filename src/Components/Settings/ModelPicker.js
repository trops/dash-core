import React from "react";
import { SelectInput, StatusBadge } from "@trops/dash-react";
import { modelOptions } from "./modelChoices";
import { ownModelOptions, readChoice } from "./aiProviders/ownModels";

const badge = (kind, text) => <StatusBadge state={kind} label={text} />;

/**
 * ModelPicker — the one model choice every place shows: anything above the
 * groups (`first`: "Bots default", "Built in"), then Follows the newest
 * (Latest Opus, Sonnet, Haiku, Fable, each with what it is now) and Stays on
 * one version. Models that just came out are tagged New; ones going away,
 * Retiring; older ones are dimmed. With `servers`, then each of the user's own
 * servers and its models (DASH-360); a value of theirs is a choiceOf().
 */
export function ModelPicker({
  models,
  value,
  onChange,
  label = "",
  ariaLabel = null,
  first = [],
  newIds = [],
  className = "",
  disabled = false,
  // A compact field's padding (the Bot settings window, DASH-287).
  padding = null,
  // One line: the chosen model's name only, its description in the open
  // list (the Bot settings window's 36px field, DASH-288).
  singleLine = false,
  // dash-react SelectInput's size ("sm": the AI models board's rows).
  size = undefined,
  servers = [],
  // Why one of their models can't be picked, by choice: greyed, and a click
  // on it changes nothing.
  why = {},
}) {
  const own = !!readChoice(value).provider;
  const options = [
    ...modelOptions(models, {
      value: own ? "" : value || "",
      first,
      newIds,
      makeBadge: badge,
    }),
    ...ownModelOptions(servers, { value: value || "", why }),
  ];
  const pick = (v) => {
    const option = options.find((o) => o.value === v);
    if (!option || !option.disabled) onChange(v);
  };
  return (
    <SelectInput
      label={label}
      ariaLabel={ariaLabel}
      value={value || ""}
      onChange={pick}
      className={className}
      disabled={disabled}
      padding={padding}
      singleLine={singleLine}
      size={size}
      options={options}
    />
  );
}

export default ModelPicker;
