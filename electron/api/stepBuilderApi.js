/**
 * stepBuilderApi.js — preload-side IPC for making a No AI bot (bot-teams
 * TEAM-018 AC38–AC40). Exposed to the renderer as mainApi.stepBuilder.
 */
const { ipcRenderer } = require("electron");
const {
  STEP_BUILDER_ACTIONS,
  STEP_BUILDER_DRAFT,
  STEP_BUILDER_TEST,
} = require("../events/stepBuilderEvents");

const stepBuilderApi = {
  /**
   * What a connection can do: { actions: [{ name, title, what, looks,
   * inputs, gives? }] } or { error }. Starts it if it isn't running.
   */
  actions: (connection) =>
    ipcRenderer.invoke(STEP_BUILDER_ACTIONS, { connection }),
  /**
   * The Dash Lead writes it once as fixed steps: { draft: { name, says,
   * job, connection } }, { needsAi }, { question } or { error }.
   */
  draft: (ask, { changes = [], current = null, workspaceId = null } = {}) =>
    ipcRenderer.invoke(STEP_BUILDER_DRAFT, {
      ask,
      changes,
      current,
      workspaceId,
    }),
  /**
   * Try a job: { job, values, steps (tried so far), real (a step's name) }
   * → { steps } or { error }.
   */
  test: (opts) => ipcRenderer.invoke(STEP_BUILDER_TEST, opts),
};

module.exports = stepBuilderApi;
