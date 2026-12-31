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
  ENGINE_OPTIONS,
  defaultProviderOption,
  limitValue,
  providerOptionsFrom,
} from "../../Settings/details/botDetailOptions";
import { AnswerFields } from "../../Settings/aiProviders/ThinkingField";
import { choiceOf } from "../../Settings/aiProviders/ownModels";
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

// The ⓘ beside Max turns per try (John, 2026-12-20).
export const TURNS_HELP =
  "The most steps one run of this bot may take; a step is one tool use. A run that reaches it stops and says so. Use Dash default to follow Settings › AI models › Run limits.";

const defaultHint = (v, unit = "") =>
  v ? `Default · ${unit === "$" ? "$" + v : v + unit}` : "Default · no limit";

/**
 * Model: its provider profile, or which model, how much it thinks and how
 * long it answers; where its AI comes from, how long one run may go on (Max
 * turns, cost, minutes), and the engine.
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
    aiProfile,
    setAiProfile,
    answering,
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
  const newBot = !!form.newBot;
  // With a provider profile, what it sets shows greyed.
  const { profile } = answering;
  const byProfile = !!aiProfile && !program;
  const profileField = (
    <Field label="Provider profile" hint={answering.hint} hintBelow>
      <SelectInput
        padding={SELECT_PAD}
        ariaLabel="Provider profile"
        singleLine
        value={aiProfile}
        onChange={(id) => {
          const option = answering.options.find((o) => o.value === id);
          if (option && !option.disabled) setAiProfile(id);
        }}
        options={answering.options}
      />
    </Field>
  );
  const answerFields = (
    <AnswerFields
      on={answering.on}
      rows={answering.rows}
      onThinking={answering.setThinking}
      onLength={answering.setLength}
      disabled={byProfile}
      padding={SELECT_PAD}
    />
  );
  const modelField = (
    <Field label="Model">
      <ModelPicker
        ariaLabel="Model"
        padding={SELECT_PAD}
        singleLine
        models={modelOptions}
        value={
          profile && byProfile
            ? choiceOf(profile.provider, profile.model)
            : model
        }
        onChange={setModel}
        disabled={byProfile}
        first={[defaultChoice]}
        servers={program ? [] : form.servers}
        why={form.ownWhy}
      />
    </Field>
  );
  const engineField = program ? null : (
    <Field
      label="Engine"
      hint="Leave this unless Dash support asks you to change it."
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
  );
  return (
    <>
      {program ? (
        <ProgramPicker step={step} onChange={setStep} />
      ) : (
        <>
          {profileField}
          {newBot ? null : modelField}
          {newBot ? null : answerFields}
        </>
      )}
      <div data-testid="bot-run-limits" className="flex flex-col gap-4">
        <Field label="Max turns per try" help={TURNS_HELP}>
          <NumberStepper
            ariaLabel="Max turns per try"
            unit="turns"
            value={turns.value}
            isDefault={turns.isDefault}
            defaultValue={turns.defaultValue || FALLBACK_TURNS}
            defaultHint="Dash default"
            useDefaultTitle={`Use Dash default (${turns.defaultValue || FALLBACK_TURNS})`}
            onChange={(n) => setStepsLimit(String(n))}
            onUseDefault={() => setStepsLimit("")}
            min={1}
            max={200}
            step={5}
          />
        </Field>
      </div>
      {newBot ? null : engineField}
      {/* Kept under the board's fields (no spot on it): where its AI
          comes from, a run's cost and time limits. */}
      <div>
        <Button3
          size="sm"
          title={
            more
              ? "Less"
              : newBot
                ? "More: model, thinking, answer length, model source, cost and time limits, engine"
                : "More: model source, cost and time limits"
          }
          onClick={() => setMore(!more)}
        />
      </div>
      {more ? (
        <>
          {newBot && !program ? modelField : null}
          {newBot && !program ? answerFields : null}
          <Field
            label="Model source"
            hint="Which AI powers it: an API key from your Anthropic, OpenAI or xAI providers, your own server, or Claude Code (CLI), which uses your Claude login with no API key."
            hintBelow
          >
            <SelectInput
              padding={SELECT_PAD}
              ariaLabel="Model source"
              value={
                byProfile
                  ? (profile && profile.provider) || "default"
                  : provider
              }
              disabled={byProfile}
              onChange={setProvider}
              options={[
                defaultProviderOption(ai),
                ...providerOptionsFrom(providers, form.servers),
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
          {newBot ? engineField : null}
        </>
      ) : null}
    </>
  );
};

export default ModelPage;
