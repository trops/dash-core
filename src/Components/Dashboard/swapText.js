/**
 * swapText.js — the words of Swap for another widget
 * (layout-builder-hybrid PRD, US-013). Pure.
 */
import { providerLabel } from "../Create/planChecklist";
import { OTHER, SAME } from "../../utils/swapConnections";
import { humanizeName } from "./widgetPanelText";

export const sentence = (s) =>
  s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : "";

/** "A", "A and B", "A, B and C". */
export function namesText(names) {
  const all = [...new Set((names || []).filter(Boolean))];
  if (all.length < 2) return all[0] || "";
  return `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
}

/** A widget's line in the list; null when there's nothing to keep. */
export function fitText({ kept, total, known }) {
  if (!total) return null;
  if (!known) return "Listeners not listed";
  if (total === 1)
    return kept ? "Keeps its listener" : "Doesn't keep its listener";
  if (kept === total) return `Keeps all ${total} listeners`;
  return `Keeps ${kept || "none"} of ${total} listeners`;
}

/** What it says about the connections it uses; null when there's nothing. */
export function connectionText({ group, uses, missing }) {
  if (missing.length) {
    const names = missing.map(providerLabel);
    return names.length > 1
      ? `Needs ${namesText(names)} connections`
      : `Needs ${/^[aeiou]/i.test(names[0]) ? "an" : "a"} ${names[0]} connection`;
  }
  return group === SAME || !uses.length
    ? null
    : `Uses ${namesText(uses.map(providerLabel))}`;
}

/** The heading over a group of the list. */
export function groupTitle(group, same) {
  if (group === SAME)
    return `Same connection: ${namesText(same.map((c) => c.name || providerLabel(c.service)))}`;
  return group === OTHER
    ? "Other widgets"
    : "Uses a connection already on this dashboard";
}

/** The line under "Swap <widget>". */
export function swapIntro(name, { total }, config) {
  if (total)
    return "The new widget goes in the same place. Best matches are first.";
  const { events, eventHandlers } = config || {};
  return (events || []).length || (eventHandlers || []).length
    ? `Nothing listens to ${name} here and it listens to nothing, so any widget can go here.`
    : `${name} has no events or listeners, so any widget can go here.`;
}

/** After a swap: "Replaced Properties. 3 of 5 listeners kept." */
export function replacedText(name, { kept, total }) {
  if (!total) return `Replaced ${name}.`;
  if (total === 1)
    return `Replaced ${name}. Its listener ${kept ? "was" : "wasn't"} kept.`;
  if (kept === total) return `Replaced ${name}. All ${total} listeners kept.`;
  return `Replaced ${name}. ${kept || "None"} of ${total} listeners kept.`;
}

/** Why an event the old widget sent isn't listened to any more. */
export function lostSendText({ widgets, bots, was, now }) {
  const w = namesText(widgets);
  const b = namesText(bots);
  return [
    w ? `${w} listened to ${was} for this.` : "",
    b ? `${b} started on this.` : "",
    `${now} doesn't send it.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** An option of the picker. */
export function pickLabel(option, nameOf) {
  if (option.kind === "handler")
    return sentence(humanizeName(option.handler, { handler: true }));
  const from = nameOf(option.item);
  return option.kind === "event"
    ? `${from}: ${humanizeName(option.event)}`
    : from;
}
