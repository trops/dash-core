/**
 * dashboardWorkflow.js — what a dashboard keeps about its workflow
 * (DASH-321), on the dashboard itself (`workspace.workflow`):
 *
 *   { first?:  botId | null   the bot the line starts at. The line itself
 *                             is the team's hand-ons, kept on the bots; a
 *                             line of one bot has none, so only this says
 *                             it's there. null: a workflow emptied on the
 *                             Workflow screen. Left out: never set.
 *     byHand?: false          "By hand, or by asking the lead" off: the
 *                             workflow only runs on its schedule and
 *                             triggers. Left out: on (the default). }
 *
 * Pure, no imports: the renderer and the main process (the job start path,
 * electron/bots/scheduleOnly.js) both use it.
 */

const MAX_ID = 200;

/** What's said wherever a by-hand start is refused or disabled. */
export const SCHEDULE_ONLY = "This workflow only runs on its schedule";

/** `{ first?, byHand? }` as it's kept, or null when it says nothing. */
export function cleanWorkflow(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  if ("first" in raw) {
    out.first =
      typeof raw.first === "string" && raw.first.trim()
        ? raw.first.trim().slice(0, MAX_ID)
        : null;
  }
  if (raw.byHand === false) out.byHand = false;
  return Object.keys(out).length ? out : null;
}

/** Can the workflow be started by hand or by asking the lead? (default yes) */
export function byHandOn(workspace) {
  const wf = workspace && workspace.workflow;
  return !(wf && typeof wf === "object" && wf.byHand === false);
}

// ---- The renderer's view of every dashboard's setting ---------------------
// DashboardStage keeps the dashboards here, so Run now, Test and Start a
// job anywhere in this window know a workflow that only runs on its
// schedule without being handed its dashboard.

let known = new Map();
const listeners = new Set();

/** Keep every dashboard's workflow setting (DashboardStage, after render). */
export function rememberDashboards(workspaces) {
  const next = new Map();
  for (const w of Array.isArray(workspaces) ? workspaces : []) {
    if (w && w.id !== undefined && w.id !== null)
      next.set(String(w.id), byHandOn(w));
  }
  const changed =
    next.size !== known.size || [...next].some(([k, v]) => known.get(k) !== v);
  known = next;
  if (changed) {
    for (const fn of Array.from(listeners)) {
      try {
        fn();
      } catch (_e) {
        // one listener's error never stops the others
      }
    }
  }
}

/** Hear when any dashboard's setting changes; returns the unsubscribe. */
export function onDashboardsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Why the dashboard's workflow can't be started by hand, or null. */
export function scheduleOnlyText(workspaceId) {
  if (workspaceId === undefined || workspaceId === null) return null;
  return known.get(String(workspaceId)) === false ? SCHEDULE_ONLY : null;
}
