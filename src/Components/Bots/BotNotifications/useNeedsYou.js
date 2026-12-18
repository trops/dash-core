import { useEffect, useMemo, useState } from "react";
import { useBotContacts } from "../useBotContacts";
import { useTeamLeads } from "../../AiAssistant/components/RecipientPicker";
import { useJobs } from "../../../hooks/useJobs";
import { useGoalsOf } from "../../../hooks/useGoals";
import { openJobOfBot } from "../../Jobs/jobText";
import { needsYou } from "./needsYou";

const EMPTY = [];

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/** The Dash team's bots (for their approvals' names) — read once. */
function useDashTeam() {
  const [team, setTeam] = useState(EMPTY);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.listDashTeam) return undefined;
    let alive = true;
    Promise.resolve(b.listDashTeam())
      .then((l) => alive && setTeam(Array.isArray(l) ? l : EMPTY))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return team;
}

/** Recent's conversations, kept current (plans waiting for a yes). */
function useRecents() {
  const [entries, setEntries] = useState(EMPTY);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.listCreateRecent) return undefined;
    let alive = true;
    const load = () =>
      Promise.resolve(b.listCreateRecent())
        .then((l) => alive && setEntries(Array.isArray(l) ? l : EMPTY))
        .catch(() => {});
    load();
    const id = b.onCreateRecent ? b.onCreateRecent(load) : null;
    return () => {
      alive = false;
      if (id != null && b.removeListener) b.removeListener(id);
    };
  }, []);
  return entries;
}

// How often a waiting bot change's list is read again, so one past its
// time leaves Needs you.
const BOT_CHANGES_REFRESH_MS = 30 * 1000;

/** Bot changes over MCP waiting for the user (DASH-42), kept current. */
function useWaitingBotChanges() {
  const [changes, setChanges] = useState(EMPTY);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.listWaitingBotChanges) return undefined;
    let alive = true;
    const load = () =>
      Promise.resolve(b.listWaitingBotChanges())
        .then((l) => alive && setChanges(Array.isArray(l) ? l : EMPTY))
        .catch(() => {});
    load();
    const id = b.onWaitingBotChanges ? b.onWaitingBotChanges(load) : null;
    const timer = setInterval(load, BOT_CHANGES_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      if (id != null && b.removeListener) b.removeListener(id);
    };
  }, []);
  return changes;
}

/**
 * useNeedsYou — what needs the user, live (DASH-166): one source for the
 * dashboard's Needs you (BotNotificationsPanel), the Jobs panel's NEEDS YOU
 * and the counts on its toggle and the Jobs tab. Tool approvals, failed
 * runs, plans, and every job that waits on you — checks waiting for your
 * look included — each naming its job (#N) and the step it opens at.
 *
 * @param {object} p
 * @param {string|null} p.current   the dashboard shown
 * @param {object} p.dashboards     { [id]: name }
 * @param {number} p.seenAt         when the user last looked (for NEW)
 * @returns {{ needs, contacts, bots, leads, recentJobs }}
 */
export function useNeedsYou({
  current = null,
  dashboards = null,
  seenAt = 0,
} = {}) {
  const contacts = useBotContacts();
  const dashTeam = useDashTeam();
  const { leads } = useTeamLeads(true);
  const recents = useRecents();
  const botChanges = useWaitingBotChanges();
  // Every dashboard's recent jobs (DASH-170): what each entry was part of,
  // and the jobs that wait on you (DASH-166).
  const { jobs: recentJobs } = useJobs(null, { limit: 200 });
  // Goals waiting on you outside any job (DASH-330): the team bar counts
  // them, so the Inbox lists them too.
  const goalIds = useMemo(
    () =>
      dashboards
        ? Object.keys(dashboards)
        : current != null
          ? [String(current)]
          : [],
    [dashboards, current],
  );
  const { goals } = useGoalsOf(goalIds);
  const bots = useMemo(
    () => [
      ...(contacts.bots || []),
      ...dashTeam.map((b) => ({ ...b, dashTeam: true })),
    ],
    [contacts.bots, dashTeam],
  );
  const needs = useMemo(
    () =>
      needsYou({
        approvals: contacts.approvals,
        bots,
        lastRuns: contacts.lastRuns,
        running: contacts.running,
        recents,
        leads,
        dashboards: dashboards || {},
        current,
        seenAt,
        jobOfBot: (botId) => openJobOfBot(recentJobs, botId),
        jobs: recentJobs,
        botChanges,
        goals,
      }),
    [
      contacts,
      bots,
      recents,
      leads,
      dashboards,
      current,
      seenAt,
      recentJobs,
      botChanges,
      goals,
    ],
  );
  return { needs, contacts, bots, leads, recentJobs };
}

export default useNeedsYou;
