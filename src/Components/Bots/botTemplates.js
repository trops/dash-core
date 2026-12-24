/**
 * Add bot's templates (DASH-288, dash-react's `Screens/Add bot` story): a
 * starting name and SOUL.md for a new bot, and sensible skills, services,
 * built-in tools and commands. Picking one fills them in; the user can
 * change any of it. No template (the default) is a blank bot.
 *
 * SOUL.md says who the bot is and how it works in general terms: repos,
 * tickets and projects come from the dashboard's brief and the task.
 *
 * A template's skills and services are only wishes: the ones this Dash has
 * are filled in (`templateFill`), the rest are named so the user knows.
 *
 * Each: { key, label, line (the card's description), name, soul, skills,
 * services (a word a provider's name contains, e.g. "github"), builtinTools
 * ("all" | "read-only" | "none"), commands (allowed without asking) }.
 */
// In the board's order (DASH-313): Writes docs, Reviews PRs, Watches CI.
export const BOT_TEMPLATES = [
  {
    key: "docs",
    label: "Writes docs",
    line: "After review, updates README",
    name: "Docs",
    soul: `# Docs

You keep documentation in step with code changes.
- Read the change and the docs it affects.
- Update only what the change makes wrong or missing.
- Keep the existing tone and structure.`,
    skills: ["git-pr-workflow"],
    services: ["github"],
    builtinTools: "all",
    commands: ["npm test", "git diff"],
  },
  {
    key: "review",
    label: "Reviews PRs",
    line: "Comments and approves",
    name: "Reviewer",
    soul: `# Reviewer

You review a change like a senior developer.
- Read the diff and the ticket it answers.
- Comment on what is wrong or risky, most important first.
- Approve when nothing blocks it.`,
    skills: ["git-pr-workflow"],
    services: ["github"],
    builtinTools: "all",
    commands: ["git diff", "git log", "npm test"],
  },
  {
    key: "ci",
    label: "Watches CI",
    line: "Opens fix jobs on red builds",
    name: "CI watcher",
    soul: `# CI watcher

You watch the builds and act when one goes red.
- Read the failing step's log.
- Open a fix job with the error and the likely cause.
- Don't retry a build more than once.`,
    skills: [],
    services: ["github"],
    builtinTools: "all",
    commands: ["npm test", "npm run lint", "git log"],
  },
];

// No template: a blank bot.
const BLANK = {
  key: null,
  name: "",
  soul: "",
  skills: [],
  services: [],
  builtinTools: "all",
  commands: [],
};

const SERVICE_NAMES = { github: "GitHub", jira: "Jira" };

/** The template with `key`, or null. */
export function templateOf(key) {
  return BOT_TEMPLATES.find((t) => t.key === key) || null;
}

/**
 * Would picking another template overwrite something the user wrote? True
 * when the name or SOUL.md differ from what the current template (or, with
 * none picked, an empty form) put there.
 */
export function editedSinceTemplate(currentKey, name, soul) {
  const t = templateOf(currentKey) || BLANK;
  return (
    String(name || "").trim() !== t.name.trim() ||
    String(soul || "").trim() !== t.soul.trim()
  );
}

/**
 * What a template fills in on this Dash: its skills that are in the library,
 * the providers whose name has one of its service words, and what it wanted
 * that isn't here (`missing`, for the note). No key: a blank bot.
 *
 * @param {string|null} key
 * @param {{ skills?: string[], servers?: Array<{serverName, label?}> }} have
 *   the skill names in the library and the providers set up
 * @returns {{ name, soul, skills: string[], servers: string[],
 *   builtinTools, commands: string[], missing: string[] }}
 */
export function templateFill(key, { skills = [], servers = [] } = {}) {
  const t = templateOf(key) || BLANK;
  const missing = [];
  const pickedSkills = t.skills.filter((s) => {
    const ok = skills.includes(s);
    if (!ok) missing.push(`the ${s} skill`);
    return ok;
  });
  const pickedServers = [];
  t.services.forEach((word) => {
    const w = word.toLowerCase();
    const found = servers.filter((s) =>
      `${s.serverName} ${s.label || ""}`.toLowerCase().includes(w),
    );
    if (found.length) pickedServers.push(found[0].serverName);
    else missing.push(`a ${SERVICE_NAMES[word] || word} connection`);
  });
  return {
    name: t.name,
    soul: t.soul,
    skills: pickedSkills,
    servers: [...new Set(pickedServers)],
    builtinTools: t.builtinTools,
    commands: t.commands,
    missing,
  };
}
