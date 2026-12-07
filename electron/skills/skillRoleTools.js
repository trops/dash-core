/**
 * skillRoleTools.js — the Planner's skill tools (bot-skills PRD, DASH-270),
 * served with the other Dash team role tools (roleTools.js):
 *
 *   list_skills   the user's skills: name, built-in or theirs, what it's for
 *   read_bot      a bot's instructions word for word, and its skills — what
 *                 a skill plan quotes in `replaces`
 *
 * deps (botSkillMethods.roleSkillDeps): listSkills(), readBot(name,
 * dashboardId).
 */
"use strict";

const SKILL_ROLE_TOOLS = {
  list_skills: {
    name: "list_skills",
    description:
      "List the user's skills: each one's name, what it's for and whether it's built-in or theirs. A skill plan gives a new skill a name not on this list, or changes one of theirs.",
    inputSchema: { type: "object", properties: {} },
  },
  read_bot: {
    name: "read_bot",
    description:
      "Read one of the user's bots by name: its instructions, word for word, and its skills. Quote from these when a skill plan takes text out of a bot's instructions.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The bot's name." },
        dashboard: {
          type: "string",
          description:
            "The dashboard's id (from list_dashboards) when several bots share the name.",
        },
      },
      required: ["name"],
    },
  },
};

/**
 * @param {object} deps
 * @param {string} toolName
 * @param {object} a  its arguments
 * @param {{ ok, fail }} out  roleTools' result makers (fenced as data)
 */
function handleSkillRoleTool(deps, toolName, a, { ok, fail }) {
  if (toolName === "list_skills") {
    const skills = (deps.listSkills && deps.listSkills()) || [];
    if (!skills.length) return ok("The user has no skills yet.");
    return ok(
      skills
        .map(
          (k) =>
            `- ${k.name} (${k.source === "built-in" ? "built-in" : "theirs"})${
              k.problems && k.problems.length ? " — can't be used now" : ""
            }: ${k.description}`,
        )
        .join("\n"),
    );
  }
  const found =
    (deps.readBot && deps.readBot(String(a.name || ""), a.dashboard || null)) ||
    [];
  if (!found.length) return fail(`There's no bot called "${a.name}".`);
  return ok(
    found
      .map(
        (b) =>
          `${b.name}${b.dashboard ? ` (on ${b.dashboard})` : ""} — skills: ${
            b.skills.length ? b.skills.join(", ") : "none"
          }\nInstructions:\n${b.instructions || "(none)"}`,
      )
      .join("\n\n"),
  );
}

module.exports = { SKILL_ROLE_TOOLS, handleSkillRoleTool };
