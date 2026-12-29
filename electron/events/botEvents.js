/**
 * Event Constants File - Bot Factory Events
 *
 * IPC channels for the Bot Factory: bot CRUD, run control, approvals, and the
 * streamed run/approval events pushed back to the renderer.
 */

// --- Renderer → Main (invoke) ---
const BOTS_LIST = "bots-list";
const BOTS_GET = "bots-get";
const BOTS_SAVE = "bots-save";
const BOTS_DELETE = "bots-delete";
const BOTS_RUN = "bots-run";
const BOTS_STOP = "bots-stop";
// Test a bot from its form, saved or not (bot-test-run).
const BOTS_TEST = "bots-test";
const BOTS_APPROVE = "bots-approve";
const BOTS_LIST_APPROVALS = "bots-list-approvals";
const BOTS_GET_BUDGETS = "bots-get-budgets";
const BOTS_SET_BUDGET = "bots-set-budget";
const BOTS_GET_SPEND = "bots-get-spend";
const BOTS_RESUME_BUDGET = "bots-resume-budget";
// Every bot's budget picture (US-019, the Bots dock).
const BOTS_BUDGET_STATUS = "bots-budget-status";
// This month's spending by bot, dashboard, provider and overall (US-019).
const BOTS_SPENDING_SUMMARY = "bots-spending-summary";
// What each bot of a team spent today, this week or this month (DASH-334).
const BOTS_SPENDING_FOR_PERIOD = "bots-spending-for-period";
// The saved audit log, newest first (US-003 AC5, US-014 AC9, US-019 AC6).
const BOTS_AUDIT_LOG = "bots-audit-log";
// The bot a notification click asked to open, taken once (US-018 AC5).
const BOTS_TAKE_OPEN_REQUEST = "bots-take-open-request";
const BOTS_LIST_RUNNING = "bots-list-running";
const BOTS_PAUSE_ALL = "bots-pause-all";
const BOTS_RESUME_ALL = "bots-resume-all";
const BOTS_PAUSE_BOT = "bots-pause-bot";
const BOTS_RESUME_BOT = "bots-resume-bot";
const BOTS_GET_PAUSE_STATE = "bots-get-pause-state";
const BOTS_LIST_TOOL_SOURCES = "bots-list-tool-sources";
// The connectors in the user's Claude account (Claude connector providers).
const BOTS_LIST_CLAUDE_CONNECTORS = "bots-list-claude-connectors";
// A connector's details: the Claude Code to use; a connector Dash has
// stopped trying (and Try once more now).
const BOTS_USE_CLAUDE_CLI = "bots-use-claude-cli";
const BOTS_CONNECTOR_GIVEN_UP = "bots-connector-given-up";
const BOTS_GET_GRANTS = "bots-get-grants";
const BOTS_REVOKE_GRANT = "bots-revoke-grant";
// Everything a bot may do without asking, and Ask again for one of them.
const BOTS_LIST_ALWAYS_ALLOWED = "bots-list-always-allowed";
const BOTS_FORGET_ALWAYS_ALLOWED = "bots-forget-always-allowed";
// Widen, narrow or allow all of a provider's tools (DASH-30, DASH-29).
const BOTS_CHANGE_ALWAYS_ALLOWED = "bots-change-always-allowed";
// Team leads (bot-teams TEAM-002 / TEAM-003).
const BOTS_ENSURE_LEAD = "bots-ensure-lead";
const BOTS_SET_LEAD_ENABLED = "bots-set-lead-enabled";
const BOTS_GET_TEAM_SETTINGS = "bots-get-team-settings";
// A team's settings used as {name} in its bots (DASH-57).
const BOTS_GET_TEAM_VALUES = "bots-get-team-values";
const BOTS_SET_TEAM_VALUES = "bots-set-team-values";
const BOTS_DISMISS_LEAD_INTRO = "bots-dismiss-lead-intro";
// A bot's built-in instructions, for its settings (TEAM-017).
const BOTS_BUILTIN_INSTRUCTIONS = "bots-builtin-instructions";
const BOTS_DISMISS_LAYERS_NOTICE = "bots-dismiss-layers-notice";
const BOTS_GET_SETTINGS = "bots-get-settings";
const BOTS_SET_SETTINGS = "bots-set-settings";
const BOTS_ASK_LEAD = "bots-ask-lead";
// AI Assistant recipient picker (TEAM-013): team leads by dashboard.
const BOTS_LIST_LEADS = "bots-list-leads";
// The Dash team (create-entry CRE-011): its four role bots for the Bots page.
const BOTS_LIST_DASH_TEAM = "bots-list-dash-team";
// Tasks via MCP (bot-teams TEAM-016): a team's tasks, the Dash Lead's
// routing log, which teams take tasks, and the task passphrase.
const BOTS_LIST_MCP_TASKS = "bots-list-mcp-tasks";
// Jobs: each chain of work through a team lead (DASH-28, DASH-31).
const BOTS_LIST_JOBS = "bots-list-jobs";
const BOTS_GET_JOB = "bots-get-job";
const BOTS_STOP_JOB = "bots-stop-job";
const BOTS_DELETE_JOB = "bots-delete-job";
// Run a failed job again (DASH-122 name; DASH-165: the whole job, from its
// first bot — the step it names is ignored).
const BOTS_RERUN_STEP = "bots-rerun-step";
const BOTS_LIST_MCP_ROUTES = "bots-list-mcp-routes";
const BOTS_LIST_MCP_TASK_TEAMS = "bots-list-mcp-task-teams";
const BOTS_SET_TAKES_MCP_TASKS = "bots-set-takes-mcp-tasks";
const BOTS_SET_ASKS_TASK_PASSPHRASE = "bots-set-asks-task-passphrase";
// A team runs one job at a time (DASH-81).
const BOTS_SET_ONE_JOB_AT_A_TIME = "bots-set-one-job-at-a-time";
// A team's workflow name (Create's dashboard copy, release 8).
const BOTS_SET_WORKFLOW_NAME = "bots-set-workflow-name";
// A copied dashboard's team gets the original's settings.
const BOTS_COPY_TEAM_SETTINGS = "bots-copy-team-settings";
// The Workflow's Dry run (DASH-349).
const BOTS_DRY_RUN = "bots-dry-run";
// Messages to the user (TEAM-018 AC31, AC33).
const BOTS_DESCRIBE_MESSAGE_WAY = "bots-describe-message-way";
const BOTS_ADD_MESSAGE_WAY = "bots-add-message-way";
const BOTS_SET_MESSAGE_REPLIES = "bots-set-message-replies"; // { wayId, on }
const BOTS_SET_END_ACTIONS = "bots-set-end-actions";
// Pictures in a lead's conversation (lead workspace LW-PIC).
const BOTS_KEEP_PICTURE = "bots-keep-picture";
const BOTS_PICTURE = "bots-picture";
const BOTS_ASK_WITH_PICTURES = "bots-ask-with-pictures";
// A job waiting for a folder another team's job works in (DASH-330, W3):
// Wait for it, or Start anyway.
const BOTS_WAIT_FOR_FOLDER = "bots-wait-for-folder";
const BOTS_START_ANYWAY = "bots-start-anyway";
// A team uses the standard handoff between its bots (DASH-101).
const BOTS_SET_USES_HANDOFFS = "bots-set-uses-handoffs";
// Check packages (DASH-106).
const BOTS_CHECK_PACKAGES_LIST = "bots-check-packages-list";
const BOTS_CHECK_PACKAGES_SEARCH = "bots-check-packages-search";
const BOTS_CHECK_PACKAGE_INSTALL = "bots-check-package-install";
const BOTS_CHECK_PACKAGE_REMOVE = "bots-check-package-remove";
// Self-tests (DASH-109).
const BOTS_TEST_TEAM = "bots-test-team";
const BOTS_SET_TEST_ITEM = "bots-set-test-item";
// The Add check screen and Set up checks (DASH-110).
const BOTS_SUGGEST_CHECKS = "bots-suggest-checks";
const BOTS_DRAFT_CHECK = "bots-draft-check";
const BOTS_TRY_CHECK = "bots-try-check";
const BOTS_SAVE_CHECK = "bots-save-check";
const BOTS_TEAM_CHECKS = "bots-team-checks";
const BOTS_RESOLVE_TEAM_CHECK = "bots-resolve-team-check";
const BOTS_REPOS_WITHOUT_CHECKS = "bots-repos-without-checks";
const BOTS_SET_UP_REPO_CHECKS = "bots-set-up-repo-checks";
// The team's setup, checked (DASH-108).
const BOTS_CHECK_SETUP = "bots-check-setup";
// The team's "Wait for approvals up to" (DASH-32).
const BOTS_GET_APPROVAL_WAIT_HOURS = "bots-get-approval-wait-hours";
const BOTS_SET_APPROVAL_WAIT_HOURS = "bots-set-approval-wait-hours";
const BOTS_TASK_PASSPHRASE_STATE = "bots-task-passphrase-state";
const BOTS_TASK_PASSPHRASE_REVEAL = "bots-task-passphrase-reveal";
const BOTS_TASK_PASSPHRASE_SET = "bots-task-passphrase-set";
const BOTS_TASK_PASSPHRASE_REMOVE = "bots-task-passphrase-remove";
const BOTS_UNLOCK_MCP_TASKS = "bots-unlock-mcp-tasks";
// Bots made or changed via MCP (DASH-37): the passphrase switch and
// which teams' bots MCP clients may list, create and change.
const BOTS_MCP_BOT_SETTINGS = "bots-mcp-bot-settings";
const BOTS_SET_ASKS_BOT_PASSPHRASE = "bots-set-asks-bot-passphrase";
const BOTS_SET_TAKES_MCP_BOTS = "bots-set-takes-mcp-bots";
// Bot changes over MCP waiting for the user (DASH-42/43): listed and
// answered in Needs you; the list changed.
const BOTS_LIST_WAITING_CHANGES = "bots-list-waiting-changes";
const BOTS_ANSWER_WAITING_CHANGE = "bots-answer-waiting-change"; // { id, allow }
const BOT_WAITING_CHANGES_CHANGED = "bot-waiting-changes-changed"; // {}
// Building an approved plan (create-entry CRE-004, phase 4d).
const BOTS_START_PLAN_BUILD = "bots-start-plan-build";
const BOTS_STOP_PLAN_BUILD = "bots-stop-plan-build";
const BOTS_GET_PLAN_BUILD = "bots-get-plan-build";
// After a build (4d-3): fix / retry a failed step, resume what waited for a
// provider, remove what was built.
const BOTS_FIX_PLAN_BUILD = "bots-fix-plan-build";
const BOTS_RETRY_PLAN_BUILD = "bots-retry-plan-build";
const BOTS_RESUME_PLAN_BUILD = "bots-resume-plan-build";
// A cell build's preview (consolidation Phase 2b): Looks good / Change something.
const BOTS_APPROVE_PLAN_STEP = "bots-approve-plan-step";
const BOTS_REVISE_PLAN_STEP = "bots-revise-plan-step";
const BOTS_REMOVE_PLAN_BUILD = "bots-remove-plan-build";
// Create's Recent (4e-1): plan conversations and their builds.
const CREATE_RECENT_LIST = "create-recent-list";
const CREATE_RECENT_GET = "create-recent-get";
const CREATE_RECENT_SAVE = "create-recent-save";
const CREATE_RECENT_REMOVE = "create-recent-remove";
const CREATE_RECENT_CHANGED = "create-recent-changed";
// Bots view (TEAM-011): a bot run history.
const BOTS_GET_RUNS = "bots-get-runs";
// Bot monitor (TEAM-011 B3): the latest runs across every bot.
const BOTS_LIST_RECENT_RUNS = "bots-list-recent-runs";
// Each bot's latest run — the Bots dock's contacts list (TEAM-015).
const BOTS_LAST_RUNS = "bots-last-runs";
// Team dashboards (TD-002): the latest result a bot sent, for late widgets.
const BOTS_GET_LATEST_RESULT = "bots-get-latest-result";
// Team export/import (TEAM-006/007, slice 1): a dashboard's team as .team.json.
const BOTS_EXPORT_TEAM = "bots-export-team";
const BOTS_PREVIEW_TEAM_IMPORT = "bots-preview-team-import";
const BOTS_INSTALL_TEAM = "bots-install-team";
// Registry publish (TEAM-006 slice 3a): a bot or a team, to the Dash registry.
const BOTS_PREVIEW_PUBLISH = "bots-preview-publish";
const BOTS_PUBLISH = "bots-publish";
// Registry install (TEAM-007 slice 3b): find, preview, install bots and teams.
const BOTS_SEARCH_REGISTRY = "bots-search-registry";
const BOTS_PREVIEW_REGISTRY_INSTALL = "bots-preview-registry-install";
const BOTS_INSTALL_FROM_REGISTRY = "bots-install-from-registry";
// Bot widgets on the dashboard (TEAM-012): add one, or link one to a bot.
const BOTS_ADD_WIDGET = "bots-add-widget";
const BOTS_BIND_WIDGET = "bots-bind-widget";

