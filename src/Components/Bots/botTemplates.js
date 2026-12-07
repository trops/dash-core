/**
 * Add bot's templates (DASH-288, dash-react's `Screens/Add bot` story): a
 * starting name and SOUL.md for a new bot. Picking one fills in both; the
 * user can change any of it. SOUL.md says who the bot is and how it works in
 * general terms: repos, tickets and projects come from the dashboard's brief
 * and the task, never from here.
 *
 * Each: { key, label, line (the card's one-line description), name, soul }.
 */
export const BOT_TEMPLATES = [
  {
    key: "triage",
    label: "Triages tickets",
    line: "Labels and routes new tickets",
    name: "Triage",
    soul: `# Triage

You sort new tickets so the right people see them first.
- Read the ticket and anything it links to.
- Label it by area and urgency, and say why in one line.
- Ask the reporter when something needed to act on it is missing.`,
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
  },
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
  },
  {
    key: "blank",
    label: "Blank",
    line: "Start from nothing",
    name: "",
    soul: "",
  },
];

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
  const t = templateOf(currentKey) || { name: "", soul: "" };
  return (
    String(name || "").trim() !== t.name.trim() ||
    String(soul || "").trim() !== t.soul.trim()
  );
}
