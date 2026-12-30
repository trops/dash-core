import React, { useContext, useEffect, useState } from "react";
import {
  AlertBanner,
  Button,
  Button2,
  Button3,
  Checkbox,
  ConfirmationModal,
  InputText,
  ProgressBar,
  RadioGroup,
  StatusBadge,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { useSpending } from "../../Bots/useSpending";
import { money } from "../../Bots/spendingText";
import { BotModelsList } from "./BotModelsList";
import { useAiSettings } from "./useAiSettings";
import { JobRow, LimitField } from "./AiSettingsRows";
import {
  AppSettingsPage,
  PageDrafts,
  SettingRow,
  SettingsSection,
  useDraft,
  useDraftPart,
} from "../AppSettingsPage";
import { NewModelNotice } from "../NewModelNotice";
import { RetiredModelNotice } from "../RetiredModelNotice";
import { FollowNewestModal } from "../FollowNewestModal";
import { followNewestRows } from "../modelChoices";
import { choiceName, choiceOf, readChoice } from "../aiProviders/ownModels";
import { useAiProviders } from "../aiProviders/useAiProviders";
import { OwnServerRows } from "../aiProviders/OwnServerRows";
import { OwnModelWindow } from "../aiProviders/OwnModelWindow";
import {
  JOB_ROWS,
  anyOnMostExpensive,
  cheaperDefaults,
  connectorBots,
  connectorBotsNote,
  effectiveJobModel,
  isMostExpensive,
  listStatusText,
  perRunText,
  shortModel,
} from "./aiSettingsText";

/**
 * Settings › AI: what Dash's AI runs on (your Claude subscription through
 * Claude Code, or an Anthropic API key), each job's default model and style,
 * spending limits, run limits, and every bot's model in one list (Bot
 * models). The main process applies it: electron/bots/aiDefaults.js.
 *
 * Flat sections (DASH-305). The default models, spending limits and run
 * limits wait for the page's one Save; what it runs on asks first and the
 * API key is saved with its own button, as before.
 */
export const AiAssistantSection = ({ workspaces = [] }) => (
  // The board draws its footer greyed with nothing to save (DASH-343).
  <PageDrafts alwaysFooter>
    <AiBody workspaces={workspaces} />
  </PageDrafts>
);

// A limit as typed: "" is none.
const asText = (v) => (v == null ? "" : String(v));
const asNumber = (text) => {
  const t = String(text).trim();
  return t === "" ? null : Number(t.replace(/^\$/, ""));
};
// What each limit field takes: a whole number, or an amount.
const LIMIT_FIELDS = {
  "limit:steps": { key: "steps", decimal: false },
  "limit:createSteps": { key: "createSteps", decimal: false },
  "limit:costPerRun": { key: "costPerRun", decimal: true },
  "limit:minutes": { key: "minutes", decimal: false },
  "limit:perBot": { key: "perBot", decimal: true },
  "budget:global": { decimal: true },
};
const badLimit = (text, decimal) => {
  const n = asNumber(text);
  return n !== null && !(n > 0 && (decimal || Number.isInteger(n)));
};

const AiBody = ({ workspaces }) => {
  const appContext = useContext(AppContext) || {};
  const { muted, strong, hairline } = useConfigTokens();
  const {
    ai,
    models,
    bots,
    allBots,
    leads,
    team,
    save,
    saveBot,
    reload,
    modelList,
  } = useAiSettings();
  const { summary, setBudget } = useSpending();
  const own = useAiProviders();
  // The window to add a server ({}) or change one ({ server }).
  const [ownWindow, setOwnWindow] = useState(null);
  const [view, setView] = useState("settings");
  const [cliStatus, setCliStatus] = useState(null);
  const [confirmApi, setConfirmApi] = useState(false);
  const [useCheaper, setUseCheaper] = useState(true);
  const [error, setError] = useState(null);
  // The one-time "Keep your models up to date?", closed for now.
  const [followClosed, setFollowClosed] = useState(false);

  // The Anthropic API key: the Anthropic provider (Settings › Providers).
  const providers = appContext.providers || {};
  const anthropic = Object.entries(providers).find(
    ([, p]) =>
      p &&
      p.type === "anthropic" &&
      (p.providerClass || "credential") === "credential",
  );
  const hasKey = !!anthropic;

  useEffect(() => {
    const llm = window.mainApi?.llm;
    if (!llm?.checkCliAvailable) {
      setCliStatus({ available: false });
      return;
    }
    llm
      .checkCliAvailable()
      .then((r) => setCliStatus(r || { available: false }))
      .catch(() => setCliStatus({ available: false }));
  }, []);

  const overall = summary && summary.overall;

  // The values that wait for Save, as typed: each job's model and style,
  // the limits and the monthly limit for all AI.
  const saved = {};
  if (ai) {
    JOB_ROWS.forEach(({ job }) => {
      const d = ai.defaults[job] || {};
      saved[`model:${job}`] = choiceOf(d.provider, d.model);
      saved[`style:${job}`] = d.style || "";
    });
    Object.keys(LIMIT_FIELDS).forEach((k) => {
      const f = LIMIT_FIELDS[k];
      saved[k] = f.key
        ? asText(ai.limits[f.key])
        : asText(overall ? overall.budget : null);
    });
  }
  const draft = useDraft(saved);
  const dv = draft.value;
  const invalid = Object.keys(LIMIT_FIELDS).some((k) =>
    badLimit(dv[k], LIMIT_FIELDS[k].decimal),
  );

  useDraftPart("ai", {
    dirty: draft.dirty,
    invalid,
    discard: draft.reset,
    save: async () => {
      const changes = draft.changes;
      const defaults = {};
      const limits = {};
      Object.keys(changes).forEach((k) => {
        const [kind, name] = k.split(":");
        if (kind === "model") {
          const { provider, model } = readChoice(changes[k]);
          const before = (ai.defaults[name] || {}).provider || null;
          defaults[name] = {
            ...(defaults[name] || {}),
            model: model || null,
            ...(provider === before ? {} : { provider }),
          };
        } else if (kind === "style") {
          defaults[name] = {
            ...(defaults[name] || {}),
            style: changes[k] || null,
          };
        } else if (kind === "limit") {
          limits[LIMIT_FIELDS[k].key] = asNumber(changes[k]);
        }
      });
      const patch = {};
      if (Object.keys(defaults).length) patch.defaults = defaults;
      if (Object.keys(limits).length) patch.limits = limits;
      if (Object.keys(patch).length) await save(patch);
      if ("budget:global" in changes) {
        await setBudget("global", null, asNumber(changes["budget:global"]));
      }
      draft.reset();
    },
  });

  if (view === "bots") {
    return (
      <section
        aria-label="Bot models"
        className={`flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2 ${strong}`}
      >
        <BotModelsList
          ai={ai}
          models={models}
          bots={bots}
          leads={leads}
          team={team}
          spending={summary}
          saveBot={saveBot}
          onChanged={reload}
          onBack={() => setView("settings")}
          workspaces={workspaces}
          servers={own.servers}
        />
      </section>
    );
  }

  if (!ai) {
    return (
      <AppSettingsPage title="AI models" testId="ai-page">
        <span className={`text-sm ${muted}`}>Loading…</span>
      </AppSettingsPage>
    );
  }

  const onApi = ai.backend === "api";
  const run = async (fn) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError((err && err.message) || "That didn't save.");
    }
  };

  // The old app setting the Create window read; kept in step.
  const keepAppSetting = (backend) => {
    const current = appContext.settings || {};
    if (!appContext.changeSettings) return;
    appContext.changeSettings({
      ...current,
      aiAssistant: {
        ...(current.aiAssistant || {}),
        preferredBackend: backend === "api" ? "anthropic" : "claude-code",
      },
    });
  };

  const chooseBackend = (value) => {
    if (value === ai.backend) return;
    if (value === "api") {
      setUseCheaper(anyOnMostExpensive(ai, models));
      setConfirmApi(true);
      return;
    }
    run(async () => {
      await save({ backend: "subscription" });
      keepAppSetting("subscription");
    });
  };

  const switchToApi = () =>
    run(async () => {
      await save({
        backend: "api",
        ...(useCheaper ? { defaults: cheaperDefaults(models, ai) } : {}),
      });
      keepAppSetting("api");
      setConfirmApi(false);
    });

  // Defaults set to one exact model, once: follow the newest instead?
  const followRows =
    !ai.followAsked && models.length && !followClosed
      ? followNewestRows(ai.defaults, models)
      : [];

  const ownModelBots = bots.filter((b) => b.model);
  // 42: the bots an API key leaves without their LLM connector.
  const onConnectors = connectorBots(allBots, providers, workspaces);
  const defaultBotModel = effectiveJobModel("bots", ai, models);
  const defaultBotName = choiceName(defaultBotModel, models, own.servers, {
    follows: true,
  });
  const usedPct =
    overall && overall.budget ? (overall.usd / overall.budget) * 100 : 0;

  const backendOptions = [
    {
      value: "subscription",
      label: (
        <span className="flex flex-col gap-0.5">
          <span className={`text-sm font-medium ${strong}`}>
            Your Claude subscription (Claude Code CLI)
          </span>
          <span className={`text-xs ${muted}`}>
            {cliStatus === null
              ? "Checking for Claude Code…"
              : cliStatus.available
                ? "Uses your Claude Code sign-in. Runs count toward your plan's usage, not a bill."
                : "Claude Code isn't installed on this computer."}
          </span>
        </span>
      ),
    },
    {
      value: "api",
      label: (
        <span className="flex flex-col gap-0.5">
          <span className={`text-sm font-medium ${strong}`}>
            Anthropic API key
          </span>
          <span className={`text-xs ${muted}`}>
            {hasKey
              ? "Paid per run from your Anthropic Console credits. Cheaper models for bots make them go much further."
              : "Add a key below first."}
          </span>
        </span>
      ),
    },
  ];

  const limitHint = (k, hint) =>
    badLimit(dv[k], LIMIT_FIELDS[k].decimal)
      ? LIMIT_FIELDS[k].decimal
        ? "Enter an amount, like 1 or 2.50."
        : "Enter a whole number."
      : hint;

  return (
    <AppSettingsPage title="AI models" testId="ai-settings">
      {error ? (
        <div className="pb-3">
          <AlertBanner variant="error" size="compact" message={error} />
        </div>
      ) : null}

      <NewModelNotice
        models={models}
        added={(modelList.status && modelList.status.added) || []}
        ai={ai}
        bots={bots}
        widgetCount={(alias) =>
          (modelList.usage &&
            modelList.usage.widgetsFollowing &&
            modelList.usage.widgetsFollowing[alias]) ||
          0
        }
        onDismiss={modelList.seen}
      />

      <RetiredModelNotice
        models={models}
        usage={modelList.usage}
        onMove={modelList.move}
      />

      <SettingsSection
        heading
        title="Run AI with"
        help="Bots, dashboard leads and Create all use this unless they pick their own."
        testId="ai-run-with"
        action={
          own.available ? (
            <Button2 title="Add provider" onClick={() => setOwnWindow({})} />
          ) : null
        }
      >
        <RadioGroup
          name="ai-backend"
          value={ai.backend}
          onChange={(v) => {
            if (v === "api" && !hasKey) return;
            chooseBackend(v);
          }}
          options={backendOptions}
        />
        <ApiKeyField anthropic={anthropic} appContext={appContext} />
        <OwnServerRows
          servers={own.servers}
          onEdit={(server) => setOwnWindow({ server })}
        />
      </SettingsSection>

      <SettingsSection
        heading
        title="Default models"
        testId="ai-default-models"
        action={
          <span className="flex flex-row items-center gap-3">
            <span
              className={`text-xs ${muted}`}
              role="status"
              data-testid="ai-model-list-status"
            >
              {modelList.checking
                ? "Checking for new models…"
                : listStatusText(modelList.status)}
            </span>
            <Button3
              title="Check now"
              size="sm"
              disabled={modelList.checking}
              onClick={modelList.check}
            />
          </span>
        }
      >
        <span className={`text-xs ${muted}`}>
          Used by everything that doesn&apos;t pick its own.{" "}
          <span className={`font-semibold ${strong}`}>Latest</span> moves up by
          itself when a newer model of that family comes out. Pick an exact
          version to stay on it.
          {onApi ? " Costs are estimates for one run on your API key." : ""}
        </span>
        <div className="flex flex-col" role="list">
          {JOB_ROWS.map((row) => (
            <JobRow
              key={row.job}
              row={row}
              ai={ai}
              models={models}
              onApi={onApi}
              newIds={(modelList.status && modelList.status.added) || []}
              servers={own.servers}
              botCount={bots.length}
              leadCount={leads.length}
              model={dv[`model:${row.job}`]}
              style={dv[`style:${row.job}`]}
              onChange={(kind, value) =>
                draft.set(`${kind}:${row.job}`, value || "")
              }
            />
          ))}
        </div>
      </SettingsSection>

      <SettingsSection heading title="Bot models" testId="ai-bot-models">
        <SettingRow
          label={
            <span data-testid="ai-bot-models-summary">
              {ownModelBots.length
                ? `${bots.length - ownModelBots.length} of ${bots.length} bots use the default (${defaultBotName}). ${ownModelBots.length} ${ownModelBots.length === 1 ? "picks its" : "pick their"} own.`
                : `All ${bots.length} bots use the default (${defaultBotName}).`}
              {isMostExpensive(models, defaultBotModel)
                ? " That's the most expensive model."
                : ""}
            </span>
          }
        >
          <Button2
            title={`Review all ${bots.length} bots`}
            onClick={() => setView("bots")}
          />
        </SettingRow>
      </SettingsSection>

      <SettingsSection
        heading
        title="Spending limits"
        help="A month's limit, in dollars, for runs on your API key. When one is reached, what it covers stops until next month or until you raise it. Leave it empty for no limit."
        testId="ai-spending-limits"
      >
        <div className="flex flex-col gap-1" data-testid="ai-limit-total">
          <LimitField
            label="All AI together (bots, leads and Create)"
            hint={limitHint("budget:global", "US dollars a month")}
            value={dv["budget:global"]}
            decimal
            onChange={(t) => draft.set("budget:global", t)}
          />
          {overall && overall.budget ? (
            <div className="flex flex-col gap-1 max-w-md">
              <ProgressBar value={Math.min(100, usedPct)} size="sm" />
              <span className={`text-xs ${muted}`}>
                {money(overall.usd)} used this month
              </span>
            </div>
          ) : null}
        </div>
        <div data-testid="ai-limit-per-bot">
          <LimitField
            label="Each bot without its own limit"
            hint={limitHint("limit:perBot", "US dollars a month")}
            value={dv["limit:perBot"]}
            decimal
            onChange={(t) => draft.set("limit:perBot", t)}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        heading
        title="Run limits"
        help="Stops a single run that goes on too long, so a bot can't loop. The run ends with a note saying which limit it hit. A step is one tool use."
        testId="ai-run-limits"
      >
        <LimitField
          label="Steps per run · bots and leads"
          hint={limitHint("limit:steps", "Most bots finish in 3–8")}
          value={dv["limit:steps"]}
          onChange={(t) => draft.set("limit:steps", t)}
        />
        <LimitField
          label="Steps per run · Create"
          hint={limitHint("limit:createSteps", "Building a widget takes more")}
          value={dv["limit:createSteps"]}
          onChange={(t) => draft.set("limit:createSteps", t)}
        />
        <LimitField
          label="Cost per run (US dollars, API key only)"
          hint={limitHint(
            "limit:costPerRun",
            "Stops a run that passes this, whatever its steps",
          )}
          value={dv["limit:costPerRun"]}
          decimal
          onChange={(t) => draft.set("limit:costPerRun", t)}
        />
        <LimitField
          label="Time per run (minutes)"
          hint={limitHint(
            "limit:minutes",
            "Also stops a run stuck waiting on a tool",
          )}
          value={dv["limit:minutes"]}
          onChange={(t) => draft.set("limit:minutes", t)}
        />
      </SettingsSection>

      {followRows.length ? (
        <FollowNewestModal
          rows={followRows}
          models={models}
          onFollow={(chosen) =>
            run(() =>
              save({
                followAsked: true,
                defaults: Object.fromEntries(
                  chosen.map((r) => [r.job, { model: r.to }]),
                ),
              }),
            )
          }
          onKeep={() => run(() => save({ followAsked: true }))}
          onClose={() => setFollowClosed(true)}
        />
      ) : null}

      {ownWindow ? (
        <OwnModelWindow
          server={ownWindow.server || null}
          actions={own}
          onClose={() => setOwnWindow(null)}
        />
      ) : null}

      {confirmApi ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirmApi(false)}
          title="Run AI with your API key?"
          confirmLabel="Use my API key"
          onConfirm={switchToApi}
          onCancel={() => setConfirmApi(false)}
        >
          <div className="flex flex-col gap-3 text-sm" data-testid="ai-switch">
            <span className={strong}>
              These move to your Anthropic API key and are paid from your
              Console credits:
            </span>
            <div className="flex flex-col" role="list">
              {[
                [
                  `${bots.length} ${bots.length === 1 ? "bot" : "bots"}`,
                  ownModelBots.length
                    ? `${bots.length - ownModelBots.length} on the default · ${ownModelBots.length} on their own`
                    : "the default model",
                ],
                [
                  `${leads.length} dashboard ${leads.length === 1 ? "lead" : "leads"}`,
                  "the default model",
                ],
                [`Create (${team.length} roles)`, "their default models"],
              ].map(([name, what]) => (
                <div
                  key={name}
                  role="listitem"
                  className={`flex flex-row justify-between gap-3 py-1.5 border-t ${hairline}`}
                >
                  <span className={strong}>{name}</span>
                  <span className={muted}>{what}</span>
                </div>
              ))}
            </div>
            <span className={`text-xs ${muted}`}>
              A bot with its own model source (in its settings) stays on it.
            </span>
            {onConnectors.length ? (
              <AlertBanner
                variant="warning"
                size="compact"
                message={connectorBotsNote(onConnectors)}
              />
            ) : null}
            {anyOnMostExpensive(ai, models) ? (
              <AlertBanner
                variant="warning"
                size="compact"
                message={expensiveNote(ai, models)}
              />
            ) : null}
            <Checkbox
              label="Use cheaper defaults where you haven't chosen: Haiku for bots and leads, Sonnet for Create"
              checked={useCheaper}
              onChange={setUseCheaper}
            />
            <span className={`text-xs ${muted}`}>
              You can switch back any time. The default models stay as you set
              them.
            </span>
          </div>
        </ConfirmationModal>
      ) : null}
    </AppSettingsPage>
  );
};

