import React, { useMemo, useState } from "react";
import { Gap, StepRow } from "./WorkflowParts";
import { failOf } from "./workflowModel";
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
 * useCheckStep — a Workflow check step (bot-teams TEAM-018 AC15–AC16,
 * DASH-350; screen map marks 95, 96): + › Check the work adds a check step
 * at that spot that starts on Pick a check (it's saved on its bot once a
 * check is picked); a check row shows its step panel (CheckStepPanel);
 * + New check opens Create on the check's ways for this step, and the
 * check it makes lands on the step.
 *
 * @returns {{ add(at, owner), pick(step), selected(step), pendingAt,
 *   row(i, n), panel, numberShift(i) }}
 */
export function useCheckStep({
  bots = [],
  steps = [],
  sel,
  setSel,
  refresh,
  setRemoved,
  dashboardName = "Dashboard",
  wfName = "Workflow",
  // The line's + above a new check row: (i) => { kinds, onAdd }.
  gap = null,
}) {
  const { checks, reload } = useCheckLibrary();
  const [pending, setPending] = useState(null); // { at, botId, index }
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

  const stepN = () => {
    if (isNew) return pending.at + 1;
    const i = steps.findIndex(
      (s) => s.botId === ownerId && s.k !== "bot" && s.index === index,
    );
    return i + 1 + (pending && pending.at <= i ? 1 : 0);
  };

  const saveBot = async (bot, nextSteps) => {
    const b = botsApi();
    if (!b) return;
    await b.save({ id: bot.id, checks: withSteps(bot, nextSteps) });
    if (refresh) refresh();
  };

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

  const add = (gap, o) => {
    setPending({ at: gap, botId: o.botId, index: o.index });
    setNewFail("back");
    setError(null);
    setDraft(null);
    setSel("newcheck");
  };

  const panel =
    owner && (isNew || step) ? (
      <>
        <CheckStepPanel
          key={isNew ? "new" : `${ownerId}-${index}`}
          n={stepN()}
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
          fail={
            isNew
              ? newFail
              : step && step.kind !== "you"
                ? failOf(step, owner.checks)
                : "back"
          }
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
          canUp={!isNew && index > 0}
          canDown={!isNew && index < ownSteps.length - 1}
          onNewCheck={() => {
            const where = { botId: ownerId, index, insert: isNew };
            const n = stepN();
            openCreate({
              making: {
                kind: "check",
                from: "step",
                step: {
                  label: `${dashboardName} — ${wfName}, step ${n}`,
                  n,
                  workflow: wfName,
                  botId: ownerId,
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
              id: step ? step.id : `step_c${ownSteps.length + 1}`,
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
              id: step ? step.id : `step_c${ownSteps.length + 1}`,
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
          onUp={async () => {
            const next = ownSteps.slice();
            [next[index - 1], next[index]] = [next[index], next[index - 1]];
            await saveBot(owner, next);
            setSel(checkSel(ownerId, index - 1));
          }}
          onDown={async () => {
            const next = ownSteps.slice();
            [next[index + 1], next[index]] = [next[index], next[index + 1]];
            await saveBot(owner, next);
            setSel(checkSel(ownerId, index + 1));
          }}
          onRemove={async () => {
            if (isNew) {
              setPending(null);
              setSel(null);
              return;
            }
            const n = stepN();
            const was = owner.checks || null;
            await saveBot(
              owner,
              ownSteps.filter((_s, i) => i !== index),
            );
            setSel(null);
            if (setRemoved)
              setRemoved({
                text: `Removed step ${n}: ${(step && step.name) || "a check"}.`,
                undo: [{ id: owner.id, checks: was }],
              });
          }}
        />
        {error ? (
          <span className="text-xs" role="alert">
            {error}
          </span>
        ) : null}
      </>
    ) : null;

  return {
    add,
    pending,
    pendingAt: pending ? pending.at : null,
    selected: (s) => s.k === "check" && sel === checkSel(s.botId, s.index),
    pick: (s) =>
      setSel((cur) =>
        cur === checkSel(s.botId, s.index) ? null : checkSel(s.botId, s.index),
      ),
    /**
     * The new check's row at gap `i` (numbered `n`), before step i, under
     * `gap` (the line's + there, as the board draws it).
     */
    row: (i, n) =>
      pending && pending.at === i ? (
        <>
          {gap ? (
            <Gap label={`Add a step before step ${n}`} {...gap(i)} />
          ) : (
            <Gap plus={false} />
          )}
          <StepRow
            step={{
              k: "check",
              name: "New check",
              back: (owner && owner.name) || "the bot before it",
              fail: newFail,
            }}
            n={n}
            selected={sel === "newcheck"}
            onPick={() => setSel("newcheck")}
          />
        </>
      ) : null,
    shift: (i) => (pending && pending.at <= i ? 1 : 0),
    panel,
  };
}
