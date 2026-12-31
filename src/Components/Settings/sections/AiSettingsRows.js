import React from "react";
import { InputText, StatusBadge } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ModelPicker } from "../ModelPicker";
import { choiceLabel, choiceNow } from "../modelChoices";
import { choiceOf, readChoice } from "../aiProviders/ownModels";
import { useOwnModelFits } from "../aiProviders/useAiProviders";
import { LengthSelect, ThinkingSelect } from "../aiProviders/ThinkingField";
import {
  levelsOf,
  profileChoice,
  readProfileChoice,
} from "../aiProviders/providerProfiles";
import { withChoice } from "../../../utils/thinkingLevels";
import {
  effectiveJobModel,
  isMostExpensive,
  perRunText,
} from "./aiSettingsText";

// Settings › AI's rows (DASH-305): a job's default (a provider profile, or a
// model, how much it thinks and how long it answers; DASH-369), and a
// limit, edited for the page's one Save.

const COST_SUFFIX = {
  planner: " a step",
  builder: " a step",
  checker: " a check",
};

// The columns, for their names and every row.
const COLS = { pick: "w-52", thinks: "w-28", answers: "w-28", cost: "w-24" };

/** The columns' names. */
export function JobHead() {
  const { muted } = useConfigTokens();
  return (
    <div className={`flex flex-row gap-3 text-xs ${muted}`} aria-hidden="true">
      <span className="flex-1" />
      <span className={COLS.pick}>Provider profile or model</span>
      <span className={COLS.thinks}>Thinks</span>
      <span className={COLS.answers}>Answers</span>
      <span className={COLS.cost} />
    </div>
  );
}

/**
 * One job's default (as edited, for the page's Save), with its cost per run.
 * `thinking` and `answerLength` are only what was edited. A provider profile
 * sets both, so they show greyed.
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
  thinking,
  answerLength,
  onChange,
  servers = [],
}) {
  const { muted, strong, hairline } = useConfigTokens();
  const why = useOwnModelFits({ job: row.job }, servers);
  const profileId = readProfileChoice(chosenModel);
  const profile = (ai.profiles || []).find((p) => p.id === profileId) || null;
  const picked = profile || readChoice(profileId ? "" : chosenModel);
  const d = { model: picked.model || null, provider: picked.provider || null };
  const model = effectiveJobModel(
    row.job,
    { ...ai, defaults: { ...ai.defaults, [row.job]: d } },
    models,
  );
  // What it runs on with nothing picked.
  const builtIn = effectiveJobModel(row.job, null, models);
  const on = levelsOf(model, models, servers);
  // Its own, as saved, unless a provider profile said them.
  const saved = ai.defaults[row.job] || {};
  const own = withChoice(
    saved.aiProfile ? {} : saved,
    {
      thinking: thinking === undefined ? undefined : thinking || null,
      answerLength:
        answerLength === undefined ? undefined : answerLength || null,
    },
    on.levels,
  );
  const answers = [profile || own];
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
      <div className={COLS.pick}>
        <ModelPicker
          ariaLabel={`${row.name} model`}
          // The board's 32px one-line field (DASH-343).
          size="sm"
          singleLine
          models={models}
          value={profileChoice(profileId) || choiceOf(d.provider, d.model)}
          profiles={ai.profiles}
          servers={servers}
          why={why}
          newIds={newIds}
          onChange={(v) => onChange("model", v)}
          first={
            d.model && !profileId
              ? []
              : [
                  {
                    value: "",
                    label: `${choiceLabel(models, builtIn)} (built in)`,
                    description: choiceNow(models, builtIn),
                  },
                ]
          }
        />
      </div>
      <div className={COLS.thinks}>
        <ThinkingSelect
          ariaLabel={`${row.name} thinks`}
          size="sm"
          on={on}
          rows={answers}
          disabled={!!profileId}
          onChange={(v) => onChange("thinking", v)}
        />
      </div>
      <div className={COLS.answers}>
        <LengthSelect
          ariaLabel={`${row.name} answers`}
          size="sm"
          rows={answers}
          disabled={!!profileId}
          onChange={(v) => onChange("answerLength", v)}
        />
      </div>
      <span className={`${COLS.cost} text-right text-xs ${muted}`}>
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