/** "Some jobs run on Opus 5.5 by default, …" — the switch dialog's warning. */
function expensiveNote(ai, models) {
  const dear = JOB_ROWS.map(({ job }) =>
    effectiveJobModel(job, ai, models),
  ).find((id) => isMostExpensive(models, id));
  const cheap = (models.find((m) => m.tier === "fast") || {}).value;
  return `Some jobs run on ${shortModel(models, dear)} by default, the most expensive model: ${perRunText(models, dear)}${cheap ? `, against ${perRunText(models, cheap)} on ${shortModel(models, cheap)}` : ""}.`;
}

/**
 * The last characters of a saved key, never the key: "sk-ant-…3f2a".
 * Exported for tests.
 */
export function maskedKey(apiKey) {
  if (typeof apiKey !== "string" || apiKey.length < 12) return null;
  return `${apiKey.slice(0, 7)}…${apiKey.slice(-4)}`;
}

/**
 * The Anthropic API key: says plainly when one is saved (its last
 * characters), with Replace key; with none, a field to add one.
 */
function ApiKeyField({ anthropic, appContext }) {
  const { muted, strong } = useConfigTokens();
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState(null);
  const [replacing, setReplacing] = useState(false);
  const name = anthropic ? anthropic[0] : "Anthropic (AI Assistant)";
  const saved =
    anthropic && anthropic[1] && anthropic[1].credentials
      ? maskedKey(anthropic[1].credentials.apiKey)
      : null;
  const saveKey = () => {
    const { dashApi, credentials, refreshProviders } = appContext;
    if (!key.trim() || !dashApi || !credentials) return;
    setSaving(true);
    setNote(null);
    dashApi.saveProvider(
      credentials.appId,
      name,
      { providerType: "anthropic", credentials: { apiKey: key.trim() } },
      () => {
        setSaving(false);
        setKey("");
        setReplacing(false);
        setNote(anthropic ? "Key replaced." : "Key saved.");
        if (refreshProviders) refreshProviders();
      },
      () => {
        setSaving(false);
        setNote("The key didn't save. Try again.");
      },
    );
  };

  if (anthropic && !replacing) {
    return (
      <div className="flex flex-col gap-1 pl-6" data-testid="ai-api-key">
        <div className="flex flex-row flex-wrap items-center gap-3">
          <StatusBadge state="success" label="Key saved" />
          <span className={`text-sm font-mono ${strong}`}>
            {saved || "sk-ant-…"}
          </span>
          <Button3
            title="Replace key"
            size="sm"
            onClick={() => {
              setReplacing(true);
              setNote(null);
            }}
          />
        </div>
        <span className={`text-xs ${muted}`} role="status">
          {note ||
            `Saved as the "${name}" connection, encrypted on this computer. Manage it on the Connections page too.`}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 pl-6" data-testid="ai-api-key">
      <div className="flex flex-row flex-wrap items-end gap-2">
        <div className="w-80">
          <InputText
            label={anthropic ? "New key" : "Anthropic API key"}
            type="password"
            value={key}
            onChange={(v) => {
              setKey(v);
              setNote(null);
            }}
            placeholder="sk-ant-…"
          />
        </div>
        <Button
          title={saving ? "Saving…" : anthropic ? "Replace key" : "Save key"}
          size="sm"
          disabled={!key.trim() || saving}
          onClick={saveKey}
        />
        {anthropic ? (
          <Button3
            title="Cancel"
            size="sm"
            disabled={saving}
            onClick={() => {
              setReplacing(false);
              setKey("");
            }}
          />
        ) : null}
      </div>
      <span className={`text-xs ${muted}`} role="status">
        {note ||
          (anthropic
            ? `Replaces the saved key (${saved || "sk-ant-…"}). Stored encrypted on this computer.`
            : "No key saved yet. Paste one from the Anthropic Console (API keys). Stored encrypted on this computer.")}
      </span>
    </div>
  );
}

export default AiAssistantSection;
