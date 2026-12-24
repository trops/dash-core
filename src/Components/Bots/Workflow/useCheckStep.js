import React, { useMemo, useState } from "react";
import { checkPlace, failOf, movedCheck, newStepId } from "./workflowModel";
import { BackToBot, StopStepPanel } from "./BotStepPanel";
import { CheckStepPanel } from "./CheckStepPanel";
import { checkLibraryApi, useCheckLibrary } from "../../Checks/CheckParts";
import { openCreate } from "../../../utils/openCreate";

export const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const ON_FAIL = { back: "retry", ask: "you", stop: "stop", keep: "keep" };
const isLead = (b) => !!b && (b.role === "lead" || b.system === "dash-team");

/** "check:<botId>:<index>" — a check step's selection. */
export const checkSel = (botId, index) => `check:${botId}:${index}`;

/** The bot and index a selection names, or null. */
export function parseCheckSel(sel) {
  const m = /^check:(.+):(\d+)$/.exec(String(sel || ""));
  return m ? { botId: m[1], index: Number(m[2]) } : null;
}

/** Which tab a saved step opens on (Pick a check unless it's its own). */
export function modeOf(step) {
  if (!step || step.libraryId) return "lib";
  if (step.kind === "reviewer") return "bot";
  if (step.check && step.check.kind === "command") return "cmd";
  return "lib";
}

/** A bot's checks with its steps swapped / changed / taken out. */
export function withSteps(bot, steps) {
  const c = bot.checks || {};
  return steps.length
    ? {
        onFail: "retry",
        maxTries: 3,
        handsOn: "answer",
        ...c,
        steps,
      }
    : null;
}

/** The required fields of a library check still empty, by label. */
const emptyFields = (check, values = {}) =>
  ((check && check.inputs) || [])
    .filter(
      (i) => i.required && !String(values[i.key] ?? i.default ?? "").trim(),
    )
    .map((i) => i.label);

/**
 * useCheckStep — a bot's check or stop, open in the Workflow's panel
 * (bot-teams TEAM-018 AC15–AC16, AC18; screen map marks 95, 96, 99), with a
 * way back to its bot. Adding a check starts on Pick a check (it's saved on
 * its bot, at the end of its checks, once a check is picked; going back
 * first adds nothing); + New check opens Create on the check's ways, and the
 * check it makes lands on the bot.
 *
 * @param {(id, patch) => Promise} edit  saves some of a bot (useBotEdits)
 * @returns {{ add(bot), panel, ownerId }}
 */