// --- Main → Renderer (send) ---
const BOT_STREAM = "bot-stream"; // { botId, event: BotEvent }
const BOT_APPROVAL_PENDING = "bot-approval-pending"; // { id, request }
// The whole pending list, after any change (created, answered, denied, timed
// out) — windows replace their copy, so answered approvals disappear
// everywhere. { approvals: [{ id, request, createdAt }] }
const BOT_APPROVALS_CHANGED = "bot-approvals-changed";
const BOT_BUDGET_ALERT = "bot-budget-alert"; // { botId, cost, estimated, status }
const BOT_RUN_ACTIVE = "bot-run-active"; // { count, running: string[] }
// A bot was created, edited or deleted (anywhere) — refresh team lists.
const BOT_LIST_CHANGED = "bot-list-changed"; // {}
// A notification was clicked: open its bot — take it with takeOpenRequest.
const BOT_OPEN_REQUEST = "bot-open-request"; // {}
const BOT_PLAN_BUILD_PROGRESS = "bot-plan-build-progress"; // { buildId, state }
// Tasks via MCP, the routing log, the passphrase or the lock changed.
const BOT_MCP_TASKS_CHANGED = "bot-mcp-tasks-changed"; // {}
const BOT_JOBS_CHANGED = "bot-jobs-changed"; // { jobId, workspaceId, status }
// A job step's log moved on (DASH-168): { jobId, stepId, events }.
const BOT_JOB_LOG = "bot-job-log";

