/**
 * botApi.js
 *
 * Preload bridge for Bot Factory operations: bot CRUD, run control, approvals,
 * and subscription to streamed run/approval events. Mirrors the invoke +
 * event-listener pattern used by llmApi.
 */
const { ipcRenderer } = require("electron");
const {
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
  BOTS_BUILTIN_INSTRUCTIONS,
  BOTS_DISMISS_LAYERS_NOTICE,
  BOTS_SET_LEAD_ENABLED,
  BOTS_GET_TEAM_SETTINGS,
  BOTS_GET_TEAM_VALUES,
  BOTS_SET_TEAM_VALUES,
  BOTS_DISMISS_LEAD_INTRO,
  BOTS_GET_SETTINGS,
  BOTS_LIST_DASH_TEAM,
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
  BOTS_SET_SETTINGS,
  BOTS_ASK_LEAD,
  BOTS_KEEP_PICTURE,
  BOTS_PICTURE,
  BOTS_ASK_WITH_PICTURES,
  BOTS_LIST_LEADS,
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
  BOTS_GET_RUNS,
  BOTS_GET_LATEST_RESULT,
  BOTS_LIST_RECENT_RUNS,
  BOTS_LAST_RUNS,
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
} = require("../events/botEvents");
const { JOBS_STEP_LOG, JOBS_AHEAD } = require("../events/flowEvents");

let _nextListenerId = 0;
const _listenerMap = new Map();

function _addListener(channel, callback) {
  const id = String(++_nextListenerId);
  const wrapped = (_event, data) => callback(data);
  ipcRenderer.on(channel, wrapped);
  _listenerMap.set(id, { channel, wrapped });
  return id;
}

