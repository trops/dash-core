/**
 * skillTools.js — how a bot uses its skills (bot-skills PRD, DASH-268).
 *
 * A bot's skills are its own (`bot.skills`) plus its team's
 * (`teams[workspaceId].skills`), by name. A run's system prompt gets one
 * short block: each skill's name and description, nothing more. The bot
 * loads one only when the task needs it, with two in-process tools on the
 * virtual "bot-skills" server (auto-allowed like bot-memory; they read
 * the bot's own skills and change nothing):
 *
 *   use_skill(name)                 the SKILL.md instructions, team values
 *                                   ({repoUrl}…) filled in
 *   read_skill_file(name, path)     one file from its references/
 *
 * Every engine gets them the same way (they're plain tools), so a skill
 * works on Claude and on the tool-loop providers alike. The SDK's own Skill
 * tool stays off: a skill never grants tools. Each load's result starts
 * with the skill's name, version and content hash, so the job log shows
 * exactly which text a run used; within a run the first version loaded is
 * the one it keeps (`cache`).
 *
 * Pure apart from the library it's handed.
 */
"use strict";

const { isSkillName } = require("./skillFormat");
const { settingTexts, fill } = require("../bots/teamValues");

const SKILLS_SERVER = "bot-skills";
/** The most skills one run lists (its own and its team's). */
const MAX_SKILLS = 20;

const SKILL_TOOLS = [
  {
    name: "use_skill",
    description:
      "Load one of your skills: its full instructions. Load a skill when the task needs what its description says — before you start that part of the work, not after.",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "The skill's name, as listed under Skills you can use.",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "read_skill_file",
    description:
      "Read one file a skill's instructions point to (e.g. references/setup.md). Load the skill with use_skill first.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The skill's name." },
        path: {
          type: "string",
          description: "The file's path inside the skill's folder.",
        },
      },
      required: ["name", "path"],
    },
  },
];

const namesIn = (v) =>
  Array.isArray(v) ? v.filter((n) => isSkillName(n)) : [];

/**
 * The names of a bot's skills: its own, then its team's, each once.
 * @param {object} bot
 * @param {object|null} team  its dashboard's team settings
 * @returns {string[]}
 */
