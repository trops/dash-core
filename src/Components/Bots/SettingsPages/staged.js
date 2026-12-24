import { useCallback, useEffect, useMemo, useState } from "react";
import {
  HANDS_ON,
  sendToSave,
  sendsWorkTo,
  stopSendingSave,
} from "../checksView";

import { isOnTeam } from "../teamUtils";
/**
 * The Bot settings window's staged extras (DASH-287): edits on "When it
 * runs" that aren't fields of the bot itself — where it sends its work
 * (other bots' triggers, and what it sends) and a lead's team tasks via
 * MCP (team settings). They wait in the form with its other edits, count
 * as unsaved changes, and are saved by the footer's Save (or dropped by
 * Discard) through the same IPC calls that saved them right away before.
 */

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const WAIT_DEFAULT = "4";

/** Where it sends its work, staged: adds and removes, and what it sends. */
export function useSendsDraft(bot, bots = []) {
  const [adds, setAdds] = useState([]); // target bot ids
  const [removes, setRemoves] = useState([]); // { id, eventType }
  const savedHandsOn =
    bot && bot.checks && HANDS_ON.includes(bot.checks.handsOn)
      ? bot.checks.handsOn
      : "answer";
  const [handsOn, setHandsOn] = useState(savedHandsOn);
  // Saved here before the list catches up.
  const [savedBots, setSavedBots] = useState({});
  const team = useMemo(
    () =>
      (bots || [])
        .filter(
          (b) =>
            b && bot && b.workspaceId != null && isOnTeam(b, bot.workspaceId),
        )
        .map((b) => (savedBots[b.id] ? { ...b, ...savedBots[b.id] } : b)),
    [bots, bot, savedBots],
  );
  const { targets: savedTargets, choices: savedChoices } = useMemo(
    () => (bot ? sendsWorkTo(bot, team) : { targets: [], choices: [] }),
    [bot, team],
  );
  const removed = (t) =>
    removes.some((r) => r.id === t.id && r.eventType === t.eventType);
  const targets = [
    ...savedTargets.filter((t) => !removed(t)),
    ...adds.map((id) => {
      const c = savedChoices.find((x) => x.id === id) || {};
      return { key: `add:${id}`, id, name: c.name || id, staged: true };
    }),
  ];
  const choices = [
    ...savedChoices.filter((c) => !adds.includes(c.id)),
    ...savedTargets
      .filter(removed)
      .map((t) => ({ key: `back:${t.id}`, id: t.id, name: t.name, back: t })),
  ];
  const add = (key) => {
    const c = choices.find((x) => x.key === key);
    if (!c) return;
    if (c.back) {
      setRemoves((r) =>
        r.filter(
          (x) => !(x.id === c.back.id && x.eventType === c.back.eventType),
        ),
      );
    } else {
      setAdds((a) => (a.includes(c.id) ? a : [...a, c.id]));
    }
  };
  const remove = (t) => {
    if (t.staged) setAdds((a) => a.filter((id) => id !== t.id));
    else setRemoves((r) => [...r, { id: t.id, eventType: t.eventType }]);
  };
  const pending = {
    ...(adds.length ? { adds } : {}),
    ...(removes.length ? { removes } : {}),
    ...(handsOn !== savedHandsOn ? { handsOn } : {}),
  };
  const count =
    (adds.length || removes.length ? 1 : 0) +
    (handsOn !== savedHandsOn ? 1 : 0);

  const save = async () => {
    const api = botsApi();
    if (!api || !api.save || !bot || !count) return;
    const latest = async (id) => {
      const fresh =
        api.get && (await Promise.resolve(api.get(id)).catch(() => null));
      return fresh || team.find((b) => b.id === id) || null;
    };
    const done = {};
    for (const id of adds) {
      const target = await latest(id);
      if (!target) throw new Error("a bot it sends to no longer exists");
      const change = sendToSave(target, bot);
      await api.save(change);
      done[id] = change;
    }
    for (const r of removes) {
      const target = await latest(r.id);
      if (!target) continue;
      const change = stopSendingSave(target, r.eventType);
      await api.save(change);
      done[r.id] = change;
    }
    if (handsOn !== savedHandsOn) {
      const me = (await latest(bot.id)) || bot;
      await api.save({ id: bot.id, checks: { ...me.checks, handsOn } });
    }
    setSavedBots((m) => ({ ...m, ...done }));
    setAdds([]);
    setRemoves([]);
  };
  return {
    targets,
    choices,
    add,
    remove,
    handsOn,
    setHandsOn,
    hasChecks: !!(bot && bot.checks && (bot.checks.steps || []).length),
    pending,
    count,
    save,
  };
}

