import React from "react";
import { SelectInput, StatusBadge } from "@trops/dash-react";
import { modelOptions } from "./modelChoices";
import { ownModelOptions, readChoice } from "./aiProviders/ownModels";
import {
  profileOptions,
  readProfileChoice,
} from "./aiProviders/providerProfiles";

const badge = (kind, text) => <StatusBadge state={kind} label={text} />;

/**
 * ModelPicker — the one model choice every place shows: anything above the
 * groups (`first`: "Bots default", "Built in"), then with `profiles` the
 * user's provider profiles (DASH-369; a value of theirs is a
 * profileChoice()), with `servers` each of the user's own servers and its
 * models (DASH-360; a choiceOf()), then Follows the newest (Latest Opus,
 * Sonnet, Haiku, Fable, each with what it is now) and Stays on one version.
 * Models that just came out are tagged New; ones going away, Retiring; older
 * ones are dimmed.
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
  // Offer those servers' models too, not only profiles on them.
  ownModels = true,
  profiles = [],
  // Why one of their models can't be picked, by choice: greyed, and a click
  // on it changes nothing.
  why = {},
}) {
  const own = !!readChoice(value).provider || !!readProfileChoice(value);
  const listed = modelOptions(models, {
    value: own ? "" : value || "",
    first,
    newIds,
    makeBadge: badge,
  });
  const options = [
    ...listed.slice(0, first.length),
    ...profileOptions(profiles, { models, servers, why, asPick: true }),
    ...(ownModels ? ownModelOptions(servers, { value: value || "", why }) : []),
    ...listed.slice(first.length),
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
