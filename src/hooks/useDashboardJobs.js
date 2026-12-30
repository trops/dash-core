import { useContext, useEffect, useState } from "react";
import { WidgetContext } from "../Context/WidgetContext";
import { onJobsChanged, useJob, useJobAhead, useJobs } from "./useJobs";
import { checkList } from "../Components/Jobs/jobLogView";
import { picturesOf, WORK_STEP } from "../Components/Goals/jobTimeline";
import { pictureKey, usePictures } from "./usePictures";
import { picturesInOrder } from "../Components/Goals/jobPictures";
import { stepParts } from "../Components/Jobs/stepView";
import { openJobOnDashboard } from "../Components/Jobs/jobText";

/**
 * The jobs a widget may see: its own dashboard's, to read (live-job-view
 * PRD, LJV-004). A widget starts work by sending an event a bot runs on,
 * and only the user approves or stops a job, on Dash's own Jobs screen:
 * nothing here can.
 */

const CHECK_STATE = {
  done: "passed",
  bad: "failed",
  running: "running",
  you: "needs-you",
  warn: "needs-you",
};

/**
 * Pictures as a widget shows them: { label, note, src } (src null while it's
 * read). `urls`: usePictures' map.
 */
const shownPictures = (list, urls) =>
  (list || []).map((p) => ({
    label: p.label,
    note: p.note || "",
    src: urls[pictureKey(p)] || null,
  }));

/** Where a step's pictures are kept: a reused one's, with its first try. */
const picturesGoal = (s) => s.goalId || (s.reused && s.reused.goalId) || null;

/** The pictures a step's bot handed on with its latest try. */
function workPictures(goal) {
  const task = goal && (goal.tasks || [])[0];
  const last = [...((task && task.history) || [])]
    .reverse()
    .find((r) => r && r.stepId === WORK_STEP);
  return last ? picturesOf(last, goal.id) : [];
}

/** Every picture kept on these goals. */
function allPictures(goals) {
  return Object.values(goals)
    .filter(Boolean)
    .flatMap((g) =>
      (g.tasks || []).flatMap((t) =>
        (t.history || []).flatMap((r) => picturesOf(r, g.id)),
      ),
    );
}

/** A step's checks: { round, rows, sentBack }, or null. */
export function widgetChecks(goal, urls = {}) {
  const list = checkList(goal);
  if (!list) return null;
  return {
    round: list.round,
    rows: list.rows.map((r) => ({
      id: r.id,
      name: r.name,
      // "you": a stop you approve yourself.
      kind: r.kind,
      reviewer: r.reviewer || null,
      status: CHECK_STATE[r.state] || "waiting",
      text: r.reason || "",
      pictures: shownPictures(r.pictures, urls),
      endedAt: r.at || null,
    })),
    // The earlier tries a check sent back, or you did (byYou: `text` is
    // your note).
    sentBack: list.earlier.map((e) => ({
      round: e.round,
      name: e.name,
      text: e.reason,
      byYou: !!e.sentBack,
      pictures: shownPictures(e.pictures, urls),
    })),
  };
}