/**
 * A team's tasks via MCP, staged: { takes, asks, wait } (Dashboard
 * settings › Team, DASH-338; was the lead's When it runs).
 */
export function useTeamTasksDraft(workspaceId, enabled) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [passphraseSet, setPassphraseSet] = useState(true);
  // On for all teams in Settings: this team's own switch waits its turn.
  const [allTeams, setAllTeams] = useState(false);
  const load = useCallback(async () => {
    const api = botsApi();
    if (!enabled || !api || workspaceId == null) return;
    const mcp = api.getMcpBotSettings
      ? await Promise.resolve(api.getMcpBotSettings()).catch(() => null)
      : null;
    setAllTeams(!!(mcp && mcp.allTeams));
    const s = api.getTeamSettings
      ? await Promise.resolve(api.getTeamSettings(workspaceId)).catch(
          () => null,
        )
      : null;
    const h = api.getApprovalWaitHours
      ? await Promise.resolve(api.getApprovalWaitHours(workspaceId)).catch(
          () => null,
        )
      : null;
    const next = {
      takes: !!(s && s.takesMcpTasks),
      asks: !!(s && s.asksTaskPassphrase),
      wait:
        h != null && ["1", "4", "12", "24"].includes(String(h))
          ? String(h)
          : WAIT_DEFAULT,
    };
    setSaved(next);
    setDraft((d) => d || next);
    if (api.getTaskPassphraseState) {
      Promise.resolve(api.getTaskPassphraseState())
        .then((p) => setPassphraseSet(!p || !!p.set))
        .catch(() => {});
    }
  }, [workspaceId, enabled]);
  useEffect(() => {
    load();
  }, [load]);
  const changed =
    saved && draft
      ? ["takes", "asks", "wait"].filter((k) => draft[k] !== saved[k])
      : [];
  const save = async () => {
    const api = botsApi();
    if (!api || !changed.length) return;
    if (changed.includes("takes") && api.setTakesMcpTasks)
      await api.setTakesMcpTasks(workspaceId, draft.takes);
    if (changed.includes("asks") && api.setAsksTaskPassphrase)
      await api.setAsksTaskPassphrase(workspaceId, draft.asks);
    if (changed.includes("wait") && api.setApprovalWaitHours) {
      const res = await api.setApprovalWaitHours(
        workspaceId,
        Number(draft.wait),
      );
      if (res && res.error) throw new Error(res.error);
    }
    setSaved(draft);
  };
  const value = draft || { takes: false, asks: false, wait: WAIT_DEFAULT };
  return {
    loaded: !!draft,
    value: allTeams ? { ...value, takes: true } : value,
    allTeams,
    set: (k, v) => setDraft((d) => ({ ...(d || {}), [k]: v })),
    passphraseSet,
    // Back to what's saved (the window's Discard).
    discard: () => setDraft(saved),
    pending: changed.length
      ? Object.fromEntries(changed.map((k) => [k, draft[k]]))
      : {},
    count: changed.length,
    save,
  };
}

/**
 * Both, for the form: `count` unsaved changes and `save()` after the bot's
 * own save. Off (nothing loaded or counted) outside the window.
 */
export function useStagedExtras(bot, bots, enabled) {
  const on = !!enabled && !!bot && !!bot.id;
  const sends = useSendsDraft(on ? bot : null, bots);
  // A lead's team tasks moved to Dashboard settings › Team (John,
  // 2026-12-17, DASH-338): not staged in the bot window any more.
  const count = sends.count;
  return {
    sends,
    tasks: null,
    count,
    dirty: count > 0,
    save: async () => {
      await sends.save();
    },
  };
}
