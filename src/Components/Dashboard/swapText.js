/**
 * swapText.js — the words of Swap for another widget
 * (layout-builder-hybrid PRD, US-013). Pure.
 */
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
  if (!known) return "Connections not listed";
  if (total === 1)
    return kept ? "Keeps its connection" : "Doesn't keep its connection";
  if (kept === total) return `Keeps all ${total} connections`;
  return `Keeps ${kept || "none"} of ${total} connections`;
}

/** After a swap: "Replaced Properties. 3 of 5 connections kept." */
export function replacedText(name, { kept, total }) {
  if (!total) return `Replaced ${name}.`;
  if (total === 1)
    return `Replaced ${name}. Its connection ${kept ? "was" : "wasn't"} kept.`;
  if (kept === total) return `Replaced ${name}. All ${total} connections kept.`;
  return `Replaced ${name}. ${kept || "None"} of ${total} connections kept.`;
}

/** Why an event the old widget sent isn't connected. */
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
