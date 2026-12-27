import { useEffect, useState } from "react";
import {
  formatEventString,
  isBotSource,
} from "../../../utils/listenerResolution";
import { widgetSubscription } from "../../Settings/details/eventCatalog";
import { lineBots } from "../../Bots/Workflow/workflowModel";

import { isOnTeam } from "../../Bots/teamUtils";
/**
 * workflowListeners.js — the dashboard's workflow as a listener in
 * Dashboard settings › Listeners (DASH-316, the approved Wiring board's
 * "▶ Fix DASH bugs · trigger" rows).
 *
 * A workflow listens to a widget's event by starting a job on it: the
 * subscription its first bot keeps (Workflow › What starts a job, "An event
 * is published"; workflowModel.entryTriggers). Ticking stages that
 * subscription; Save writes the first bot's subscriptions once.
 *
 * Bots' own events (a bot finishing) aren't offered here: on the workflow's
 * first bot those are hand-ons, which change the line itself (the Workflow
 * screen does that).
 *
 * The dashboard's lead listens the same way (bot-teams TEAM-019, John
 * 2026-12-27): the event's message arrives in its conversation.
 *
 * Staged: `{ adds: [subscription], removes: [eventType] }`.
 */

export const NO_TRIGGERS = { adds: [], removes: [] };

const subsOf = (entry) =>
  ((entry && entry.subscriptions) || []).filter(Boolean);

/** The subscription that starts the workflow on `event` (a widget's), or null. */
export function triggerFor(event, workspace) {
  // A widget's declared events only, as Workflow › What starts a job lists
  // them (not the events every widget sends, like read complete).
  if (!event || isBotSource(event.component) || event.removed) return null;
  if (event.reserved) return null;
  if (event.itemId == null || !workspace) return null;
  return widgetSubscription(
    {
      workspaceId: String(workspace.id),
      name: workspace.name || `Dashboard ${workspace.id}`,
    },
    {
      ref: event.component,
      instanceId: String(event.itemId),
      label: event.sender || event.component,
    },
    event.eventName,
  );
}

/** Does the workflow start on this eventType, with what's staged? */
export function triggerOn(entry, staged, eventType) {
  if (!eventType) return false;
  if ((staged.removes || []).includes(eventType)) return false;
  if ((staged.adds || []).some((s) => s.eventType === eventType)) return true;
  return subsOf(entry).some((s) => s.eventType === eventType);
}

/** Tick or untick the workflow on `sub`: the staged changes after. */
export function stageTrigger(staged, entry, sub, on) {
  const type = sub.eventType;
  const saved = subsOf(entry).some((s) => s.eventType === type);
  const adds = (staged.adds || []).filter((s) => s.eventType !== type);
  const removes = (staged.removes || []).filter((t) => t !== type);
  if (on && !saved) adds.push(sub);
  if (!on && saved) removes.push(type);
  return { adds, removes };
}

/** How many changes are staged. */
export const triggerChanges = (staged) =>
  (staged.adds || []).length + (staged.removes || []).length;

/** The first bot's subscriptions with the staged changes applied. */
export function applyTriggers(entry, staged) {
  const removes = new Set(staged.removes || []);
  const kept = subsOf(entry).filter((s) => !removes.has(s.eventType));
  const have = new Set(kept.map((s) => s.eventType));
  return [
    ...kept,
    ...(staged.adds || []).filter((s) => !have.has(s.eventType)),
  ];
}

/** The listener row's key for the workflow (one per event). */
export const WORKFLOW_KEY = "workflow";

/** eventType of an event row (the same as a widget subscription's). */
export const eventTypeOf = (event) =>
  event
    ? formatEventString(event.component, event.itemId, event.eventName)
    : null;

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

/**
 * The dashboard's workflow: its first bot (`entry`, null with no bots)
 * and its name (the team's workflowName, else the dashboard's), and its
 * lead (null when it's turned off).
 */
export function useWorkflowEntry(workspace) {
  const workspaceId = workspace ? workspace.id : null;
  const [flow, setFlow] = useState({ entry: null, name: null, lead: null });
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.list || workspaceId == null) return undefined;
    let alive = true;
    Promise.all([
      Promise.resolve(b.list()),
      b.getTeamSettings
        ? Promise.resolve(b.getTeamSettings(workspaceId))
        : Promise.resolve({}),
    ])
      .then(([all, settings]) => {
        if (!alive) return;
        const team = (Array.isArray(all) ? all : []).filter(
          (x) => x && isOnTeam(x, workspaceId),
        );
        const line = lineBots(team);
        const entry = line[0] && line[0].role !== "lead" ? line[0] : null;
        setFlow({
          entry,
          lead: team.find((x) => x.role === "lead") || null,
          name:
            (settings && settings.workflowName) ||
            (workspace && workspace.name) ||
            "Workflow",
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);
  return flow;
}

/** Save the first bot's subscriptions with the staged changes. */
export async function saveTriggers(entry, staged) {
  const b = botsApi();
  if (!b || !b.save || !entry || !triggerChanges(staged)) return null;
  return b.save({ id: entry.id, subscriptions: applyTriggers(entry, staged) });
}

/**
 * A bot as a listener on widgets' events: { listener: { name, offers, isOn,
 * flip } | null, changes, discard, save }, staged until Save.
 */
export function useBotListener(bot, name, workspace) {
  const [staged, setStaged] = useState(NO_TRIGGERS);
  return {
    listener: bot
      ? {
          name,
          offers: (e) => !!triggerFor(e, workspace),
          isOn: (e) => triggerOn(bot, staged, eventTypeOf(e)),
          flip: (e) => {
            const sub = triggerFor(e, workspace);
            if (!sub) return;
            setStaged((prev) =>
              stageTrigger(
                prev,
                bot,
                sub,
                !triggerOn(bot, prev, sub.eventType),
              ),
            );
          },
        }
      : null,
    changes: triggerChanges(staged),
    discard: () => setStaged(NO_TRIGGERS),
    save: () => {
      if (bot && triggerChanges(staged))
        Promise.resolve(saveTriggers(bot, staged)).catch(() => {});
    },
  };
}
