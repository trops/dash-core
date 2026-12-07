/**
 * skillsSummary — what Settings › Skills shows about each skill (bot-skills
 * PRD, DASH-269). Pure: the skills from mainApi.skills.list() in, text and
 * filtered rows out.
 */

export const SKILL_FILTERS = [
  { value: "all", label: "All" },
  { value: "built-in", label: "Built-in" },
  { value: "yours", label: "Yours" },
];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Used by 2 bots" / "Not used yet". */
export function usedByText(skill) {
  const n = (skill && skill.usedBy && skill.usedBy.length) || 0;
  return n ? `Used by ${plural(n, "bot")}` : "Not used yet";
}

/** "Built-in · Used by 2 bots" — or why it can't be used. */
export function skillSubtitle(skill) {
  if (skill && skill.problems && skill.problems.length) {
    return "Can't be used: open it to see why";
  }
  const source = skill && skill.source === "built-in" ? "Built-in" : "Yours";
  return `${source} · ${usedByText(skill)}`;
}

/** "Loaded 3 times in the last 30 days" / "Not loaded in the last 30 days". */
export function loadsText(skill) {
  const n = (skill && skill.loads30d) || 0;
  return n
    ? `Loaded ${plural(n, "time")} in the last 30 days`
    : "Not loaded in the last 30 days";
}

/** Skills matching the search and the All / Built-in / Yours filter. */
export function filterSkills(skills, { query = "", filter = "all" } = {}) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return (Array.isArray(skills) ? skills : []).filter((s) => {
    if (filter !== "all" && s.source !== filter) return false;
    if (!q) return true;
    return (
      String(s.name).toLowerCase().includes(q) ||
      String(s.description || "")
        .toLowerCase()
        .includes(q)
    );
  });
}

/** A skill name from what the user typed: "Repo Map!" → "repo-map". */
export function toSkillName(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/** The bot definition a Try it run uses: the bot with this skill added. */
export function tryItDefinition(bot, skillName) {
  const own = Array.isArray(bot && bot.skills) ? bot.skills : [];
  return {
    ...bot,
    skills: own.includes(skillName) ? own : [...own, skillName],
  };
}
