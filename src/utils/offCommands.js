/**
 * offCommands.js — commands that came with a package and are off (DASH-125).
 *
 * A check a package brings that runs something on this computer (a
 * command, a repo check, a check package) stays off until you turn it on
 * (DASH-57, DASH-102): its jobs wait for you to approve the work in its
 * place. Check setup lists them for the whole team, with one "Review and
 * turn on" that turns them all on at once.
 *
 *   offCommands(bots)       [{ botId, bot, stepId, step, command }]
 *   offCommandsLine(off)    "3 commands that came with the package are off: …"
 *   turnOnAll(checks)       the bot's checks with every one turned on
 *   turnOnSteps(bot)        its setup/teardown/always with their commands on (DASH-239)
 *
 * Generic: any team, whatever its bots. Pure, no React; the main process's
 * Check setup (electron/bots/preflight.js) uses it too.
 */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** What a check that's off would run: its command, package or repo file. */
export function offCommandOf(step) {
  const c = (step && step.check) || {};
  if (c.kind === "repo" && c.name) return `.dash/checks/${c.name}`;
  return String(
    c.command || (c.fallback && c.fallback.command) || c.package || "",
  );
}

const STEP_LISTS = [
  ["setup", "Setup"],
  ["teardown", "Teardown"],
  ["always", "Always"],
];

/** The team's checks that came with a package and are off, bot by bot. */
export function offCommands(bots) {
  const out = [];
  for (const bot of Array.isArray(bots) ? bots : []) {
    // A helper's jobs; the steps that do them are written from it (AC36).
    if (bot && bot.doesJob) continue;
    for (const j of Array.isArray(bot && bot.jobs) ? bot.jobs : []) {
      for (const s of Array.isArray(j && j.steps) ? j.steps : []) {
        if (!s || s.held !== true || !s.run) continue;
        out.push({
          botId: bot.id == null ? null : String(bot.id),
          bot: bot.name || "A bot",
          stepId: `setup:${j.id}:${s.name || ""}`,
          step: `${j.name} › ${s.name || "a step"}`,
          command: String(s.run),
        });
      }
    }
    // Its setup, teardown and always commands from a team file (DASH-239).
    for (const [which, label] of STEP_LISTS) {
      for (const s of Array.isArray(bot && bot[which]) ? bot[which] : []) {
        if (!s || s.held !== true || !s.run) continue;
        out.push({
          botId: bot.id == null ? null : String(bot.id),
          bot: bot.name || "A bot",
          stepId: `${which}:${s.name || ""}`,
          step: `${label} › ${s.name || "a step"}`,
          command: String(s.run),
        });
      }
    }
    const steps =
      (bot && bot.checks && Array.isArray(bot.checks.steps)
        ? bot.checks.steps
        : null) || [];
    for (const s of steps) {
      if (!s || s.kind !== "check" || s.held !== true) continue;
      out.push({
        botId: bot.id == null ? null : String(bot.id),
        bot: bot.name || "A bot",
        stepId: s.id || null,
        step: s.name || "A check",
        command: offCommandOf(s) || s.name || "a command",
      });
    }
  }
  return out;
}

/**
 * The line Check setup shows (mockup 2): the commands, each bot's name
 * after its last one, and what it means until they're on. "" when none.
 */
export function offCommandsLine(off) {
  const list = Array.isArray(off) ? off : [];
  if (!list.length) return "";
  const groups = [];
  for (const o of list) {
    const last = groups[groups.length - 1];
    if (last && last.bot === o.bot) last.commands.push(o.command);
    else groups.push({ bot: o.bot, commands: [o.command] });
  }
  const what = groups
    .map((g) => `${g.commands.join(", ")} (${g.bot})`)
    .join(", ");
  const n = list.length;
  // A check that's off waits for your approval; a setup, teardown or always
  // step that's off stops its job (DASH-239).
  const isStep = (o) => /^(setup|teardown|always):/.test(String(o.stepId));
  const steps = list.filter(isStep).length;
  const checks = n - steps;
  const until = [
    checks
      ? `${checks === 1 ? "that check waits" : "those checks wait"} for your approval`
      : null,
    steps
      ? `${steps === 1 ? "that step stops" : "those steps stop"} its job`
      : null,
  ]
    .filter(Boolean)
    .join(", and ");
  return `${plural(n, "command", "commands")} that came with the package ${n === 1 ? "is" : "are"} off: ${what}. Until ${n === 1 ? "it's" : "they're"} on, ${until}.`;
}

/** A bot's checks with every check that came with a package turned on. */
export function turnOnAll(checks) {
  if (!checks || !Array.isArray(checks.steps)) return checks;
  return {
    ...checks,
    steps: checks.steps.map((s) => {
      if (!s || s.held !== true) return s;
      const { held: _h, ...rest } = s;
      return rest;
    }),
  };
}

/**
 * A bot's setup, teardown and always with every command from a team file
 * turned on (DASH-239): { setup, teardown, always } for the lists it has.
 */
export function turnOnSteps(bot) {
  const out = {};
  const on = (list) =>
    list.map((s) => {
      if (!s || s.held !== true) return s;
      const { held: _h, ...rest } = s;
      return rest;
    });
  for (const [which] of STEP_LISTS) {
    const list = bot && bot[which];
    if (Array.isArray(list)) out[which] = on(list);
  }
  if (bot && Array.isArray(bot.jobs))
    out.jobs = bot.jobs.map((j) => ({ ...j, steps: on(j.steps || []) }));
  return out;
}

export default offCommands;
