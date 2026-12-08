import React, { useState } from "react";
import {
  Button3,
  Field,
  InputText,
  NumberStepper,
  SelectInput,
  useDashTokens,
} from "@trops/dash-react";
import ProgramPicker from "../ProgramPicker";
import { PROGRAM_SOURCE_OPTION } from "../programView";
import { ModelPicker } from "../../Settings/ModelPicker";
import {
  STYLE_LABELS,
  STYLE_OPTIONS,
} from "../../Settings/sections/aiSettingsText";
import {
  ENGINE_OPTIONS,
  defaultProviderOption,
  limitValue,
  providerOptionsFrom,
} from "../../Settings/details/botDetailOptions";
import { SELECT_PAD } from "./parts";

// Max turns with no default from Settings › AI to start the stepper on.
export const FALLBACK_TURNS = 40;

/**
 * The Max turns stepper's state from the form's Steps limit text: an empty
 * field follows Settings › AI's default.
 * @returns {{ value: number, isDefault: boolean, defaultValue: number|null }}
 */
export function turnsState(stepsLimit, defaultSteps) {
  const own = limitValue(stepsLimit, false);
  const defaultValue = defaultSteps || null;
  return {
    value: own !== undefined ? own : defaultValue || FALLBACK_TURNS,
    isDefault: own === undefined,
    defaultValue,
  };
}

const defaultHint = (v, unit = "") =>
  v ? `Default · ${unit === "$" ? "$" + v : v + unit}` : "Default · no limit";

/**
 * Model: where its AI comes from, which model, how much it thinks, how
 * long one run may go on (Max turns, cost, minutes), and the engine.
 */
export const ModelPage = ({ form }) => {
  const t = useDashTokens();
  const {
    ai,
    providers,
    hasBuiltin,
    provider,
    setProvider,
    program,
    step,
    setStep,
    modelOptions,
    model,
    setModel,
    defaultChoice,
    style,
    setStyle,
    jobStyle,
    engine,
    setEngine,
    stepsLimit,
    setStepsLimit,
    costLimit,
    setCostLimit,
    minutesLimit,
    setMinutesLimit,
    runDefaults,
  } = form;
  const turns = turnsState(stepsLimit, runDefaults && runDefaults.steps);
  // Model source, cost and time limits and the engine sit behind More, so
  // the page fits the window; open when one of them is set.
  const [more, setMore] = useState(
    () =>
      program ||
      (provider && provider !== "default") ||
      !!String(costLimit || "").trim() ||
      !!String(minutesLimit || "").trim() ||
      !!engine,
  );
  const badLimit = [
    [stepsLimit, false],
    [costLimit, true],
    [minutesLimit, false],
  ].some(
    ([v, decimal]) =>
      String(v || "").trim() && limitValue(v, decimal) === undefined,
  );
  return (
    <>
      {program ? (
        <ProgramPicker step={step} onChange={setStep} />
      ) : (
        <>
          <Field label="Model">
            <ModelPicker
              ariaLabel="Model"
              padding={SELECT_PAD}
              singleLine
              models={modelOptions}
              value={model}
              onChange={setModel}
              first={[defaultChoice]}
            />
          </Field>
          <Field
            label="How much it thinks"
            hint="Brief thinks less and answers in a line or two: the cheapest."
            hintBelow
          >
            <SelectInput
              padding={SELECT_PAD}
              ariaLabel="How much it thinks"
              value={style}
              onChange={setStyle}
              options={[
                {
                  value: "",
                  label: jobStyle
                    ? `Default · ${STYLE_LABELS[jobStyle]} (from Settings › AI)`
                    : "Default (from Settings › AI)",
                },
                ...STYLE_OPTIONS,
              ]}
            />
          </Field>
        </>
      )}
      <div data-testid="bot-run-limits" className="flex flex-col gap-4">
        <Field label="Max turns per run">
          <NumberStepper
            ariaLabel="Max turns per run"
            unit="turns"
            value={turns.value}
            isDefault={turns.isDefault}
            defaultValue={turns.defaultValue}
            defaultHint="Dash default"
            onChange={(n) => setStepsLimit(String(n))}
            onUseDefault={() => setStepsLimit("")}
            min={1}
            max={200}
            step={5}
          />
        </Field>
      </div>
      <div>
        <Button3
          size="sm"
          title={
            more ? "Less" : "More: model source, cost and time limits, engine"
          }
          onClick={() => setMore(!more)}
        />
      </div>
      {more ? (
        <>
          <Field
            label="Model source"
            hint="Which AI powers it: an API key from your Anthropic, OpenAI or xAI providers, or Claude Code (CLI), which uses your Claude login with no API key."
            hintBelow
          >
            <SelectInput
              padding={SELECT_PAD}
              ariaLabel="Model source"
              value={provider}
              onChange={setProvider}
              options={[
                defaultProviderOption(ai),
                ...providerOptionsFrom(providers),
                ...(hasBuiltin ? [] : [PROGRAM_SOURCE_OPTION]),
              ]}
            />
          </Field>
          <Field
            label="Other run limits"
            hint={
              badLimit
                ? "Minutes are whole numbers; cost is an amount like 1 or 2.50. A field that isn't uses the default."
                : "Stops one run that goes on too long. Leave a field empty to use the default from Settings › AI."
            }
            hintBelow
          >
            <div className="flex flex-wrap gap-3">
              <div className="w-48 flex flex-col gap-1">
                <span className={`text-sm ${t.muted}`}>
                  Cost per run (API key)
                </span>
                <InputText
                  ariaLabel="Cost per run"
                  height="h-9"
                  inputClassName="text-sm"
                  value={costLimit}
                  onChange={setCostLimit}
                  placeholder={defaultHint(
                    runDefaults && runDefaults.cost,
                    "$",
                  )}
                  inputMode="decimal"
                />
              </div>
              <div className="w-48 flex flex-col gap-1">
                <span className={`text-sm ${t.muted}`}>Minutes</span>
                <InputText
                  ariaLabel="Minutes"
                  height="h-9"
                  inputClassName="text-sm"
                  value={minutesLimit}
                  onChange={setMinutesLimit}
                  placeholder={defaultHint(runDefaults && runDefaults.minutes)}
                  inputMode="numeric"
                />
              </div>
            </div>
          </Field>
          {program ? null : (
            <Field
              label="Engine"
              hint="Leave this unless Dash support asks you to change it. Claude Agent gives it native file, shell and code tools."
              hintBelow
            >
              <SelectInput
                padding={SELECT_PAD}
                ariaLabel="Engine"
                value={engine}
                onChange={setEngine}
                options={ENGINE_OPTIONS}
              />
            </Field>
          )}
        </>
      ) : null}
    </>
  );
};

export default ModelPage;
