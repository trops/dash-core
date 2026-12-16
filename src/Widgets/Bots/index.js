import { BotResultsWidget } from "./BotResultsWidget";
import { BotActivityWidget } from "./BotActivityWidget";
import { StartJobWidget } from "./StartJobWidget";
import { JobRunWidget } from "./JobRunWidget";
import { TalkToBotWidget } from "./TalkToBotWidget";
import { TeamWidget } from "./TeamWidget";

// The DashWidgets board's built-in widgets (DASH-314): same package, no
// providers, only this dashboard's team.
const dashWidget = (
  name,
  displayName,
  component,
  icon,
  description,
  extra,
) => ({
  id: `dash.bots.${name}`,
  scope: "dash",
  packageName: "bots",
  name,
  displayName,
  component,
  canHaveChildren: false,
  type: "widget",
  workspace: "bots-workspace",
  package: "Bots (built in)",
  author: "Dash",
  icon,
  description,
  events: [],
  eventHandlers: [],
  providers: [],
  userConfig: {},
  ...(extra || {}),
});

/**
 * Built-in bot widgets (bot-teams TEAM-012). They ship with dash-core —
 * nothing to install — and only show bots on their own dashboard's team.
 * Ids must match electron/controller/botController.js BOT_WIDGETS.
 */
export const BOT_WIDGET_CONFIGS = [
  {
    id: "dash.bots.BotResults",
    scope: "dash",
    packageName: "bots",
    name: "BotResults",
    displayName: "Bot results",
    component: BotResultsWidget,
    canHaveChildren: false,
    type: "widget",
    workspace: "bots-workspace",
    package: "Bots (built in)",
    author: "Dash",
    icon: "robot",
    description:
      "One bot's latest result: status, when it ran and why, its answer, approvals waiting, and Run now.",
    events: [],
    // Which bot it shows is its showResult listener (DASH-332): set in its
    // Settings › Shows, in Dashboard settings › Wiring, by picking a bot in
    // the widget or by a bot's Show on dashboard (utils/resultsLink.js).
    eventHandlers: ["showResult"],
    providers: [],
    // Its name on the dashboard (the screen map's Widget Settings board).
    userConfig: {
      title: {
        type: "text",
        defaultValue: "",
        displayName: "Title",
        required: false,
      },
    },
  },
  {
    id: "dash.bots.BotActivity",
    scope: "dash",
    packageName: "bots",
    name: "BotActivity",
    displayName: "Bot activity",
    component: BotActivityWidget,
    canHaveChildren: false,
    type: "widget",
    workspace: "bots-workspace",
    package: "Bots (built in)",
    author: "Dash",
    icon: "list",
    description:
      "This dashboard's latest bot runs and approvals waiting, newest first.",
    events: [],
    eventHandlers: [],
    providers: [],
    userConfig: {},
  },
  dashWidget(
    "StartJob",
    "Start a job",
    StartJobWidget,
    "play",
    "Start a job on this dashboard's team: what to do, and which bot starts it.",
  ),
  dashWidget(
    "JobRun",
    "Job run",
    JobRunWidget,
    "list-check",
    "This dashboard's job, step by step, with Approve, Open and Stop.",
  ),
  dashWidget(
    "TalkToBot",
    "Talk to a bot",
    TalkToBotWidget,
    "comments",
    "A conversation with this dashboard's lead, or a bot you pick.",
    {
      userConfig: {
        botId: {
          type: "text",
          defaultValue: "",
          displayName: "Bot",
          instructions: "The bot to talk to. Empty: the dashboard's lead.",
          required: false,
        },
      },
    },
  ),
  dashWidget(
    "Team",
    "Team",
    TeamWidget,
    "users",
    "This dashboard's bots and what each is doing.",
  ),
];

/** Register the built-in bot widgets with a ComponentManager. */
export function registerBotWidgets(componentManager) {
  for (const config of BOT_WIDGET_CONFIGS) {
    componentManager.registerWidget(config, config.id);
  }
}
