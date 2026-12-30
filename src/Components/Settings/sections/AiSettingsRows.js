import React from "react";
import { InputText, SelectInput, StatusBadge } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ModelPicker } from "../ModelPicker";
import { choiceLabel, choiceNow } from "../modelChoices";
import { choiceOf, readChoice } from "../aiProviders/ownModels";
import { useOwnModelFits } from "../aiProviders/useAiProviders";
import {
  STYLE_OPTIONS,
  effectiveJobModel,
  isMostExpensive,
  perRunText,
} from "./aiSettingsText";

// Settings › AI's rows (DASH-305): a job's default model and style, and a
// limit, edited for the page's one Save.

const COST_SUFFIX = {
  planner: " a step",
  builder: " a step",
  checker: " a check",
};

/**
 * One job's default model and style (as edited, for the page's Save), with
 * its cost per run.
 */
export function JobRow({
  row,
  ai,
  models,
  onApi,
  newIds,
  botCount,
  leadCount,
  model: chosenModel,
  style: chosenStyle,
  onChange,
  servers = [],
}) {
  const { muted, strong, hairline } = useConfigTokens();
  const why = useOwnModelFits({ job: row.job }, servers);
  const picked = readChoice(chosenModel);
  const d = {
    model: picked.model || null,
    provider: picked.provider,
    style: chosenStyle || null,
  };
  const model = effectiveJobModel(
    row.job,
    { ...ai, defaults: { ...ai.defaults, [row.job]: d } },
    models,
  );
  const sub =
    row.job === "bots"
      ? `${row.sub} · ${botCount} ${botCount === 1 ? "bot uses" : "bots use"} it`
      : row.job === "leads"
        ? `${leadCount} ${leadCount === 1 ? "lead" : "leads"} · ${row.sub.toLowerCase()}`
        : row.sub;
  return (
    <div
      role="listitem"
      className={`flex flex-row flex-wrap items-center gap-3 py-2 border-t ${hairline}`}
      data-testid={`ai-job-${row.job}`}
    >
      <div className="flex flex-col flex-1 min-w-0">
        <span className={`text-sm font-medium ${strong}`}>{row.name}</span>
        <span className={`text-xs ${muted}`}>{sub}</span>
      </div>
      {isMostExpensive(models, model) ? (
        <StatusBadge state="warning" label="Most expensive" />
      ) : null}
      <div className="w-56">
        <ModelPicker
          ariaLabel={`${row.name} model`}
          // The board's 32px one-line field (DASH-343).
          size="sm"
          singleLine
          models={models}
          value={choiceOf(d.provider, d.model)}
          servers={servers}
          why={why}
          newIds={newIds}
          onChange={(v) => onChange("model", v)}
          first={
            d.model
              ? []
              : [
                  {
                    value: "",
                    label: `${choiceLabel(models, model)} (built in)`,
                    description: choiceNow(models, model),
                  },
                ]
          }
        />
      </div>
      <div className="w-32">
        <SelectInput
          ariaLabel={`${row.name} style`}
          size="sm"
          value={d.style || ""}
          onChange={(v) => onChange("style", v)}
          options={[
            ...(d.style ? [] : [{ value: "", label: "Not set" }]),
            ...STYLE_OPTIONS,
          ]}
        />
      </div>
      <span className={`w-28 text-right text-xs ${muted}`}>
        {picked.provider
          ? "Free"
          : onApi
            ? perRunText(models, model, COST_SUFFIX[row.job] || " a run")
            : "Included in plan"}
      </span>
    </div>
  );
}

/** A limit as typed, saved with the page's Save; empty means no limit. */
export function LimitField({ label, hint, value, decimal = false, onChange }) {
  const { muted } = useConfigTokens();
  return (
    <div className="flex flex-row flex-wrap items-end gap-2">
      <div className="w-64">
        <InputText
          label={label}
          value={value}
          onChange={onChange}
          placeholder="No limit"
          inputMode={decimal ? "decimal" : "numeric"}
        />
      </div>
      <span className={`text-xs ${muted} pb-2`}>{hint}</span>
    </div>
  );
}
