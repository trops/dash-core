/**
 * What a step does once it passed or failed (bot-teams TEAM-018 AC30): the
 * bot's own `after` (Send me a message, Tell the lead) and the dashboard's
 * widgets that listen for it (Show it in a widget). Pure, but for the event
 * DashboardStage saves a widget's wiring on.
 */
import { botRefOf } from "../teamDiagram";
import { wayNames } from "../../Messages/messageWays";
import { BOT_RESULTS } from "../widgetDiagram";
import { resultWidgets } from "./WorkflowStartsWhen";

export const EVENT = { pass: "completed", fail: "failed" };

/** What a step's, and the workflow's, two ends are called. */
export const OUTCOME = { pass: "On success", fail: "On failure" };

// Dash's own widgets, put on the dashboard from a widget list.
export const ADD_RESULTS = {
  value: "+",
  label: "+ Add a Bot results widget",
  note: "Added to this dashboard.",
};
export const ADD_ACTIVITY = {
  value: "+activity",
  label: "+ Add a Bot activity widget",
  note: "Added to this dashboard. It shows every step that fails.",
};

export const ACTIONS = {
  message: {
    icon: "envelope",
    label: "Send me a message",
    meta: "Telegram, Slack, or another way you added",
  },
  widget: {
    icon: "puzzle-piece",
    label: "Show it in a widget",
    meta: "Pick a widget on this dashboard",
  },
  lead: {
    icon: "user",
    label: "Tell the lead",
    meta: "The lead gets the result and tells you what it means",
  },
};

const sideOf = (bot, side) =>
  (bot && bot.after && Array.isArray(bot.after[side]) && bot.after[side]) || [];

/** The widgets that show this step's `side`, and the others that could. */
export function widgetsFor(workspace, bot, side) {
  const all = resultWidgets(workspace, bot);
  const shows = (o) =>
    (o.shows && side === "pass") ||
    o.widget.listens.some(
      (l) =>
        l.botId === String(bot.id) &&
        l.event === EVENT[side] &&
        l.handlerName === o.handlerName,
    );
  // A Bot results widget shows one bot's passed work: not a failure, and
  // not a second bot's.
  const canTake = ({ widget: w }) =>
    w.component !== BOT_RESULTS || (side === "pass" && !w.resultsBotId);
  return {
    shown: all.filter(shows),
    others: all.filter((o) => !shows(o) && !o.shows && canTake(o)),
  };
}

/** Each action added to one side, in the order the menu has them. */
export function actionRows(bot, side, workspace) {
  const own = sideOf(bot, side);
  const message = own.find((a) => a.do === "message");
  const lead = own.find((a) => a.do === "lead");
  return [
    ...(message
      ? [
          {
            key: "message",
            do: "message",
            icon: ACTIONS.message.icon,
            ways: message.ways || null,
            says: (settings) =>
              `Messages me (${wayNames(message.ways || null, settings)})`,
          },
        ]
      : []),
    ...widgetsFor(workspace, bot, side).shown.map((o) => ({
      key: `widget:${o.value}`,
      do: "widget",
      icon: ACTIONS.widget.icon,
      widget: o,
      says: () => `Shows in ${o.label}`,
    })),
    ...(lead
      ? [
          {
            key: "lead",
            do: "lead",
            icon: ACTIONS.lead.icon,
            says: () => "Tells the lead",
          },
        ]
      : []),
  ];
}

/** The bot's `after` with one action set (`null` takes it off). */
export function withAction(bot, side, kind, action) {
  const rest = sideOf(bot, side).filter((a) => a.do !== kind);
  const other = side === "pass" ? "fail" : "pass";
  return {
    [side]: action ? [...rest, { do: kind, ...action }] : rest,
    [other]: sideOf(bot, other),
  };
}

// A Bot results widget's own handler (utils/resultsLink.js).
const handlerOf = (o) => (o ? o.handlerName || "showResult" : null);

/**
 * Show this step's outcome in a widget (`to`), instead of another (`was`)
 * or, with no `to`, no longer in `was`: DashboardStage saves it.
 */
export function wireWidget({ workspace, bot, side, to = null, was = null }) {
  if (!workspace || !bot || !(to || was)) return;
  window.dispatchEvent(
    new CustomEvent("dash:wire-bot-to-widget", {
      detail: {
        workspaceId: workspace.id,
        itemId: to ? to.itemId : null,
        botId: bot.id,
        ref: botRefOf(bot),
        event: EVENT[side],
        handlerName: handlerOf(to),
        botName: bot.name || "",
        ...(was
          ? { was: { itemId: was.itemId, handlerName: handlerOf(was) } }
          : {}),
      },
    }),
  );
}