module.exports = {
  BOTS_LIST,
  BOTS_GET,
  BOTS_SAVE,
  BOTS_DELETE,
  BOTS_RUN,
  BOTS_STOP,
  BOTS_TEST,
  BOTS_APPROVE,
  BOTS_LIST_APPROVALS,
  BOTS_GET_BUDGETS,
  BOTS_SET_BUDGET,
  BOTS_GET_SPEND,
  BOTS_RESUME_BUDGET,
  BOTS_BUDGET_STATUS,
  BOTS_SPENDING_SUMMARY,
  BOTS_SPENDING_FOR_PERIOD,
  BOTS_AUDIT_LOG,
  BOTS_TAKE_OPEN_REQUEST,
  BOTS_LIST_RUNNING,
  BOTS_PAUSE_ALL,
  BOTS_RESUME_ALL,
  BOTS_PAUSE_BOT,
  BOTS_RESUME_BOT,
  BOTS_GET_PAUSE_STATE,
  BOTS_LIST_TOOL_SOURCES,
  BOTS_LIST_CLAUDE_CONNECTORS,
  BOTS_USE_CLAUDE_CLI,
  BOTS_CONNECTOR_GIVEN_UP,
  BOTS_GET_GRANTS,
  BOTS_REVOKE_GRANT,
  BOTS_LIST_ALWAYS_ALLOWED,
  BOTS_FORGET_ALWAYS_ALLOWED,
  BOTS_CHANGE_ALWAYS_ALLOWED,
  BOTS_ENSURE_LEAD,
  BOTS_SET_LEAD_ENABLED,
  BOTS_GET_TEAM_SETTINGS,
  BOTS_GET_TEAM_VALUES,
  BOTS_SET_TEAM_VALUES,
  BOTS_DISMISS_LEAD_INTRO,
  BOTS_BUILTIN_INSTRUCTIONS,
  BOTS_DISMISS_LAYERS_NOTICE,
  BOTS_GET_SETTINGS,
  BOTS_SET_SETTINGS,
  BOTS_ASK_LEAD,
  BOTS_KEEP_PICTURE,
  BOTS_PICTURE,
  BOTS_ASK_WITH_PICTURES,
  BOTS_LIST_LEADS,
  BOTS_LIST_DASH_TEAM,
  BOTS_LIST_MCP_TASKS,
  BOTS_LIST_JOBS,
  BOTS_GET_JOB,
  BOTS_STOP_JOB,
  BOTS_DELETE_JOB,
  BOTS_RERUN_STEP,
  BOTS_LIST_MCP_ROUTES,
  BOTS_LIST_MCP_TASK_TEAMS,
  BOTS_SET_TAKES_MCP_TASKS,
  BOTS_SET_ASKS_TASK_PASSPHRASE,
  BOTS_SET_ONE_JOB_AT_A_TIME,
  BOTS_SET_WORKFLOW_NAME,
  BOTS_COPY_TEAM_SETTINGS,
  BOTS_DRY_RUN,
  BOTS_DESCRIBE_MESSAGE_WAY,
  BOTS_ADD_MESSAGE_WAY,
  BOTS_SET_MESSAGE_REPLIES,
  BOTS_SET_END_ACTIONS,
  BOTS_WAIT_FOR_FOLDER,
  BOTS_START_ANYWAY,
  BOTS_SET_USES_HANDOFFS,
  BOTS_CHECK_PACKAGES_LIST,
  BOTS_CHECK_PACKAGES_SEARCH,
  BOTS_CHECK_PACKAGE_INSTALL,
  BOTS_CHECK_PACKAGE_REMOVE,
  BOTS_SUGGEST_CHECKS,
  BOTS_TEST_TEAM,
  BOTS_SET_TEST_ITEM,
  BOTS_DRAFT_CHECK,
  BOTS_TRY_CHECK,
  BOTS_SAVE_CHECK,
  BOTS_TEAM_CHECKS,
  BOTS_RESOLVE_TEAM_CHECK,
  BOTS_REPOS_WITHOUT_CHECKS,
  BOTS_SET_UP_REPO_CHECKS,
  BOTS_CHECK_SETUP,
  BOTS_GET_APPROVAL_WAIT_HOURS,
  BOTS_SET_APPROVAL_WAIT_HOURS,
  BOTS_TASK_PASSPHRASE_STATE,
  BOTS_TASK_PASSPHRASE_REVEAL,
  BOTS_TASK_PASSPHRASE_SET,
  BOTS_TASK_PASSPHRASE_REMOVE,
  BOTS_UNLOCK_MCP_TASKS,
  BOTS_MCP_BOT_SETTINGS,
  BOTS_SET_ASKS_BOT_PASSPHRASE,
  BOTS_SET_TAKES_MCP_BOTS,
  BOTS_LIST_WAITING_CHANGES,
  BOTS_ANSWER_WAITING_CHANGE,
  BOT_WAITING_CHANGES_CHANGED,
  BOTS_START_PLAN_BUILD,
  BOTS_STOP_PLAN_BUILD,
  BOTS_GET_PLAN_BUILD,
  BOTS_FIX_PLAN_BUILD,
  BOTS_RETRY_PLAN_BUILD,
  BOTS_RESUME_PLAN_BUILD,
  BOTS_APPROVE_PLAN_STEP,
  BOTS_REVISE_PLAN_STEP,
  BOTS_REMOVE_PLAN_BUILD,
  CREATE_RECENT_LIST,
  CREATE_RECENT_GET,
  CREATE_RECENT_SAVE,
  CREATE_RECENT_REMOVE,
  CREATE_RECENT_CHANGED,
  BOTS_GET_RUNS,
  BOTS_LIST_RECENT_RUNS,
  BOTS_LAST_RUNS,
  BOTS_GET_LATEST_RESULT,
  BOTS_EXPORT_TEAM,
  BOTS_PREVIEW_TEAM_IMPORT,
  BOTS_INSTALL_TEAM,
  BOTS_PREVIEW_PUBLISH,
  BOTS_PUBLISH,
  BOTS_SEARCH_REGISTRY,
  BOTS_PREVIEW_REGISTRY_INSTALL,
  BOTS_INSTALL_FROM_REGISTRY,
  BOTS_ADD_WIDGET,
  BOTS_BIND_WIDGET,
  BOT_STREAM,
  BOT_APPROVAL_PENDING,
  BOT_APPROVALS_CHANGED,
  BOT_BUDGET_ALERT,
  BOT_RUN_ACTIVE,
  BOT_LIST_CHANGED,
  BOT_OPEN_REQUEST,
  BOT_PLAN_BUILD_PROGRESS,
  BOT_MCP_TASKS_CHANGED,
  BOT_JOBS_CHANGED,
  BOT_JOB_LOG,
};
