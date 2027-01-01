import { useCallback, useEffect, useRef, useState } from "react";
import { jobCounts } from "../Components/Jobs/jobText";
import { isQuestion } from "../utils/leadQuestion";

/**
 * useJobs — jobs (DASH-31): each chain of work through a team lead, read
 * from the main process (window.mainApi.bots) and kept fresh on its
 * jobs-changed broadcast.
 *
 * - useJobs(workspaceId?, { open, limit, skip, work }) → { jobs, loading,
 *   refresh }: every dashboard's, or one's; `skip` reads nothing (no
 *   dashboard yet); `work` leaves out questions to a lead (DASH-370).
 * - useJobCounts() → { running, needsYou, … } across every dashboard.
 * - useJob(jobId)  → { job, gone, refresh }: one job with what each bot
 *   said; `gone` once it's read as not there (deleted, DASH-179).
 * - useStepLog(jobId, stepId) → { events, cut, loaded }: a step's live log.
 * - useJobAhead(job) → the bots still to come in its chain.
 * - useJobNext(job) → the one that goes next.
 */

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/**
 * Calls fn with each jobs change ({ jobId, workspaceId, status }); returns
 * an unsubscribe. The preload hands listeners the payload alone.
 */
export function onJobsChanged(fn) {
  const api = botsApi();
  if (!api || typeof api.onJobsChanged !== "function") return () => {};
  let id = null;
  try {
    id = api.onJobsChanged((payload) => fn(payload || {}));
  } catch (_e) {
    return () => {};
  }
  return () => {
    try {
      if (typeof api.removeListener === "function") api.removeListener(id);
    } catch (_e) {
      // already gone
    }
  };
}

export function useJobs(
  workspaceId = null,
  { open = false, limit = null, skip = false, work = false } = {},
) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const api = botsApi();
    if (skip || !api || typeof api.listJobs !== "function") {
      setJobs([]);
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    try {
      const list = await api.listJobs(
        workspaceId == null ? null : workspaceId,
        { open, limit, ...(work ? { work } : {}) },
      );
      if (mine !== seq.current) return;
      const all = Array.isArray(list) ? list : [];
      // Here too: an app from before `work` sends them all.
      setJobs(work ? all.filter((j) => !isQuestion(j)) : all);
    } catch (_e) {
      // keep the last list on a transient IPC error
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [workspaceId, open, limit, skip, work]);

  // Another dashboard: never show the last one's jobs meanwhile.
  useEffect(() => {
    setJobs([]);
    setLoading(true);
  }, [workspaceId]);

  useEffect(() => {
    refresh();
    if (skip) return undefined;
    return onJobsChanged((p) => {
      if (
        workspaceId == null ||
        p.workspaceId == null ||
        String(p.workspaceId) === String(workspaceId)
      ) {
        refresh();
      }
    });
  }, [refresh, workspaceId, skip]);

  return { jobs, loading, refresh };
}

/** How many jobs are running and need you, on every dashboard. */
export function useJobCounts() {
  const { jobs } = useJobs(null, { open: true, work: true });
  return jobCounts(jobs);
}

/** One job with what each bot said, kept fresh. */
export function useJob(jobId) {
  const [job, setJob] = useState(null);
  const [gone, setGone] = useState(false);
  const refresh = useCallback(async () => {
    const api = botsApi();
    if (!jobId || !api || typeof api.getJob !== "function") {
      setJob(null);
      setGone(false);
      return;
    }
    try {
      const got = (await api.getJob(jobId)) || null;
      setJob(got);
      setGone(!got);
    } catch (_e) {
      // keep the last one
    }
  }, [jobId]);
  useEffect(() => {
    refresh();
    if (!jobId) return undefined;
    return onJobsChanged((p) => {
      if (!p.jobId || p.jobId === jobId) refresh();
    });
  }, [refresh, jobId]);
  return { job, gone, refresh };
}

/** Events in order of `n`, each once. */
function mergeEvents(have, more) {
  const last = have.length ? have[have.length - 1].n || 0 : 0;
  const fresh = (more || []).filter((e) => e && (e.n || 0) > last);
  return fresh.length ? [...have, ...fresh] : have;
}

/**
 * A job step's log (DASH-168): { events, cut, loaded } — what its bot was
 * told and did, and its checks' output, read once and then kept up to
 * date live from the main process's bot-job-log broadcast. `skip`: read
 * nothing (a folded step).
 */
export function useStepLog(jobId, stepId, { skip = false } = {}) {
  const [log, setLog] = useState({ events: [], cut: false, loaded: false });
  useEffect(() => {
    setLog({ events: [], cut: false, loaded: false });
    const api = botsApi();
    if (skip || !jobId || !stepId || !api || !api.jobStepLog) return undefined;
    let alive = true;
    let loaded = false;
    let early = [];
    let id = null;
    // Listen first, so nothing that happens while it's read is missed.
    if (typeof api.onJobLog === "function") {
      try {
        id = api.onJobLog((p) => {
          if (!alive || !p || p.jobId !== jobId || p.stepId !== stepId) return;
          const events = Array.isArray(p.events) ? p.events : [];
          if (!loaded) {
            early = [...early, ...events];
            return;
          }
          setLog((now) => ({
            ...now,
            events: mergeEvents(now.events, events),
            cut:
              now.cut ||
              events.some((e) => e.type === "cut" && e.what === "log"),
          }));
        });
      } catch (_e) {
        id = null;
      }
    }
    Promise.resolve(api.jobStepLog(jobId, stepId))
      .then((r) => {
        if (!alive) return;
        loaded = true;
        const events = mergeEvents(
          (r && Array.isArray(r.events) && r.events) || [],
          early,
        );
        early = [];
        setLog({ events, cut: !!(r && r.cut), loaded: true });
      })
      .catch(() => {
        if (!alive) return;
        loaded = true;
        setLog({ events: early, cut: false, loaded: true });
      });
    return () => {
      alive = false;
      if (id !== null && typeof api.removeListener === "function") {
        try {
          api.removeListener(id);
        } catch (_e) {
          // already gone
        }
      }
    };
  }, [jobId, stepId, skip]);
  return log;
}

/**
 * The bots still to come in a going job's chain (DASH-168): [{ botId,
 * botName }], read again as the job moves on.
 */
export function useJobAhead(job) {
  return useAhead(job) || NONE;
}

/**
 * The bot that goes next in a job, { botId, botName, says }: null when
 * there's none, undefined until it's known.
 */
export function useJobNext(job) {
  const ahead = useAhead(job);
  return ahead ? ahead[0] || null : undefined;
}

const NONE = [];

/** The bots to come, or null until they're read. */
function useAhead(job) {
  const [ahead, setAhead] = useState(null);
  const going = !!(job && ["running", "needs-you"].includes(job.status));
  const key = job
    ? `${job.id}:${(job.steps || []).length}:${job.status}:${job.try || 1}`
    : "";
  useEffect(() => {
    const api = botsApi();
    if (!going || !api || typeof api.jobAhead !== "function") {
      setAhead(null);
      return undefined;
    }
    let alive = true;
    Promise.resolve(api.jobAhead(job.id))
      .then((r) => alive && setAhead(Array.isArray(r) ? r : []))
      .catch(() => alive && setAhead(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, going]);
  return ahead;
}