const botApi = {
  list: () => ipcRenderer.invoke(BOTS_LIST),
  get: (botId) => ipcRenderer.invoke(BOTS_GET, { botId }),
  save: (definition) => ipcRenderer.invoke(BOTS_SAVE, { definition }),
  delete: (botId) => ipcRenderer.invoke(BOTS_DELETE, { botId }),

  /** Start a run. Stream events arrive via onStream(). */
  /** Start a run; `continueConversation` replies within its last session. */
  run: (botId, prompt, continueConversation = false, opts = {}) =>
    ipcRenderer.invoke(BOTS_RUN, {
      botId,
      prompt,
      continueConversation,
      // A Dash team run inside a Create plan: that plan's memory (4e-1).
      planId: (opts && opts.planId) || null,
      // The team it runs for, when it's on several (DASH-347); else its
      // first team.
      workspaceId:
        opts && opts.workspaceId != null ? String(opts.workspaceId) : null,
    }),
  /** The bot's latest runs (oldest first), answers decrypted. */
  getRuns: (botId, limit) =>
    ipcRenderer.invoke(BOTS_GET_RUNS, { botId, limit }),
  /** The latest result a bot sent, by its result event type (TD-002). */
  getLatestResult: (eventType) =>
    ipcRenderer.invoke(BOTS_GET_LATEST_RESULT, { eventType }),
  stop: (botId) => ipcRenderer.invoke(BOTS_STOP, { botId }),
  /**
   * Test a bot from its form, saved or not (bot-test-run): its events stream
   * on onStream under testId (stop it with stop(testId)); resolves to what
   * it returned and its shape.
   */
  test: (definition, { testId, prompt = "", keep = true } = {}) =>
    ipcRenderer.invoke(BOTS_TEST, { definition, testId, prompt, keep }),
  /** Save this dashboard's team as a .team.json (TEAM-006). meta: { name, description } */
  exportTeam: (workspaceId, meta) =>
    ipcRenderer.invoke(BOTS_EXPORT_TEAM, { workspaceId, meta }),
  /** Pick and check a .team.json; returns { manifest, plan } for review (TEAM-007). */
  previewTeamImport: (workspaceId) =>
    ipcRenderer.invoke(BOTS_PREVIEW_TEAM_IMPORT, { workspaceId }),
  /** Install a reviewed team into this dashboard (new, paused bots); roles = the bots picked (all when omitted). */
  installTeam: (workspaceId, manifest, choices, roles, values) =>
    ipcRenderer.invoke(BOTS_INSTALL_TEAM, {
      workspaceId,
      manifest,
      choices,
      roles,
      // Its settings, as filled in on the review screen (DASH-57).
      values,
    }),
  /** Bot and team packages in the registry: opts { query, type: "bot"|"bot-team"|null }. */
  searchRegistry: (opts) => ipcRenderer.invoke(BOTS_SEARCH_REGISTRY, opts),
  /** Download + verify + check a registry package; returns { previewId, manifest, plan, source }. */
  previewRegistryInstall: (workspaceId, packageRef) =>
    ipcRenderer.invoke(BOTS_PREVIEW_REGISTRY_INSTALL, {
      workspaceId,
      packageRef,
    }),
  /** Install a previewed registry package (from the main process's checked copy). */
  installFromRegistry: (workspaceId, previewId, choices, roles, values) =>
    ipcRenderer.invoke(BOTS_INSTALL_FROM_REGISTRY, {
      workspaceId,
      previewId,
      choices,
      roles,
      values,
    }),
  /**
   * What publishing would send (TEAM-006): opts { kind: "team"|"bot",
   * workspaceId?, botId?, name? } → { pkg, notIncluded, suggested, signedIn }.
   */
  previewPublish: (opts) => ipcRenderer.invoke(BOTS_PREVIEW_PUBLISH, opts),
  /** Publish a bot or team to the registry: opts + meta { displayName, name, version, description, visibility }. */
  publish: (opts) => ipcRenderer.invoke(BOTS_PUBLISH, opts),
  /** Show a bot (or the team's activity) on the dashboard: opts { kind: "results"|"activity", botId? }. */
  addBotWidget: (workspaceId, opts) =>
    ipcRenderer.invoke(BOTS_ADD_WIDGET, { workspaceId, ...(opts || {}) }),
  /** Link a Bot results widget to a bot on its dashboard's team. */
  bindBotWidget: (workspaceId, widgetId, botId) =>
    ipcRenderer.invoke(BOTS_BIND_WIDGET, { workspaceId, widgetId, botId }),
  /** The latest runs across every bot, newest first (the Bot monitor). */
  listRecentRuns: (limit) =>
    ipcRenderer.invoke(BOTS_LIST_RECENT_RUNS, { limit }),
  /** Each bot's latest run, by bot id (the Bots dock's contacts). */
  lastRuns: () => ipcRenderer.invoke(BOTS_LAST_RUNS),

  /** Resolve a pending approval. decision: { allow, reason? } */
  approve: (approvalId, decision) =>
    ipcRenderer.invoke(BOTS_APPROVE, { approvalId, decision }),
  listApprovals: () => ipcRenderer.invoke(BOTS_LIST_APPROVALS),

  // --- Budgets (US-019) ---
  getBudgets: () => ipcRenderer.invoke(BOTS_GET_BUDGETS),
  /** scope: "bot"|"workspace"|"global"; the limit: dollars a month, or
   *  { amount, period: "day"|"week"|"month" } (DASH-324), or null. Sent as
   *  `monthlyUsd`, the name dash-electron's handler passes on. */
  setBudget: (scope, id, monthlyUsd) =>
    ipcRenderer.invoke(BOTS_SET_BUDGET, { scope, id, monthlyUsd }),
  getSpend: (month) => ipcRenderer.invoke(BOTS_GET_SPEND, { month }),
  resumeBudget: (botId) => ipcRenderer.invoke(BOTS_RESUME_BUDGET, { botId }),
  /** Every bot's budget picture: { [botId]: { overall, over, limit, spent } }. */
  budgetStatus: () => ipcRenderer.invoke(BOTS_BUDGET_STATUS),
  /** This month's spending: { month, overall, bots, dashboards, providers }. */
  spendingSummary: () => ipcRenderer.invoke(BOTS_SPENDING_SUMMARY),
  /** What a team's bots spent in a period ("day" | "week" | "month"):
   *  { period, periodKey, team: { usd }, bots: [{ id, name, usd }] }. */
  spendingForPeriod: (teamId, period) =>
    ipcRenderer.invoke(BOTS_SPENDING_FOR_PERIOD, { teamId, period }),
  /** The audit log, newest first: { botIds?, kinds?, before?, limit? } →
   *  { entries, more }. */
  auditLog: (filters) => ipcRenderer.invoke(BOTS_AUDIT_LOG, filters || {}),
  /** The bot a notification click asked to open ({ botId } or null), once. */
  takeOpenRequest: () => ipcRenderer.invoke(BOTS_TAKE_OPEN_REQUEST),

  // --- Background / pause (US-014, US-018) ---
  listRunning: () => ipcRenderer.invoke(BOTS_LIST_RUNNING),
  pauseAll: () => ipcRenderer.invoke(BOTS_PAUSE_ALL),
  resumeAll: () => ipcRenderer.invoke(BOTS_RESUME_ALL),
  pauseBot: (botId) => ipcRenderer.invoke(BOTS_PAUSE_BOT, { botId }),
  resumeBot: (botId) => ipcRenderer.invoke(BOTS_RESUME_BOT, { botId }),
  getPauseState: () => ipcRenderer.invoke(BOTS_GET_PAUSE_STATE),

  /** The user's Dash MCP providers a bot can use: [{ name, type, running, toolCount }]. */
  listToolSources: (workspaceId = null) =>
    ipcRenderer.invoke(BOTS_LIST_TOOL_SOURCES, { workspaceId }),

  /**
   * The connectors in the user's Claude account, from their signed-in Claude
   * Code CLI: { state, connectors: [{ server, name, status, tools }], checkedAt }.
   */
  listClaudeConnectors: (opts = {}) =>
    ipcRenderer.invoke(BOTS_LIST_CLAUDE_CONNECTORS, {
      refresh: !!(opts && opts.refresh),
      // Reconnect: one connector by its server name, or true for every one
      // not connected — a fresh check that waits longer.
      ...(opts && opts.reconnect ? { reconnect: opts.reconnect } : {}),
    }),
  /** Use this Claude Code from now on (null: the first on the PATH). */
  useClaudeCli: (path = null) =>
    ipcRenderer.invoke(BOTS_USE_CLAUDE_CLI, { path }),
  /** Stop trying a connector for an hour (on), or try it now (off). */
  setConnectorGivenUp: (server, on = true) =>
    ipcRenderer.invoke(BOTS_CONNECTOR_GIVEN_UP, { server, on: !!on }),

  /** Remembered approvals ("Always allow"): { [provider]: { tools, folders } }. */
  getGrants: (botId) => ipcRenderer.invoke(BOTS_GET_GRANTS, { botId }),
  /** Revoke one remembered tool approval; resolves to the updated summary. */
  revokeGrant: (botId, serverName, toolName) =>
    ipcRenderer.invoke(BOTS_REVOKE_GRANT, { botId, serverName, toolName }),
  /**
   * Everything a bot may do without asking, one row each:
   * { kind: "tool", provider, tool } | { kind: "builtin", tool, site|page }.
   */
  listAlwaysAllowed: (botId) =>
    ipcRenderer.invoke(BOTS_LIST_ALWAYS_ALLOWED, { botId }),
  /** Ask again for one row; resolves to the new list. */
  forgetAlwaysAllowed: (botId, row) =>
    ipcRenderer.invoke(BOTS_FORGET_ALWAYS_ALLOWED, { botId, row }),
  /**
   * A provider's remembered tools: "anywhere" in its files, back to their
   * "folders", or "all-tools" ahead of time. Resolves to the new list.
   */
  changeAlwaysAllowed: (botId, provider, action) =>
    ipcRenderer.invoke(BOTS_CHANGE_ALWAYS_ALLOWED, { botId, provider, action }),

  // ---- Team leads (bot-teams TEAM-002 / TEAM-003) ----
  /** Make sure a dashboard has its idle lead. → { lead, created, reason? } */
  ensureLead: (workspaceId, dashboardName) =>
    ipcRenderer.invoke(BOTS_ENSURE_LEAD, { workspaceId, dashboardName }),
  /** Turn a dashboard's lead off (removes it) or back on. */
  setLeadEnabled: (workspaceId, enabled, dashboardName) =>
    ipcRenderer.invoke(BOTS_SET_LEAD_ENABLED, {
      workspaceId,
      enabled,
      dashboardName,
    }),
  /** { leadEnabled, introDismissed? } for a dashboard. */
  getTeamSettings: (workspaceId) =>
    ipcRenderer.invoke(BOTS_GET_TEAM_SETTINGS, { workspaceId }),
  /** Name a team's workflow ("" clears it) → its team settings. */
  setWorkflowName: (workspaceId, name) =>
    ipcRenderer.invoke(BOTS_SET_WORKFLOW_NAME, { workspaceId, name }),
  /**
   * Give a copied dashboard's team the original's settings and spending
   * limits. `bots`: [{ from, to }] ids, each original bot and its copy.
   */
  copyTeamSettings: (fromId, toId, bots = []) =>
    ipcRenderer.invoke(BOTS_COPY_TEAM_SETTINGS, { fromId, toId, bots }),
  /** A team's settings (DASH-57): { declared, values, usedBy }. */
  getTeamValues: (workspaceId) =>
    ipcRenderer.invoke(BOTS_GET_TEAM_VALUES, { workspaceId }),
  /** Change them: change { declare?, values?, remove? } → the same, or { errors }. */
  setTeamValues: (workspaceId, change) =>
    ipcRenderer.invoke(BOTS_SET_TEAM_VALUES, { workspaceId, change }),
  dismissLeadIntro: (workspaceId) =>
    ipcRenderer.invoke(BOTS_DISMISS_LEAD_INTRO, { workspaceId }),
  /** A bot's built-in instructions and the user's own. → { builtin, user } */
  builtinInstructions: (botId) =>
    ipcRenderer.invoke(BOTS_BUILTIN_INSTRUCTIONS, { botId }),
  dismissLayersNotice: (botId) =>
    ipcRenderer.invoke(BOTS_DISMISS_LAYERS_NOTICE, { botId }),
  /**
   * The Dash team's role bots (CRE-011), in role order, each with its
   * summary, tier, recommended model and pause state. Not in list().
   */
  listDashTeam: () => ipcRenderer.invoke(BOTS_LIST_DASH_TEAM),
  /** Build an approved plan (CRE-004): resolves to { buildId, state }. */
  startPlanBuild: (plan, opts = {}) =>
    ipcRenderer.invoke(BOTS_START_PLAN_BUILD, { plan, opts }),
  stopPlanBuild: (buildId) =>
    ipcRenderer.invoke(BOTS_STOP_PLAN_BUILD, { buildId }),
  getPlanBuild: (buildId) =>
    ipcRenderer.invoke(BOTS_GET_PLAN_BUILD, { buildId }),
  /** Let Builder fix it (4d-3): resolves at once; progress on onPlanBuild. */
  fixPlanBuild: (buildId, stepId) =>
    ipcRenderer.invoke(BOTS_FIX_PLAN_BUILD, { buildId, stepId }),
  /** Try a failed Dash step again. */
  retryPlanBuild: (buildId, stepId) =>
    ipcRenderer.invoke(BOTS_RETRY_PLAN_BUILD, { buildId, stepId }),
  /** Run the steps that waited for a provider (now connected). */
  resumePlanBuild: (buildId) =>
    ipcRenderer.invoke(BOTS_RESUME_PLAN_BUILD, { buildId }),
  /** A cell build's preview: Looks good, with the picks { providers, settings }. */
  approvePlanStep: (buildId, stepId, inputs = {}) =>
    ipcRenderer.invoke(BOTS_APPROVE_PLAN_STEP, { buildId, stepId, inputs }),
  /**
   * A cell build's preview: Change something — back to the Builder. `marks`
   * (Mark a spot): { rect, spots } — the preview's place in the window and
   * the boxes drawn on it; the app takes the picture.
   */
  revisePlanStep: (buildId, stepId, note, marks = null) =>
    ipcRenderer.invoke(BOTS_REVISE_PLAN_STEP, {
      buildId,
      stepId,
      note,
      marks,
    }),
  /** Remove what the build made: { removed, kept } or { error }. */
  /** Create's Recent (4e-1): summaries, newest first. */
  listCreateRecent: () => ipcRenderer.invoke(CREATE_RECENT_LIST),
  /** One conversation, whole — to reopen it. */
  getCreateRecent: (id) => ipcRenderer.invoke(CREATE_RECENT_GET, { id }),
  /** Save a conversation as it goes: { id?, prompt?, conversation? } → { id }. */
  saveCreateRecent: (entry) =>
    ipcRenderer.invoke(CREATE_RECENT_SAVE, { entry }),
  /** Remove a conversation; `{ deleteGoals: true }` removes the goals it started too. */
  removeCreateRecent: (id, opts = {}) =>
    ipcRenderer.invoke(CREATE_RECENT_REMOVE, {
      id,
      deleteGoals: !!(opts && opts.deleteGoals),
    }),
  removePlanBuild: (buildId) =>
    ipcRenderer.invoke(BOTS_REMOVE_PLAN_BUILD, { buildId }),
  /** Global bot settings: { autoLeads, dashTeam: { models } }. */
  getSettings: () => ipcRenderer.invoke(BOTS_GET_SETTINGS),
  setSettings: (patch) => ipcRenderer.invoke(BOTS_SET_SETTINGS, { patch }),
  /**
   * Ask a lead; `continueConversation` resumes its session for follow-ups.
   * Streams on onStream; resolves to the run record (answer in `output`).
   * `shown`: what was typed, when the question carries more; names its job.
   */
  askLead: (
    botId,
    question,
    continueConversation = false,
    via = null,
    conversationId = null,
    shown = null,
  ) =>
    ipcRenderer.invoke(BOTS_ASK_LEAD, {
      botId,
      question,
      continueConversation,
      via,
      conversationId,
      shown,
    }),
  /** Keep a picture for a lead (LW-PIC), a data URL: { file } or { error }. */
  keepPicture: (dataUrl) => ipcRenderer.invoke(BOTS_KEEP_PICTURE, { dataUrl }),
  /** A picture kept that way, as a data URL, or null. */
  picture: (file) => ipcRenderer.invoke(BOTS_PICTURE, { file }),
  /** Start a job's first bot with the pictures given for it (LW-PIC-6). */
  runWithPictures: (botId, text, pictures) =>
    ipcRenderer.invoke(BOTS_ASK_WITH_PICTURES, {
      botId,
      text,
      pictures,
      start: true,
    }),
  /** Ask a team's lead or the Dash Lead with pictures ([file]). */
  askWithPictures: (
    botId,
    text,
    pictures,
    { continueConversation = false, conversationId = null, shown = null } = {},
  ) =>
    ipcRenderer.invoke(BOTS_ASK_WITH_PICTURES, {
      botId,
      text,
      pictures,
      continueConversation,
      conversationId,
      shown,
    }),
  /**
   * Team leads by dashboard for the AI Assistant's "To:" picker (TEAM-013):
   * [{ botId, leadName, dashboardId, dashboardName, dashboardLabel,
   *    running, paused, overBudget }].
   */
  listLeads: () => ipcRenderer.invoke(BOTS_LIST_LEADS),

  // ---- Tasks via MCP (bot-teams TEAM-016) ----
  /** A team's tasks via MCP, newest first (all teams without one). */
  listMcpTasks: (workspaceId = null, limit = 20) =>
    ipcRenderer.invoke(BOTS_LIST_MCP_TASKS, { workspaceId, limit }),
  // ---- Jobs: each chain of work through a team lead (DASH-28, DASH-31) ----
  /**
   * Jobs, newest change first; one dashboard's with workspaceId. Options:
   * `open` — only those still going; `limit` — at most that many; `work` —
   * without questions to a lead.
   */
  listJobs: (
    workspaceId = null,
    { open = false, limit = null, work = false } = {},
  ) => ipcRenderer.invoke(BOTS_LIST_JOBS, { workspaceId, open, limit, work }),
  /** One job with its steps, or null. */
  getJob: (jobId) => ipcRenderer.invoke(BOTS_GET_JOB, { jobId }),
  /** Stop every bot still running in the job. */
  stopJob: (jobId) => ipcRenderer.invoke(BOTS_STOP_JOB, { jobId }),
  /**
   * A job step's log (DASH-168): what its bot was told and did, and its
   * checks' output — { events, cut }. Live with onJobLog.
   */
  jobStepLog: (jobId, stepId) =>
    ipcRenderer.invoke(JOBS_STEP_LOG, { jobId, stepId }),
  /** The bots still to come in a job's chain: [{ botId, botName }]. */
  jobAhead: (jobId) => ipcRenderer.invoke(JOBS_AHEAD, { jobId }),
  /** Delete a finished job (only the user deletes jobs). */
  deleteJob: (jobId) => ipcRenderer.invoke(BOTS_DELETE_JOB, { jobId }),
  // Run a failed job again from a step, with a note (DASH-122).
  // Run the whole job again from its first bot (DASH-165). The IPC keeps
  // its DASH-122 name, so an app's handler (botController.rerunStep)
  // needs no change: it restarts the job whatever step it's given.
  // Run again re-checks each bot's passed work and reuses it (DASH-185);
  // { startOver: true } runs every bot for real. Start over rides the
  // step id ("start-over"), so the app's handler needs no change.
  rerunJob: (jobId, note = "", { startOver = false } = {}) =>
    ipcRenderer.invoke(BOTS_RERUN_STEP, {
      jobId,
      stepId: startOver ? "start-over" : null,
      note,
    }),
  rerunStep: (jobId, stepId, note = "") =>
    ipcRenderer.invoke(BOTS_RERUN_STEP, { jobId, stepId, note }),
  /** The Dash Lead's routing log, newest first. */
  listMcpRoutes: (limit = 20) =>
    ipcRenderer.invoke(BOTS_LIST_MCP_ROUTES, { limit }),
  /** The teams that take tasks via MCP: [{ id, asksPassphrase }]. */
  listMcpTaskTeams: () => ipcRenderer.invoke(BOTS_LIST_MCP_TASK_TEAMS),
  /** The team's "Takes tasks via MCP" switch. */
  setTakesMcpTasks: (workspaceId, on) =>
    ipcRenderer.invoke(BOTS_SET_TAKES_MCP_TASKS, { workspaceId, on }),
  /** The team's "Ask for a passphrase first" switch. */
  setAsksTaskPassphrase: (workspaceId, on) =>
    ipcRenderer.invoke(BOTS_SET_ASKS_TASK_PASSPHRASE, { workspaceId, on }),
  /** The team's "One job at a time" switch (DASH-81). */
  setOneJobAtATime: (workspaceId, on) =>
    ipcRenderer.invoke(BOTS_SET_ONE_JOB_AT_A_TIME, { workspaceId, on }),
  /** Check packages (DASH-106): here, in the registry, install, remove. */
  listCheckPackages: () => ipcRenderer.invoke(BOTS_CHECK_PACKAGES_LIST, {}),
  searchCheckPackages: (query) =>
    ipcRenderer.invoke(BOTS_CHECK_PACKAGES_SEARCH, { query }),
  installCheckPackage: (ref, version = null) =>
    ipcRenderer.invoke(BOTS_CHECK_PACKAGE_INSTALL, { ref, version }),
  removeCheckPackage: (ref) =>
    ipcRenderer.invoke(BOTS_CHECK_PACKAGE_REMOVE, { ref }),
  /** Self-tests (DASH-109): the team's test item, and Test team. */
  testTeam: (workspaceId) =>
    ipcRenderer.invoke(BOTS_TEST_TEAM, { workspaceId }),
  /**
   * The Workflow's Dry run (DASH-349): { skip, input: { kind, text },
   * values } → { jobId, botId } or { error }.
   */
  dryRun: (workspaceId, opts = {}) =>
    ipcRenderer.invoke(BOTS_DRY_RUN, { workspaceId, opts }),
  /** What a connection needs to message you: { tool, fields } or { error }. */
  describeMessageWay: (connection) =>
    ipcRenderer.invoke(BOTS_DESCRIBE_MESSAGE_WAY, { connection }),
  /** Send a test there and keep it: { way, ways } or { error }. */
  addMessageWay: (connection, to = {}) =>
    ipcRenderer.invoke(BOTS_ADD_MESSAGE_WAY, { connection, to }),
  /** Your replies there answer Dash, or not: { ways } or { error }. */
  setMessageReplies: (wayId, on) =>
    ipcRenderer.invoke(BOTS_SET_MESSAGE_REPLIES, { wayId, on }),
  /** What a workflow does when a job ends: { pass, fail }. */
  setEndActions: (workspaceId, actions) =>
    ipcRenderer.invoke(BOTS_SET_END_ACTIONS, { workspaceId, actions }),
  /**
   * A job waiting for a folder another team's job works in (DASH-330, W3):
   * Wait for it (it starts when that job ends) or Start anyway (now).
   */
  waitForFolder: (jobId) => ipcRenderer.invoke(BOTS_WAIT_FOR_FOLDER, { jobId }),
  startAnyway: (jobId) => ipcRenderer.invoke(BOTS_START_ANYWAY, { jobId }),
  setTestItem: (workspaceId, item) =>
    ipcRenderer.invoke(BOTS_SET_TEST_ITEM, { workspaceId, item }),
  /** The Add check screen and Set up checks (DASH-110). */
  suggestChecks: (botId) => ipcRenderer.invoke(BOTS_SUGGEST_CHECKS, { botId }),
  draftCheck: (botId, ask) =>
    ipcRenderer.invoke(BOTS_DRAFT_CHECK, { botId, ask }),
  tryCheck: (botId, draft) =>
    ipcRenderer.invoke(BOTS_TRY_CHECK, { botId, draft }),
  saveCheck: (botId, opts) =>
    ipcRenderer.invoke(BOTS_SAVE_CHECK, { botId, ...opts }),
  teamChecks: (workspaceId) =>
    ipcRenderer.invoke(BOTS_TEAM_CHECKS, { workspaceId }),
  resolveTeamCheck: (workspaceId, name, choice) =>
    ipcRenderer.invoke(BOTS_RESOLVE_TEAM_CHECK, { workspaceId, name, choice }),
  reposWithoutChecks: (workspaceId) =>
    ipcRenderer.invoke(BOTS_REPOS_WITHOUT_CHECKS, { workspaceId }),
  setUpRepoChecks: (workspaceId, repoKey) =>
    ipcRenderer.invoke(BOTS_SET_UP_REPO_CHECKS, { workspaceId, repoKey }),
  /** A team's bots use the standard handoff (DASH-101). */
  setUsesHandoffs: (workspaceId, on) =>
    ipcRenderer.invoke(BOTS_SET_USES_HANDOFFS, { workspaceId, on }),
  /** The team's setup, checked (DASH-108): { ok, problems, text }. */
  checkSetup: (workspaceId) =>
    ipcRenderer.invoke(BOTS_CHECK_SETUP, { workspaceId }),
  /** The team's "Wait for approvals up to", in hours (1, 4, 12 or 24). */
  getApprovalWaitHours: (workspaceId) =>
    ipcRenderer.invoke(BOTS_GET_APPROVAL_WAIT_HOURS, { workspaceId }),
  setApprovalWaitHours: (workspaceId, hours) =>
    ipcRenderer.invoke(BOTS_SET_APPROVAL_WAIT_HOURS, { workspaceId, hours }),
  /** { set, short, setAt, lockedUntil } — never the phrase. */
  getTaskPassphraseState: () => ipcRenderer.invoke(BOTS_TASK_PASSPHRASE_STATE),
  /** The phrase itself, for Settings' Show button. */
  revealTaskPassphrase: () => ipcRenderer.invoke(BOTS_TASK_PASSPHRASE_REVEAL),
  /** → { ok, short } or { ok: false, error } */
  setTaskPassphrase: (text) =>
    ipcRenderer.invoke(BOTS_TASK_PASSPHRASE_SET, { text }),
  removeTaskPassphrase: () => ipcRenderer.invoke(BOTS_TASK_PASSPHRASE_REMOVE),
  /** "Unlock now" after 5 wrong passphrases. */
  unlockMcpTasks: () => ipcRenderer.invoke(BOTS_UNLOCK_MCP_TASKS),
  /** Bots via MCP (DASH-37): { asksPassphrase, allTeams, teams: [workspaceId] }. */
  getMcpBotSettings: () => ipcRenderer.invoke(BOTS_MCP_BOT_SETTINGS),
  /** "Ask for the task passphrase to create or change a bot". */
  setAsksBotPassphrase: (on) =>
    ipcRenderer.invoke(BOTS_SET_ASKS_BOT_PASSPHRASE, { on }),
  /**
   * A team in "Which teams": MCP clients may list, create and change its
   * bots. workspaceId "*": all teams, including new ones.
   */
  setTakesMcpBots: (workspaceId, on) =>
    ipcRenderer.invoke(BOTS_SET_TAKES_MCP_BOTS, { workspaceId, on }),
  /** Bot changes over MCP waiting for the user (DASH-42). */
  listWaitingBotChanges: () => ipcRenderer.invoke(BOTS_LIST_WAITING_CHANGES),
  /** Confirm (allow) or deny one: { status, message }. */
  answerWaitingBotChange: (id, allow) =>
    ipcRenderer.invoke(BOTS_ANSWER_WAITING_CHANGE, { id, allow }),
  onWaitingBotChanges: (callback) =>
    _addListener(BOT_WAITING_CHANGES_CHANGED, callback),

  /** Subscribe to streamed run events: { botId, event }. */
  onStream: (callback) => _addListener(BOT_STREAM, callback),
  /** Subscribe to new pending approvals: { id, request }. */
  onApprovalPending: (callback) => _addListener(BOT_APPROVAL_PENDING, callback),
  /** callback({ approvals }) — the full pending list after any change. */
  onApprovalsChanged: (callback) =>
    _addListener(BOT_APPROVALS_CHANGED, callback),
  /** Subscribe to budget warn/exceeded alerts. */
  onBudgetAlert: (callback) => _addListener(BOT_BUDGET_ALERT, callback),
  /** Subscribe to active-run count changes: { count, running }. */
  onRunActive: (callback) => _addListener(BOT_RUN_ACTIVE, callback),
  /** A bot was created, edited or deleted anywhere — refresh lists. */
  onListChanged: (callback) => _addListener(BOT_LIST_CHANGED, callback),
  /** A notification asked to open a bot — call takeOpenRequest(). */
  onOpenRequest: (callback) => _addListener(BOT_OPEN_REQUEST, callback),
  /** A plan build's progress: ({ buildId, state }) after every change. */
  onPlanBuild: (callback) => _addListener(BOT_PLAN_BUILD_PROGRESS, callback),
  /** Tasks via MCP, the routing log, the passphrase or the lock changed. */
  onMcpTasksChanged: (callback) =>
    _addListener(BOT_MCP_TASKS_CHANGED, callback),
  /** A job started, moved on or ended: { jobId, workspaceId, status }. */
  onJobsChanged: (callback) => _addListener(BOT_JOBS_CHANGED, callback),
  /** A job step's new log events: { jobId, stepId, events }. */
  onJobLog: (callback) => _addListener(BOT_JOB_LOG, callback),
  /** Recent changed (a save, a build's progress, a removal). */
  onCreateRecent: (callback) => _addListener(CREATE_RECENT_CHANGED, callback),

  removeListener: (id) => {
    const entry = _listenerMap.get(id);
    if (!entry) return false;
    ipcRenderer.removeListener(entry.channel, entry.wrapped);
    _listenerMap.delete(id);
    return true;
  },
};

module.exports = botApi;
