import { useEffect, useRef, useState } from "react";
import { teamSetupStatus } from "../../utils/teamSetupStatus";
import { setupSteps } from "../../utils/teamChecklist";
import {
  lastSetupCheck,
  noteSetupChanged,
  onSetupChanged,
} from "./teamSetupStore";
import { onJobsChanged } from "../../hooks/useJobs";

/**
 * useTeamSetups / useTeamSetup — each team's setup status (DASH-119):
 * teamSetupStatus over its bots (as saved, so a bot's save shows at once),
 * its team settings (read once, and again when they're saved) and the last
 * Check setup kept in teamSetupStore.
 */

function api() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

const keyOf = (id) =>
  id === null || id === undefined || id === "" ? null : String(id);

async function readTeam(workspaceId) {
  const b = api();
  if (!b) return null;
  try {
    if (b.getTeamValues) return (await b.getTeamValues(workspaceId)) || null;
    if (b.getTeamSettings)
      return (await b.getTeamSettings(workspaceId)) || null;
  } catch (_e) {
    return null;
  }
  return null;
}

/**
 * @param {{ workspaceId, bots: object[] }[]} entries  one per team
 * @returns {Map<string, object>} workspaceId (as a string) → status
 */
export function useTeamSetups(entries) {
  const list = (Array.isArray(entries) ? entries : []).filter(
    (e) => e && keyOf(e.workspaceId) !== null,
  );
  const idsKey = list.map((e) => keyOf(e.workspaceId)).join("|");
  const [teams, setTeams] = useState({});
  const [seq, setSeq] = useState(0);

  useEffect(() => {
    let alive = true;
    const ids = idsKey ? idsKey.split("|") : [];
    const b = api();
    // Nothing to read with (an older preload, a test): the bots alone.
    const canRead = !!(b && (b.getTeamValues || b.getTeamSettings));
    const load = (only) => {
      if (!canRead) return;
      for (const id of ids) {
        if (only && only !== id) continue;
        readTeam(id).then((t) => {
          if (!alive) return;
          setTeams((prev) =>
            prev[id] === t || (!t && !prev[id]) ? prev : { ...prev, [id]: t },
          );
        });
      }
    };
    load(null);
    const off = onSetupChanged((id) => {
      if (!alive) return;
      setSeq((n) => n + 1);
      if (id && ids.includes(id)) load(id);
    });
    // A self-test that ended done clears the team's untested change
    // (DASH-121): read its settings again.
    const offJobs = onJobsChanged((msg) => {
      const id = keyOf(msg.workspaceId);
      if (!alive || !id || !ids.includes(id)) return;
      if (msg.status === "done") load(id);
    });
    return () => {
      alive = false;
      off();
      offJobs();
    };
  }, [idsKey]);

  // A bot of the team saved (from its page too) marks it untested in the
  // main process: read that team's settings again.
  const savedKey = list
    .map(
      (e) =>
        `${keyOf(e.workspaceId)}:${(e.bots || [])
          .map((x) => (x && x.updatedAt) || "")
          .join(",")}`,
    )
    .join("|");
  const lastSaved = useRef(null);
  useEffect(() => {
    const before = lastSaved.current;
    lastSaved.current = savedKey;
    if (before === null || before === savedKey) return;
    const was = new Map(before.split("|").map((x) => [x.split(":")[0], x]));
    for (const part of savedKey.split("|")) {
      const id = part.split(":")[0];
      if (id && was.get(id) !== part) noteSetupChanged(id);
    }
  }, [savedKey]);

  // Worked out each render: cheap, and always the bots as saved now.
  void seq;
  const out = new Map();
  for (const e of list) {
    const id = keyOf(e.workspaceId);
    out.set(
      id,
      teamSetupStatus({
        bots: e.bots || [],
        team: teams[id] || null,
        check: lastSetupCheck(id),
      }),
    );
  }
  return out;
}

/** One team's status (ready when there's no team). */
export function useTeamSetup(workspaceId, bots) {
  const statuses = useTeamSetups(
    keyOf(workspaceId) === null ? [] : [{ workspaceId, bots }],
  );
  return statuses.get(keyOf(workspaceId)) || teamSetupStatus({ bots: [] });
}

/**
 * useSetupSteps — a team's five setup steps (the TeamSetup board,
 * DASH-311), live: its team settings (read again when its setup changes or
 * one of its jobs ends), the last Check setup (teamSetupStore) and which of
 * its bots are paused. The Team setup sheet and the strip's "Setup N/5"
 * both read it, so they always agree.
 * @param {string|number} workspaceId
 * @param {object[]} bots     the team's bots, as saved
 * @param {Set<string>} [pausedIds]
 * @returns {{ steps, done, total, teamEmpty, waiting, team, check, reload }}
 */
export function useSetupSteps(workspaceId, bots, pausedIds = null) {
  const id = keyOf(workspaceId);
  const [team, setTeam] = useState(null);
  const [check, setCheck] = useState(() => (id ? lastSetupCheck(id) : null));
  const [seq, setSeq] = useState(0);
  useEffect(() => {
    let alive = true;
    setCheck(id ? lastSetupCheck(id) : null);
    const b = api();
    const load = () => {
      if (!id || !b || !b.getTeamSettings) return;
      Promise.resolve(b.getTeamSettings(id))
        .then((t) => alive && setTeam(t || null))
        .catch(() => {});
    };
    load();
    const off = onSetupChanged((changed) => {
      if (!alive || changed !== id) return;
      setCheck(lastSetupCheck(id));
      load();
    });
    const offJobs = onJobsChanged((msg) => {
      if (!alive || keyOf(msg.workspaceId) !== id) return;
      if (msg.status === "done" || msg.status === "failed") load();
    });
    return () => {
      alive = false;
      off();
      offJobs();
    };
  }, [id, seq]);
  const list = Array.isArray(bots) ? bots : [];
  const paused = pausedIds
    ? list.filter((b) => b && pausedIds.has(b.id)).length
    : list.filter((b) => b && b.paused).length;
  return {
    ...setupSteps({ bots: list, check, team, paused }),
    team,
    check,
    reload: () => setSeq((n) => n + 1),
  };
}

export default useTeamSetup;
