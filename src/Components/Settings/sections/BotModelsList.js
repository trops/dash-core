import React, { useState } from "react";
import {
  AlertBanner,
  Button,
  Button3,
  Checkbox,
  SegmentedControl,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ModelPicker } from "../ModelPicker";
import { choiceName, choiceNote, choiceOf } from "../aiProviders/ownModels";
import {
  effectiveJobModel,
  isMostExpensive,
  monthText,
  perRunText,
  runsText,
} from "./aiSettingsText";
import {
  defaultName,
  profileChoice,
  readProfileChoice,
} from "../aiProviders/providerProfiles";
import { aiProviderNames } from "../../../utils/aiProviderNames";
import { cleanIpcError } from "../../../utils/errorUtils";

/** The bot's dashboard by name, or "Not on a dashboard". */
const dashboardOf = (b, workspaces) => {
  const ws =
    b.workspaceId == null
      ? null
      : (workspaces || []).find(
          (w) => w && String(w.id) === String(b.workspaceId),
        );
  return ws ? ws.name || "Untitled" : "Not on a dashboard";
};

/** A bot on an AI provider other than Claude (its own OpenAI or xAI key). */
const otherProvider = (b) =>
  !!b.provider && b.provider !== "anthropic" && b.provider !== "claude-code";

/**
 * Settings › AI › Bot models: every bot with what starts it, its model, a
 * run's cost and this month's spending — change one, or tick several and
 * set them all at once. Leads and Create follow Default models.
 */