/** One job as a widget sees it. `goals`: the steps' checks, by goal id. */
export function widgetJob(job, goals = {}, ahead = [], urls = {}) {
  if (!job) return null;
  const byLead = (s) => !!job.leadId && s.botId === job.leadId;
  return {
    id: job.id,
    number: job.number || null,
    status: job.status,
    title: job.title || "",
    // Only the lead so far: it's answering, nobody works on the item yet.
    talk: !!job.leadId && (job.steps || []).every(byLead),
    item: job.item ? { ...job.item } : null,
    branch: (job.workspace && job.workspace.branch) || null,
    createdAt: job.createdAt || null,
    updatedAt: job.updatedAt || null,
    endedAt: job.endedAt || null,
    steps: (job.steps || []).map((s) => {
      const said = stepParts(s);
      return {
        id: s.id,
        // Whose step it is: two steps can have one bot's name (a helper's).
        botId: s.botId || null,
        name: s.botName || "A bot",
        lead: byLead(s),
        status: s.status,
        text: said.prose,
        handoff: said.handoff,
        checks: s.goalId ? widgetChecks(goals[s.goalId], urls) : null,
        pictures: shownPictures(workPictures(goals[picturesGoal(s)]), urls),
        startedAt: s.startedAt || null,
        endedAt: s.endedAt || null,
      };
    }),
    // All of them in order, a repeated one named by its try (CHK-009 AC11).
    pictures: shownPictures(
      picturesInOrder(
        (job.steps || []).flatMap((s) =>
          allPictures({ g: goals[picturesGoal(s)] }),
        ),
        pictureKey,
      ),
      urls,
    ),
    next: (ahead || []).map((b) => ({
      botId: b.botId || null,
      name: b.botName || "A bot",
    })),
  };
}

const useDashboardId = () => {
  const { widgetData } = useContext(WidgetContext) || {};
  const id = widgetData && widgetData.dashboardId;
  return id == null ? null : id;
};

/**
 * This dashboard's jobs, newest first and kept fresh: { jobs, loading }.
 * Their steps say who and how far; useDashboardJob has what each one said.
 */
export function useDashboardJobs({ limit = 20 } = {}) {
  const dashboardId = useDashboardId();
  const { jobs, loading } = useJobs(dashboardId, {
    limit,
    skip: dashboardId == null,
  });
  return { jobs: jobs.map((j) => widgetJob(j)), loading };
}

/**
 * One of this dashboard's jobs, with what each bot said, handed on and had
 * checked: { job, open(stepId) }. `open` shows it on Dash's Jobs screen,
 * where the user approves or stops it. Another dashboard's job is null.
 */
export function useDashboardJob(jobId) {
  const dashboardId = useDashboardId();
  const { job: found } = useJob(jobId || null);
  const mine =
    found &&
    dashboardId != null &&
    String(found.workspaceId) === String(dashboardId)
      ? found
      : null;
  const ahead = useJobAhead(mine);
  const goals = useStepGoals(mine);
  const urls = usePictures(allPictures(goals));
  return {
    job: widgetJob(mine, goals, ahead, urls),
    open: (stepId = null) => {
      if (mine) openJobOnDashboard(mine.id, stepId, mine.workspaceId);
    },
  };
}

/** The checks of a job's steps, by goal id, read again as it moves on. */
function useStepGoals(job) {
  const [goals, setGoals] = useState({});
  const ids = ((job && job.steps) || [])
    .map(picturesGoal)
    .filter(Boolean)
    .join(",");
  const at = job ? job.updatedAt : null;
  const jobId = job ? job.id : null;
  useEffect(() => {
    const api = typeof window !== "undefined" && window.mainApi;
    if (!ids || !api || !api.goals || typeof api.goals.get !== "function") {
      setGoals({});
      return undefined;
    }
    let alive = true;
    const read = async () => {
      const got = await Promise.all(
        ids.split(",").map((id) =>
          Promise.resolve(api.goals.get(id))
            .then((g) => [id, g || null])
            .catch(() => [id, null]),
        ),
      );
      if (alive) setGoals(Object.fromEntries(got));
    };
    read();
    // A check that ends moves its goal on, not always its job.
    let off = null;
    if (typeof api.on === "function") {
      const id = api.on("goals:changed", (_e, p) => {
        if (!p || !p.goalId || ids.split(",").includes(p.goalId)) read();
      });
      off = () => {
        if (typeof api.removeListener === "function") {
          api.removeListener("goals:changed", id);
        }
      };
    }
    const stop = onJobsChanged((p) => p.jobId === jobId && read());
    return () => {
      alive = false;
      if (off) off();
      stop();
    };
  }, [ids, at, jobId]);
  return goals;
}
