/**
 * skillsApi.js — preload-side IPC for bot skills (bot-skills PRD, DASH-269).
 * Exposed to the renderer as mainApi.skills. Changes arrive on
 * "skills-changed" via mainApi.skills.onChanged.
 */
const { ipcRenderer } = require("electron");
const {
  SKILLS_LIST,
  SKILLS_GET,
  SKILLS_SAVE,
  SKILLS_REMOVE,
  SKILLS_IMPORT,
  SKILLS_PREVIEW,
  SKILLS_SET_TEAM,
  SKILLS_FIND_SHARED,
  SKILLS_EXTRACT,
  SKILLS_SUGGESTIONS,
  SKILLS_SUGGESTION_ACT,
  SKILLS_CHANGED,
} = require("../events/skillEvents");

const skillsApi = {
  /** Every skill (built-in first) with usedBy, teams and loads30d. */
  list: () => ipcRenderer.invoke(SKILLS_LIST),
  get: (name) => ipcRenderer.invoke(SKILLS_GET, { name }),
  /** Make or change a skill of yours: { name, description, body, version? }. */
  save: (skill) => ipcRenderer.invoke(SKILLS_SAVE, { skill }),
  /** Delete one of yours; `detach` also takes it off bots and teams. */
  remove: (name, { detach = false } = {}) =>
    ipcRenderer.invoke(SKILLS_REMOVE, { name, detach }),
  /** Copy a skill folder (with a SKILL.md) into your skills. */
  importFolder: (dir) => ipcRenderer.invoke(SKILLS_IMPORT, { dir }),
  /**
   * What a skill folder holds, before Import (the Create window, release
   * 8): { skill: { name, description }, files, problems } — nothing copied.
   */
  previewFolder: (dir) => ipcRenderer.invoke(SKILLS_PREVIEW, { dir }),
  /** A team's skills: every bot on the dashboard gets them; the ones in
   *  `always` go in every run's prompt (left out: kept as they are). */
  setTeamSkills: (workspaceId, names, always) =>
    ipcRenderer.invoke(SKILLS_SET_TEAM, { workspaceId, names, always }),
  /** Text two or more of your bots share: [{ text, chars, near, bots }]. */
  findShared: () => ipcRenderer.invoke(SKILLS_FIND_SHARED),
  /**
   * Save as skill: { name, description, body, bots: [{ id, remove }] } —
   * saves it, gives it to each bot and takes `remove` out of its
   * instructions.
   */
  extract: (skill) => ipcRenderer.invoke(SKILLS_EXTRACT, { skill }),
  /**
   * Suggested skills (DASH-273): { open: [pattern + evidence], added:
   * [pattern + the skill added + outcome before/after] }.
   */
  suggestions: () => ipcRenderer.invoke(SKILLS_SUGGESTIONS),
  /** "start" (you're making a skill for it) or "dismiss" (30 days). */
  actOnSuggestion: (key, action) =>
    ipcRenderer.invoke(SKILLS_SUGGESTION_ACT, { key, action }),
  /** Called when skills or who uses them change; returns an unsubscribe. */
  onChanged: (callback) => {
    const fn = () => callback();
    ipcRenderer.on(SKILLS_CHANGED, fn);
    return () => ipcRenderer.removeListener(SKILLS_CHANGED, fn);
  },
};

module.exports = skillsApi;