export function useCheckStep({
  bots = [],
  steps = [],
  sel,
  setSel,
  refresh,
  edit,
  setRemoved,
  dashboardName = "Dashboard",
  wfName = "Workflow",
}) {
  const { checks, reload } = useCheckLibrary();
  const [pending, setPending] = useState(null); // { botId, index }
  const [justMade, setJustMade] = useState(null);
  const [newFail, setNewFail] = useState("back");
  const [error, setError] = useState(null);
  // A picked check whose required fields aren't filled in yet: not saved.
  const [draft, setDraft] = useState(null); // { sel, check, values }

  const byId = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);
  const at = parseCheckSel(sel);
  const isNew = sel === "newcheck" && !!pending;
  const ownerId = isNew ? pending.botId : at ? at.botId : null;
  const owner = ownerId ? byId.get(ownerId) || null : null;
  const index = isNew ? pending.index : at ? at.index : null;
  const ownSteps = (owner && owner.checks && owner.checks.steps) || [];
  const step = !isNew && owner ? ownSteps[index] || null : null;
  const filling = draft && draft.sel === sel ? draft : null;

  const ownChecks = ownSteps.filter((s) => s.kind !== "you").length;
  const ownerName = (owner && owner.name) || "Bot";
  const place = isNew
    ? `${ownerName} · check ${ownChecks + 1} of ${ownChecks + 1}`
    : checkPlace(steps, ownerId, index);

  const saveBot = (bot, nextSteps) =>
    edit(bot.id, { checks: withSteps(bot, nextSteps) });

  const put = async ({ botId, index: idx, insert, libraryId, values = {} }) => {
    const api = checkLibraryApi();
    if (!api) return null;
    const r = (await api.putOnStep({
      botId,
      index: idx,
      insert,
      libraryId,
      values,
      // A new step's If it fails, picked before its check.
      ...(insert && newFail !== "back" ? { onFail: ON_FAIL[newFail] } : {}),
    })) || { error: "It couldn't be put on the step." };
    if (r.error) {
      setError(r.error);
      return null;
    }
    setError(null);
    setDraft(null);
    setPending(null);
    if (refresh) refresh();
    reload();
    setSel(checkSel(botId, r.index));
    return r;
  };

  const add = (bot) => {
    const n = ((bot.checks && bot.checks.steps) || []).length;
    setPending({ botId: bot.id, index: n });
    setNewFail("back");
    setError(null);
    setDraft(null);
    setSel("newcheck");
  };

  const back = () => {
    setPending(null);
    setDraft(null);
    setSel(`bot:${ownerId}`);
  };
  const moveTo = (to) => {
    edit(owner.id, { checks: movedCheck(owner.checks, index, to) });
    setSel(checkSel(ownerId, to));
  };
  const remove = () => {
    if (isNew) return back();
    const was = owner.checks || null;
    const what = step.kind === "you" ? "stop" : "check";
    setSel(`bot:${ownerId}`);
    if (setRemoved)
      setRemoved({
        text: `Removed ${ownerName}'s ${what}: ${step.name || `a ${what}`}.`,
        undo: [{ id: owner.id, checks: was }],
      });
    return saveBot(
      owner,
      ownSteps.filter((_s, i) => i !== index),
    );
  };
  const footer = {
    canUp: !isNew && index > 0,
    canDown: !isNew && index < ownSteps.length - 1,
    onUp: () => moveTo(index - 1),
    onDown: () => moveTo(index + 1),
    onRemove: remove,
  };

  const stopPanel =
    owner && step && step.kind === "you" ? (
      <>
        <BackToBot name={ownerName} onBack={back} />
        <StopStepPanel
          key={`${ownerId}-${index}`}
          place={place}
          name={step.name || "You approve"}
          onName={(name) => {
            const next = ownSteps.slice();
            next[index] = { ...step, name };
            return saveBot(owner, next);
          }}
          {...footer}
        />
      </>
    ) : null;

  const checkPanel =
    owner && (isNew || (step && !stopPanel)) ? (
      <>
        <BackToBot name={ownerName} onBack={back} />
        <CheckStepPanel
          key={isNew ? "new" : `${ownerId}-${index}`}
          {...footer}
          place={place}
          title={isNew ? "New check" : (step && step.name) || "Check"}
          mode={modeOf(step)}
          checks={checks}
          picked={
            filling ? filling.check.id : step ? step.libraryId || null : null
          }
          values={filling ? filling.values : (step && step.values) || {}}
          missing={filling ? emptyFields(filling.check, filling.values) : null}
          onFilled={() => {
            if (!filling || emptyFields(filling.check, filling.values).length)
              return;
            put({
              botId: ownerId,
              index,
              insert: isNew,
              libraryId: filling.check.id,
              values: filling.values,
            });
          }}
          justMade={justMade}
          command={
            step && step.check && step.check.kind === "command"
              ? step.check.command || ""
              : ""
          }
          reviewBotId={step && step.kind === "reviewer" ? step.botId : ""}
          reviewBots={bots.filter((b) => b.id !== ownerId && !isLead(b))}
          fail={isNew ? newFail : step ? failOf(step, owner.checks) : "back"}
          backTo={owner.name || "the bot before it"}
          backOptions={[
            owner,
            ...bots.filter((b) => b.id !== ownerId && !isLead(b)),
          ].map((b) => ({ value: b.id, label: b.name || b.id }))}
          backValue={(step && step.backTo) || ownerId}
          onBackTo={async (id) => {
            if (isNew || !step) return;
            const next = ownSteps.slice();
            const { backTo: _b, ...rest } = step;
            next[index] = id && id !== ownerId ? { ...rest, backTo: id } : rest;
            await saveBot(owner, next);
          }}
          onNewCheck={() => {
            const where = { botId: ownerId, index, insert: isNew };
            openCreate({
              making: {
                kind: "check",
                from: "step",
                step: {
                  label: `${dashboardName} — ${wfName}, ${ownerName}'s checks`,
                  workflow: wfName,
                  botId: ownerId,
                  botName: ownerName,
                },
              },
              onCheckMade: (check) => {
                setJustMade(check.id);
                put({ ...where, libraryId: check.id });
              },
            });
          }}
          onPick={(x) => {
            const values =
              (step && step.libraryId === x.id && step.values) || {};
            setError(null);
            if (emptyFields(x, values).length) {
              setDraft({ sel, check: x, values });
              return;
            }
            setDraft(null);
            put({
              botId: ownerId,
              index,
              insert: isNew,
              libraryId: x.id,
              values,
            });
          }}
          onValue={(key, v) => {
            if (filling) {
              setDraft({ ...filling, values: { ...filling.values, [key]: v } });
              return null;
            }
            return step && step.libraryId
              ? put({
                  botId: ownerId,
                  index,
                  insert: false,
                  libraryId: step.libraryId,
                  values: { ...(step.values || {}), [key]: v },
                })
              : null;
          }}
          onCommand={async (command) => {
            const s = {
              ...(step || {}),
              id: step ? step.id : newStepId(ownSteps),
              kind: "check",
              name: step && !step.libraryId ? step.name : "Command passes",
              check: {
                kind: "command",
                command,
                timeoutSec: 600,
                passWhen: { type: "exit0" },
              },
            };
            delete s.libraryId;
            delete s.values;
            delete s.botId;
            const next = ownSteps.slice();
            if (isNew) next.splice(index, 0, s);
            else next[index] = s;
            setPending(null);
            await saveBot(owner, next);
            setSel(checkSel(ownerId, index));
          }}
          onReviewer={async (botId) => {
            const s = {
              id: step ? step.id : newStepId(ownSteps),
              kind: "reviewer",
              name: "Review approved",
              botId,
              ...(step && step.onFail ? { onFail: step.onFail } : {}),
            };
            const next = ownSteps.slice();
            if (isNew) next.splice(index, 0, s);
            else next[index] = s;
            setPending(null);
            await saveBot(owner, next);
            setSel(checkSel(ownerId, index));
          }}
          onFail={async (f) => {
            if (isNew) {
              setNewFail(f);
              return;
            }
            if (!ON_FAIL[f] || !step) return;
            const next = ownSteps.slice();
            next[index] = { ...step, onFail: ON_FAIL[f] };
            await saveBot(owner, next);
          }}
        />
        {error ? (
          <span className="text-xs" role="alert">
            {error}
          </span>
        ) : null}
      </>
    ) : null;

  // The bot its panel belongs to: that bot's row shows as picked.
  return { add, panel: stopPanel || checkPanel, ownerId };
}