function attachedSkillNames(bot, team) {
  const out = [];
  // A team's skills are for its working bots: its lead only hands work out
  // (it has no tools of its own), so it gets none of them.
  const fromTeam =
    bot && bot.role === "lead" ? [] : namesIn(team && team.skills);
  for (const n of [...namesIn(bot && bot.skills), ...fromTeam]) {
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * A run's Always load skills: the bot's own it ticked (DASH-274), then its
 * team's (`team.skillsAlways`, Dashboard settings › Team, DASH-334: every
 * bot on the team but its lead). Their text goes in its prompt; no
 * use_skill step.
 */
function alwaysSkillNames(bot, team = null) {
  const own = namesIn(bot && bot.skills);
  const out = namesIn(bot && bot.alwaysSkills).filter((n) => own.includes(n));
  if (bot && bot.role === "lead") return out;
  const teamSkills = namesIn(team && team.skills);
  for (const n of namesIn(team && team.skillsAlways)) {
    if (teamSkills.includes(n) && !out.includes(n)) out.push(n);
  }
  return out;
}

/** The prompt block with the Always load skills' text, team values filled. */
function preloadBlock(skills, team, home) {
  if (!skills.length) return null;
  const { text } = settingTexts(team, { home: home || null });
  return [
    "Skills loaded for you. Follow them:",
    ...skills.map(
      (s) =>
        `<skill name="${s.name}" version="${s.version}">\n${fill(s.body, text).trim()}\n</skill>`,
    ),
  ].join("\n");
}

/** The prompt block that lists a run's skills. */
function skillsIndex(skills) {
  if (!skills.length) return null;
  return [
    "Skills you can use. Each is instructions for one kind of work; load one with use_skill when the task needs it — in the same step as your first other tool calls, not a step of its own — then follow it:",
    ...skills.map((s) => `- ${s.name}: ${s.description.replace(/\s+/g, " ")}`),
  ].join("\n");
}

/**
 * What a run gets for its skills.
 * @param {import("./skillLibrary").SkillLibrary} library
 * @param {object} bot
 * @param {object|null} team
 * @returns {{ names: string[], skills: object[], missing: string[],
 *   tools: object[], note: string|null }}
 *   names: the usable skills' names (all a run may load); missing: attached
 *   names with no usable skill. No skills → no tools and no note, so the
 *   run's prompt is what it was before skills.
 */
function skillsForRun(library, bot, team, { home = null } = {}) {
  const attached = attachedSkillNames(bot, team);
  if (!attached.length || !library) {
    return {
      names: [],
      skills: [],
      missing: [],
      tools: [],
      note: null,
      preloaded: [],
    };
  }
  const skills = [];
  const missing = [];
  for (const name of attached) {
    const s = library.get(name);
    if (s) skills.push(s);
    else missing.push(name);
  }
  const listed = skills.slice(0, MAX_SKILLS);
  // Always load (DASH-274): in the prompt now; the rest load when needed.
  const always = alwaysSkillNames(bot, team);
  const preloaded = listed.filter((s) => always.includes(s.name));
  const onDemand = listed.filter((s) => !always.includes(s.name));
  const note = [preloadBlock(preloaded, team, home), skillsIndex(onDemand)]
    .filter(Boolean)
    .join("\n\n");
  return {
    names: listed.map((s) => s.name),
    skills: listed,
    missing,
    // use_skill only for skills it may still need to load; read_skill_file
    // for an Always load skill's references/.
    tools: onDemand.length
      ? SKILL_TOOLS
      : preloaded.length
        ? SKILL_TOOLS.filter((t) => t.name === "read_skill_file")
        : [],
    note: note || null,
    preloaded: preloaded.map((s) => ({
      name: s.name,
      version: s.version,
      hash: s.hash,
    })),
  };
}

const ok = (text) => ({ text, isError: false });
const fail = (text) => ({ text, isError: true });

/**
 * Run use_skill / read_skill_file for a bot.
 * @param {import("./skillLibrary").SkillLibrary} library
 * @param {{ allowed: string[], team?: object|null, home?: string|null,
 *   cache?: Map }} ctx  allowed: the run's skills; cache: this run's
 *   loaded skills (name → skill), so a run keeps the version it loaded
 * @param {string} toolName
 * @param {object} args
 * @returns {{ text: string, isError: boolean, skill?: object }}
 */
function handleSkillTool(library, ctx, toolName, args = {}) {
  const allowed = (ctx && ctx.allowed) || [];
  const name = args && typeof args.name === "string" ? args.name.trim() : "";
  if (!name) return fail(`${toolName} needs the skill's name.`);
  if (!allowed.includes(name)) {
    return fail(
      allowed.length
        ? `"${name}" isn't one of your skills. Yours: ${allowed.join(", ")}.`
        : "You have no skills.",
    );
  }
  const cache = ctx && ctx.cache;
  let skill = cache && cache.get(name);
  if (!skill) {
    skill = library.get(name);
    if (!skill) {
      return fail(
        `The skill "${name}" can't be loaded right now (it was removed or has a problem). Carry on without it and say so in your answer.`,
      );
    }
    if (cache) cache.set(name, skill);
  }
  if (toolName === "use_skill") {
    const { text } = settingTexts(ctx && ctx.team, {
      home: (ctx && ctx.home) || null,
    });
    const body = fill(skill.body, text);
    return {
      ...ok(
        [
          `Skill ${skill.name} v${skill.version} (sha ${skill.hash}).`,
          `<skill name="${skill.name}" version="${skill.version}">`,
          body.trim(),
          "</skill>",
        ].join("\n"),
      ),
      skill: { name: skill.name, version: skill.version, hash: skill.hash },
    };
  }
  if (toolName === "read_skill_file") {
    const res = library.readFile(name, args && args.path);
    if (res.error) return fail(res.error);
    return ok(
      res.truncated
        ? `${res.text}\n\n[The file is longer; only its first part is shown.]`
        : res.text,
    );
  }
  return fail(`Unknown skill tool '${toolName}'.`);
}

module.exports = {
  MAX_SKILLS,
  SKILLS_SERVER,
  SKILL_TOOLS,
  alwaysSkillNames,
  attachedSkillNames,
  handleSkillTool,
  skillsForRun,
  skillsIndex,
};