export const BotModelsList = ({
  ai,
  models,
  bots,
  leads,
  team,
  spending,
  saveBot,
  onChanged,
  onBack,
  // Each bot's dashboard, named under it as the board draws it (DASH-343).
  workspaces = [],
  // The user's own model servers (DASH-360).
  servers = [],
}) => {
  const nameOf = (id) => choiceName(id, models, servers, { follows: true });
  const { muted, strong, hairline, selectedBg } = useConfigTokens();
  const [filter, setFilter] = useState("all");
  const [picked, setPicked] = useState(() => new Set());
  const [bulkModel, setBulkModel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!ai) return <span className={`text-sm ${muted}`}>Loading…</span>;

  const defaultModel = effectiveJobModel("bots", ai, models);
  const profiles = ai.profiles || [];
  const profileOf = (b) => profiles.find((p) => p.id === b.aiProfile) || null;
  const jobDefault = (job) =>
    defaultName(
      profileChoice(ai.defaults[job] && ai.defaults[job].aiProfile) ||
        effectiveJobModel(job, ai, models),
      { ai, models, servers },
    );
  // "Bots default · Latest Haiku · now Haiku 5.5": first in every picker.
  const defaultChoice = {
    value: "",
    label: `Bots default (${jobDefault("bots")})`,
    description: [
      choiceName(defaultModel, models, servers),
      choiceNote(defaultModel, models),
    ]
      .filter((x) => x && x !== "exact version")
      .join(" · "),
  };
  const hasOwn = (b) => !!(b.model || b.aiProfile || b.provider);
  const own = bots.filter(hasOwn);
  const shown =
    filter === "own"
      ? own
      : filter === "default"
        ? bots.filter((b) => !hasOwn(b))
        : bots;
  const spentRows = (spending && spending.bots) || [];
  // Claude models only fit bots on Claude: a bot on another AI provider
  // keeps its model, set in its own settings.
  const pickable = shown.filter((b) => !otherProvider(b));
  const allPicked =
    pickable.length > 0 && pickable.every((b) => picked.has(b.id));
  const somePicked = pickable.some((b) => picked.has(b.id));

  const setOne = (id, on) => {
    const next = new Set(picked);
    if (on) next.add(id);
    else next.delete(id);
    setPicked(next);
  };

  const apply = async (ids, choice) => {
    const aiProfile = readProfileChoice(choice);
    const had = (id) => !!(bots.find((b) => b.id === id) || {}).aiProfile;
    setBusy(true);
    setError(null);
    try {
      for (const id of ids) {
        await saveBot(
          aiProfile
            ? { id, aiProfile }
            : {
                id,
                model: choice || null,
                ...(had(id) ? { aiProfile: null } : {}),
              },
        );
      }
      setPicked(new Set());
    } catch (err) {
      setError(cleanIpcError(err && err.message) || "That didn't save.");
    } finally {
      // Those saved before one that couldn't be, too.
      if (onChanged) await onChanged();
      setBusy(false);
    }
  };

  const leadsOwn = leads.filter((l) => l.model || l.aiProfile).length;
  const leadModel = effectiveJobModel("leads", ai, models);

  return (
    <div className="flex flex-col gap-4" data-testid="bot-models">
      <div>
        <Button3 title="‹ AI models" size="sm" onClick={onBack} />
      </div>
      <SubHeading as="h1" title="Bot models" padding={false} />
      <span className={`text-sm ${muted}`}>
        Each bot&apos;s model in one place. Tick bots to change several at once.
        Costs are estimates for one run on an API key.
      </span>
      <SegmentedControl
        ariaLabel="Show"
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setPicked(new Set());
        }}
        options={[
          { value: "all", label: `All · ${bots.length}` },
          {
            value: "default",
            label: `Default model · ${bots.length - own.length}`,
          },
          { value: "own", label: `Own model · ${own.length}` },
        ]}
      />

      {error ? (
        <AlertBanner variant="error" size="compact" message={error} />
      ) : null}

      {/* The model picker for the ticked bots, always on as the board
          draws it (DASH-343); greyed until a bot is ticked. */}
      <div
        className={`flex flex-row flex-wrap items-center gap-3 rounded-lg px-3 py-2 ${picked.size ? selectedBg : ""}`}
        data-testid="bot-models-bulk"
      >
        <span className={`text-sm font-medium flex-1 ${strong}`}>
          {picked.size
            ? `${picked.size} ${picked.size === 1 ? "bot" : "bots"} selected`
            : "No bots selected"}
        </span>
        <span className={`text-sm ${muted}`}>Set them to</span>
        <div className="w-56">
          <ModelPicker
            ariaLabel="Model for the selected bots"
            models={models}
            value={bulkModel}
            onChange={setBulkModel}
            profiles={profiles}
            servers={servers}
            ownModels={false}
            first={[defaultChoice]}
            disabled={!picked.size}
          />
        </div>
        <Button
          title={
            busy ? "Saving…" : picked.size ? `Apply to ${picked.size}` : "Apply"
          }
          size="sm"
          disabled={busy || !picked.size}
          onClick={() => apply([...picked], bulkModel)}
        />
      </div>

      <div
        className={`flex flex-col rounded-lg border ${hairline}`}
        role="table"
      >
        <div
          role="row"
          className={`flex flex-row items-center gap-3 px-3 py-2 text-xs font-medium ${muted}`}
        >
          <span className="flex-1">
            <Checkbox
              label={
                somePicked && !allPicked
                  ? "Select all · some selected"
                  : "Select all"
              }
              checked={allPicked}
              onChange={(on) =>
                setPicked(on ? new Set(pickable.map((b) => b.id)) : new Set())
              }
            />
          </span>
          <span className="w-40">Runs</span>
          <span className="w-56">Model</span>
          <span className="w-16 text-right">Per run</span>
          <span className="w-28 text-right">This month</span>
        </div>
        {shown.map((b) => {
          const other = otherProvider(b);
          // On a server of the user's own, by itself or by default.
          const onOwn = other && /^aip_/.test(b.provider);
          const profile = profileOf(b);
          const model = profile
            ? choiceOf(profile.provider, profile.model)
            : other
              ? choiceOf(b.provider, b.model)
              : b.model || defaultModel;
          const free = onOwn || /^aip_/.test(model || "");
          const row = spentRows.find((r) => r.id === b.id);
          const limit =
            row && row.budget !== null && row.budget !== undefined
              ? row.budget
              : ai.limits.perBot;
          return (
            <div
              key={b.id}
              role="row"
              className={`flex flex-row items-center gap-3 px-3 py-2 border-t ${hairline} ${picked.has(b.id) ? selectedBg : ""}`}
              data-testid={`bot-models-row-${b.id}`}
            >
              <span
                className={`flex-1 min-w-0 flex flex-col truncate text-sm ${strong}`}
              >
                {other ? (
                  <span className="pl-6">{b.name}</span>
                ) : (
                  <Checkbox
                    label={b.name}
                    checked={picked.has(b.id)}
                    onChange={(on) => setOne(b.id, on)}
                  />
                )}
                <span className={`pl-6 text-xs ${muted}`}>
                  {dashboardOf(b, workspaces)}
                </span>
              </span>
              <span className={`w-40 text-xs ${muted}`}>{runsText(b)}</span>
              <span className="w-56 flex flex-row items-center gap-2">
                {isMostExpensive(models, model) ? (
                  <StatusBadge state="warning" label="Most expensive" />
                ) : null}
                {other ? (
                  <span className={`flex-1 min-w-0 text-xs ${muted}`}>
                    {`${onOwn ? nameOf(model || `${b.provider}/`) : `${aiProviderNames(b.provider).name}${b.model ? ` · ${b.model}` : ""}`} — set in its settings`}
                  </span>
                ) : (
                  <span className="flex-1 min-w-0">
                    <ModelPicker
                      ariaLabel={`${b.name} model`}
                      models={models}
                      value={profileChoice(b.aiProfile) || b.model || ""}
                      profiles={profiles}
                      servers={servers}
                      ownModels={false}
                      onChange={(v) => apply([b.id], v)}
                      first={[defaultChoice]}
                    />
                  </span>
                )}
              </span>
              <span className={`w-16 text-right text-xs ${muted}`}>
                {free ? "Free" : perRunText(models, model, "")}
              </span>
              <span className={`w-28 text-right text-xs ${muted}`}>
                {monthText(row ? row.usd : 0, limit)}
              </span>
            </div>
          );
        })}
        {!shown.length ? (
          <span className={`px-3 py-3 text-sm border-t ${hairline} ${muted}`}>
            No bots here.
          </span>
        ) : null}
        <div
          role="row"
          className={`flex flex-row items-center gap-3 px-3 py-2 border-t ${hairline}`}
          data-testid="bot-models-leads"
        >
          <span className={`flex-1 text-sm font-medium ${strong}`}>
            Dashboard leads · {leads.length}
          </span>
          <span className={`w-40 text-xs ${muted}`}>
            When you ask a dashboard
          </span>
          <span className={`w-56 text-xs ${muted}`}>
            {leadsOwn
              ? `${leads.length - leadsOwn} use the default · ${jobDefault("leads")} · ${leadsOwn} ${leadsOwn === 1 ? "picks its" : "pick their"} own`
              : `All use the default · ${jobDefault("leads")}`}
          </span>
          <span className={`w-16 text-right text-xs ${muted}`}>
            {/^aip_/.test(leadModel || "")
              ? "Free"
              : perRunText(models, leadModel, "")}
          </span>
          <span className={`w-28 text-right text-xs ${muted}`}>
            In the total
          </span>
        </div>
        <div
          role="row"
          className={`flex flex-row items-center gap-3 px-3 py-2 border-t ${hairline}`}
          data-testid="bot-models-create"
        >
          <span className={`flex-1 text-sm font-medium ${strong}`}>
            Create (Dash team) · {team.length} roles
          </span>
          <span className={`w-40 text-xs ${muted}`}>When you use Create</span>
          <span className={`w-56 text-xs ${muted}`}>Set in Default models</span>
          <span className="w-16" />
          <span className={`w-28 text-right text-xs ${muted}`}>
            In the total
          </span>
        </div>
      </div>
    </div>
  );
};

export default BotModelsList;
