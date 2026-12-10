/**
 * dashboardWorkflow.js — what a dashboard keeps about its workflow
 * (DASH-321): `workspace.workflow = { first: botId | null }`, the bot the
 * line starts at. The line itself is the team's hand-ons, kept on the bots;
 * a line of one bot has none, so only this says it's there. `first: null`
 * is a workflow emptied on the Workflow screen.
 *
 * Pure, no imports.
 */

const MAX_ID = 200;

/** `{ first }` as it's kept, or null when it isn't one. */
export function cleanWorkflow(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const first =
    typeof raw.first === "string" && raw.first.trim()
      ? raw.first.trim().slice(0, MAX_ID)
      : null;
  return { first };
}
