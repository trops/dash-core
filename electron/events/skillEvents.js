/**
 * skillEvents.js — IPC channels for bot skills (bot-skills PRD, DASH-269).
 */
const SKILLS_LIST = "skills-list";
const SKILLS_GET = "skills-get";
const SKILLS_SAVE = "skills-save";
const SKILLS_REMOVE = "skills-remove";
const SKILLS_IMPORT = "skills-import";
const SKILLS_SET_TEAM = "skills-set-team";
const SKILLS_CHANGED = "skills-changed";

module.exports = {
  SKILLS_LIST,
  SKILLS_GET,
  SKILLS_SAVE,
  SKILLS_REMOVE,
  SKILLS_IMPORT,
  SKILLS_SET_TEAM,
  SKILLS_CHANGED,
};
