/**
 * skillsSummary — what Settings › Skills shows about each skill (bot-skills
 * PRD, DASH-269; the list + flat detail layout, DASH-299). Pure: the skills
 * from mainApi.skills.list() in, text and rows out.
 */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A list row's tag (the mockup): "Fix" when bots can't use it yet, else how
 * many bots use it ("3 bots"), else nothing.
 */
export function skillRowTag(skill) {
  if (skill && skill.problems && skill.problems.length) {
    return { text: "Fix", fix: true };
  }
  const ids = new Set(((skill && skill.usedBy) || []).map((b) => b.id));
  return { text: ids.size ? plural(ids.size, "bot") : "", fix: false };
}

/** The list's groups: Yours, then Built-in; an empty group is left out. */
export function groupSkills(skills) {
  const list = Array.isArray(skills) ? skills : [];
  return [
    {
      key: "yours",
      label: "Yours",
      items: list.filter((s) => s.source !== "built-in"),
    },
    {
      key: "built-in",
      label: "Built-in",
      items: list.filter((s) => s.source === "built-in"),
    },
  ].filter((g) => g.items.length);
}

/** Skills whose name or "when to use it" matches the search. */
export function filterSkills(skills, { query = "" } = {}) {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  return (Array.isArray(skills) ? skills : []).filter((s) => {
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
