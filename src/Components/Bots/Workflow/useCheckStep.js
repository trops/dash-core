import React, { useEffect, useMemo, useState } from "react";
import {
  checkPlace,
  checksOf,
  failOf,
  movedCheck,
  newStepId,
} from "./workflowModel";
import { triesOf } from "./stepFlowModel";
import { BackToBot, StopStepPanel } from "./BotStepPanel";
import { AddCheckPanel, CheckPage } from "./CheckStepPanel";
import { duplicateOf, whatOf } from "../../Checks/checkLibraryView";
import { checkLibraryApi, useCheckLibrary } from "../../Checks/CheckParts";
import { useToolSources } from "../TrackerSetting";
import { firstValues, lacksProvider } from "./checkProviders";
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

const commandCheck = (command) => ({
  kind: "command",
  command,
  timeoutSec: 600,
  passWhen: { type: "exit0" },
});

/** The command a check runs, as a setting this bot can change. */
const commandInput = (command) => ({
  key: "command",
  label: "Command",
  default: command || "",
  required: true,
});

/** A check's settings: its command when it's one of yours, and its inputs. */
const settingsOf = (check) => {
  const inputs = (check && check.inputs) || [];
  return check &&
    check.source !== "package" &&
    check.kind === "command" &&
    !inputs.some((i) => i.key === "command")
    ? [commandInput((check.check || {}).command), ...inputs]
    : inputs;
};

/** What it checks. A command is shown whole under Settings, not repeated. */
const whatFor = (check) =>
  !String(check.what || "").trim() && (check.check || {}).kind === "command"
    ? "Runs the command below on the work. It stops and fails at the first line that fails."
    : whatOf(check);

/** The required fields of a library check still empty, by label. */
const emptyIn = (inputs, values = {}, sources = null) =>
  inputs
    .filter((i) => {
      const v = String(values[i.key] ?? i.default ?? "").trim();
      return (i.required && !v) || lacksProvider(i, v, sources);
    })
    .map((i) => i.label);

const emptyFields = (check, values, sources) =>
  emptyIn(settingsOf(check), values, sources);

/** Whether `name` is a new name for one of yours in the library. */
const newName = (check, name) =>
  !!check &&
  check.source === "yours" &&
  name !== undefined &&
  name.trim() !== check.name;

/** Renaming one other steps use renames it there too; else null. */
const nameNoteOf = (check, name, here = 0) => {
  const others = newName(check, name) ? (check.used || []).length - here : 0;
  if (others < 1) return null;
  return `${others} other ${others === 1 ? "step uses" : "steps use"} this check: the name changes there too.`;
};

/** A package's check is read only here, as in Settings (CHK-007). */
const isFixed = (check) => !!check && check.source === "package";

/**
 * useCheckStep — a bot's check or stop, open in the Workflow's panel
 * (bot-teams TEAM-018 AC15, AC16, AC18, AC22; screen map marks 95, 96, 99),
 * with a way back to its bot. A new check is picked from a list, then its own
 * page shows; it's on its bot, at the end of its checks, only on Add check.
 * + New check opens Create on the check's ways, and the check it makes opens
 * on its page to be added.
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
  picked,
  addBot = null,
}) {
  const { checks, reload } = useCheckLibrary();
  const [pending, setPending] = useState(null); // { botId, index }
  const [justMade, setJustMade] = useState(null);
  // A new check's If it fails, and the bot it's sent back to.
  const [newFail, setNewFail] = useState("back");
  const [newBackTo, setNewBackTo] = useState(null);
  const [newAskIn, setNewAskIn] = useState(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState(null);
  // The check picked for a new one. Nothing is on the bot until Add check
  // (AC22); `open`: its page shows, else the list.
  const [draft, setDraft] = useState(null); // { check, values, open }

  // Changes to a check that's on the bot, until Save (AC23).
  const [edits, setEdits] = useState(null); // { id, values?, fail?, backTo?, judge? }

  const byId = useMemo(() => new Map(bots.map((b) => [b.id, b])), [bots]);
  const at = parseCheckSel(sel);
  const isNew = sel === "newcheck" && !!pending;
  const ownerId = isNew ? pending.botId : at ? at.botId : null;
  const owner = ownerId ? byId.get(ownerId) || null : null;
  const index = isNew ? pending.index : at ? at.index : null;
  const ownSteps = (owner && owner.checks && owner.checks.steps) || [];
  const step = !isNew && owner ? ownSteps[index] || null : null;
  const ownerName = (owner && owner.name) || "Bot";
  const sources = useToolSources(owner ? owner.workspaceId : null);
  const place = isNew
    ? `${ownerName} · new check`
    : checkPlace(steps, ownerId, index);

  const saveBot = (bot, nextSteps) =>
    edit(bot.id, { checks: withSteps(bot, nextSteps) });

  // The check or stop just added (AC20): its row is highlighted in the bot's list
  // until something else is picked or its order changes.
  const [added, setAdded] = useState(null); // { botId, index }
  useEffect(() => {
    setAdded((a) => (a && sel !== `bot:${a.botId}` ? null : a));
    if (!parseCheckSel(sel)) setEdits(null);
  }, [sel]);
  const { setDirty, jump } = picked;
  const showAdded = (botId, i) => {
    setAdded({ botId, index: i });
    setSel(`bot:${botId}`);
  };

  // A library check on the bot: added, or one of its own with new values.
  const put = async ({ insert, libraryId, values = {}, onFail }) => {
    const api = checkLibraryApi();
    if (!api) return null;
    const r = (await api.putOnStep({
      botId: ownerId,
      index,
      insert,
      libraryId,
      values,
      ...(onFail ? { onFail } : {}),
    })) || { error: "It couldn't be put on the step." };
    setError(r.error || null);
    if (r.error) return null;
    if (refresh) await refresh();
    reload();
    return r;
  };

  // If it fails, as a new check's step keeps it.
  const newRules = () => ({
    ...(newFail !== "back" ? { onFail: ON_FAIL[newFail] } : {}),
    ...(newFail === "back" && newBackTo && newBackTo !== ownerId
      ? { backTo: newBackTo }
      : {}),
    ...(newFail === "ask" && newAskIn ? { askIn: newAskIn } : {}),
  });
  // Rename one of yours in the library. False: why not is shown.
  const rename = async (check, name) => {
    const api = checkLibraryApi();
    const r = api ? await api.save({ ...check, name: name.trim() }) : null;
    if (r && !r.error) return true;
    setError((r && r.error) || "It couldn't be renamed.");
    return false;
  };

  const addPicked = async () => {
    const { onFail, ...more } = newRules();
    if (
      newName(draft.check, draft.name) &&
      !(await rename(draft.check, draft.name))
    )
      return;
    const r = await put({
      insert: true,
      libraryId: draft.check.id,
      values: draft.values,
      onFail,
    });
    if (!r) return;
    if (Object.keys(more).length) {
      const fresh = (await botsApi().get(ownerId)) || owner;
      await saveBot(
        fresh,
        fresh.checks.steps.map((s, i) =>
          i === r.index ? { ...s, ...more } : s,
        ),
      );
    }
    showAdded(ownerId, r.index);
  };
  const addOwn = (s) => {
    const next = ownSteps.slice();
    next.splice(index, 0, { id: newStepId(ownSteps), ...s, ...newRules() });
    showAdded(ownerId, index);
    return saveBot(owner, next);
  };

  const add = (bot) => {
    const n = ((bot.checks && bot.checks.steps) || []).length;
    setPending({ botId: bot.id, index: n });
    setNewFail("back");
    setNewBackTo(null);
    setNewAskIn(null);
    setQuery("");
    setError(null);
    setDraft(null);
    setSel("newcheck");
  };

  const back = () => {
    if (isNew) {
      setPending(null);
      setDraft(null);
    }
    setError(null);
    setSel(`bot:${ownerId}`);
  };
  const moveTo = (to) => {
    edit(owner.id, { checks: movedCheck(owner.checks, index, to) });
    // Its unsaved changes go with it.
    jump(checkSel(ownerId, to));
  };
  // From its own panel, or the trash on its row in the bot's list.
  const removeAt = (bot, i) => {
    const own = (bot.checks && bot.checks.steps) || [];
    const s = own[i];
    if (!s) return null;
    const what = s.kind === "you" ? "stop" : "check";
    setAdded(null);
    setDirty(false);
    setSel(`bot:${bot.id}`);
    if (setRemoved)
      setRemoved({
        text: `Removed ${bot.name || "Bot"}'s ${what}: ${s.name || `a ${what}`}.`,
        undo: [{ id: bot.id, checks: bot.checks || null }],
      });
    return saveBot(
      bot,
      own.filter((_s, x) => x !== i),
    );
  };
  const footer = {
    canUp: index > 0,
    canDown: index < ownSteps.length - 1,
    onUp: () => moveTo(index - 1),
    onDown: () => moveTo(index + 1),
    onRemove: () => removeAt(owner, index),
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
          askIn={step.askIn || null}
          onAskIn={(askIn) => {
            const next = ownSteps.slice();
            next[index] = { ...step, askIn: askIn || undefined };
            return saveBot(owner, next);
          }}
          dashOnly={!!step.dashOnly}
          onDashOnly={(on) => {
            const next = ownSteps.slice();
            next[index] = { ...step, dashOnly: on || undefined };
            return saveBot(owner, next);
          }}
          {...footer}
        />
      </>
    ) : null;

  // The check on the bot, with its unsaved changes over what's saved.
  const own = !!step && step.kind !== "you";
  const isCommand =
    own && !step.libraryId && !!step.check && step.check.kind === "command";
  const now = own && edits && edits.id === `${ownerId}:${step.id}` ? edits : {};
  // By name too: the library may still say a removed step's id is used.
  const usedHere = (u) =>
    u.botId === ownerId && u.stepId === step.id && u.stepName === step.name;
  const entry = now.copy
    ? now.copy
    : own && !isCommand
      ? (checks || []).find((c) =>
          step.libraryId
            ? c.id === step.libraryId
            : (c.used || []).some(usedHere),
        ) || null
      : null;
  const ownInputs = isCommand
    ? [commandInput(step.check.command)]
    : settingsOf(entry);
  const saved = own
    ? {
        fail: failOf(step, owner.checks),
        backTo: step.backTo || ownerId,
        judge: step.botId || "",
        askIn: step.askIn || null,
        values: Object.fromEntries(
          ownInputs.map((i) => [
            i.key,
            String((step.values || {})[i.key] ?? i.default ?? ""),
          ]),
        ),
      }
    : null;
  const shown = saved && {
    ...saved,
    ...now,
    values: { ...saved.values, ...now.values },
  };
  const isChanged = (k) =>
    JSON.stringify(shown[k]) !== JSON.stringify(saved[k]);
  const newValues =
    own && ownInputs.some((i) => shown.values[i.key] !== saved.values[i.key]);
  const renamed = own && newName(entry, now.name);
  const dirty =
    own &&
    (!!now.copy ||
      renamed ||
      newValues ||
      ["fail", "backTo", "judge", "askIn"].some(isChanged));
  useEffect(() => setDirty(dirty), [dirty, setDirty]);
  const patchOwn = (p) =>
    setEdits({
      ...now,
      ...p,
      id: `${ownerId}:${step.id}`,
      values: { ...now.values, ...p.values },
    });

  // A copy of yours in the library, or null with why not (as in Settings).
  const duplicate = async (check) => {
    const api = checkLibraryApi();
    const r = api ? await api.save(duplicateOf(check)) : null;
    if (!r || r.error || !r.check) {
      setError((r && r.error) || "It couldn't be duplicated.");
      return null;
    }
    setError(null);
    setJustMade(r.check.id);
    reload();
    return r.check;
  };

  const saveOwn = async () => {
    let bot = owner;
    if (renamed && !(await rename(entry, now.name))) return;
    if ((newValues || renamed || now.copy) && !isCommand) {
      const changed = ownInputs.filter(
        (i) => shown.values[i.key] !== saved.values[i.key],
      );
      const r = await put({
        insert: false,
        libraryId: now.copy ? now.copy.id : step.libraryId || entry.id,
        values: {
          ...(step.values || {}),
          ...Object.fromEntries(
            changed.map((i) => [i.key, shown.values[i.key]]),
          ),
        },
      });
      if (!r) return;
      bot = (await botsApi().get(ownerId)) || owner;
    }
    const patch = {
      ...(isChanged("fail") ? { onFail: ON_FAIL[shown.fail] } : {}),
      ...(isChanged("backTo")
        ? { backTo: shown.backTo === ownerId ? undefined : shown.backTo }
        : {}),
      ...(isChanged("judge") ? { botId: shown.judge } : {}),
      ...(isChanged("askIn") ? { askIn: shown.askIn || undefined } : {}),
      ...(isCommand && newValues
        ? { check: { ...step.check, command: shown.values.command.trim() } }
        : {}),
    };
    if (Object.keys(patch).length)
      await saveBot(
        bot,
        bot.checks.steps.map((s, i) => (i === index ? { ...s, ...patch } : s)),
      );
    setEdits(null);
    setDirty(false);
    showAdded(ownerId, index);
  };

  const judges = bots.filter((b) => b.id !== ownerId && !isLead(b));
  const names = steps.filter((s) => s.k === "bot");
  const nextBot = names[names.findIndex((s) => s.botId === ownerId) + 1];
  const nextCheck = checksOf(steps, ownerId).find((s) => s.index > index);
  const failProps = owner && {
    about: {
      name: ownerName,
      tries: triesOf(owner),
      nextCheck: nextCheck ? nextCheck.name : null,
      nextBot: nextBot ? nextBot.name : null,
    },
    askIn: shown ? shown.askIn : newAskIn,
    onAskIn: shown ? (askIn) => patchOwn({ askIn }) : setNewAskIn,
    fail: shown ? shown.fail : newFail,
    onFail: shown ? (fail) => patchOwn({ fail }) : setNewFail,
    backTo: shown ? shown.backTo : newBackTo || ownerId,
    backOptions: [owner, ...judges].map((b) => ({
      value: b.id,
      label: b.name || b.id,
    })),
    onBackTo: shown
      ? (id) => patchOwn({ backTo: id || ownerId })
      : setNewBackTo,
  };

  const pick = (check) =>
    setDraft((d) => ({
      check,
      values:
        d && d.check.id === check.id ? d.values : firstValues(check, sources),
      open: true,
    }));
  // A bot's verdict › + Make a new bot: Create, then it's the one picked.
  const newJudge = addBot
    ? (pickIt) =>
        addBot({
          onMade: async (bot) => {
            if (refresh) await refresh();
            if (bot) pickIt(bot.id);
          },
        })
    : null;
  const newCheck = () =>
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
      // Its page, to add it from.
      onCheckMade: (check) => {
        setJustMade(check.id);
        reload();
        pick(check);
      },
    });

  const errorLine = error ? (
    <span className="text-xs" role="alert">
      {error}
    </span>
  ) : null;

  const addPanel =
    owner && isNew ? (
      draft && draft.open ? (
        <>
          <BackToBot
            name="All checks"
            onBack={() => {
              setError(null);
              setDraft({ ...draft, open: false });
            }}
          />
          <CheckPage
            key={draft.check.id}
            place={place}
            title={draft.name ?? (draft.check.name || "Check")}
            onName={
              draft.check.source === "yours"
                ? (name) => setDraft((d) => ({ ...d, name }))
                : null
            }
            nameNote={nameNoteOf(draft.check, draft.name)}
            check={draft.check}
            what={whatFor(draft.check)}
            inputs={settingsOf(draft.check)}
            readOnly={isFixed(draft.check)}
            onDuplicate={async () => {
              const check = await duplicate(draft.check);
              // Its page, with what was filled in, to add it from.
              if (check) setDraft({ ...draft, check, name: undefined });
            }}
            sources={sources}
            values={draft.values}
            missing={emptyFields(draft.check, draft.values, sources)}
            failProps={failProps}
            onValue={(key, v) =>
              setDraft((d) => ({ ...d, values: { ...d.values, [key]: v } }))
            }
            onAdd={addPicked}
            onCancel={back}
          />
          {errorLine}
        </>
      ) : (
        <>
          <BackToBot name={ownerName} onBack={back} />
          <AddCheckPanel
            botName={ownerName}
            checks={checks}
            seen={draft ? draft.check.id : null}
            justMade={justMade}
            query={query}
            onQuery={setQuery}
            reviewBots={judges}
            failProps={failProps}
            onNewCheck={newCheck}
            onNewBot={newJudge}
            onPick={pick}
            onCancel={back}
            onAddCommand={(command) =>
              addOwn({
                kind: "check",
                name: "Command passes",
                check: commandCheck(command),
              })
            }
            onAddReviewer={(botId) =>
              addOwn({ kind: "reviewer", name: "Review approved", botId })
            }
          />
        </>
      )
    ) : null;

  // One of the bot's: from the library (by its id, or where it's used), a
  // command, or a bot's verdict.
  const ownMissing = own ? emptyIn(ownInputs, shown.values, sources) : [];
  const ownPanel =
    owner && own ? (
      <>
        <BackToBot name={ownerName} onBack={back} />
        <CheckPage
          key={`${ownerId}-${step.id}`}
          place={place}
          title={now.name ?? ((now.copy || step).name || "Check")}
          onName={
            entry && entry.source === "yours"
              ? (name) => patchOwn({ name })
              : null
          }
          nameNote={nameNoteOf(entry, now.name, now.copy ? 0 : 1)}
          check={entry}
          what={whatFor(entry || { check: step.check })}
          readOnly={isFixed(entry)}
          onDuplicate={async () => {
            const copy = await duplicate(entry);
            // In this one's place, from Save.
            if (copy) patchOwn({ copy, name: undefined });
          }}
          inputs={ownInputs}
          sources={sources}
          values={shown.values}
          missing={ownMissing}
          failProps={failProps}
          reviewBotId={step.kind === "reviewer" ? shown.judge : null}
          reviewBots={judges}
          onReviewer={(id) => id && patchOwn({ judge: id })}
          onNewBot={newJudge}
          onValue={(key, v) => patchOwn({ values: { [key]: v } })}
          dirty={dirty}
          onDiscard={() => {
            setEdits(null);
            setError(null);
          }}
          onSave={saveOwn}
          {...footer}
        />
        {errorLine}
      </>
    ) : null;

  // The bot its panel belongs to: that bot's row shows as picked.
  return {
    add,
    panel: addPanel || stopPanel || ownPanel,
    ownerId,
    removeAt,
    showAdded,
    added,
    clearAdded: () => setAdded(null),
  };
}
