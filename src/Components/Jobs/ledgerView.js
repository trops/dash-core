/**
 * ledgerView.js — the job ledger on the job's page (DASH-229): "What the
 * bots know" (each bot's newest step, its summary and its whole handoff, as
 * the bots after it read them) and each step's "What this bot was given".
 * Pure; reads the job as it comes to the page.
 */

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

const READ_TEXT = {
  none: "It left no handoff (its answer doesn't end with a JSON block).",
  broken: "Its handoff couldn't be read",
  list: "Its handoff is a list, not an object.",
};

/** One row per bot, its newest step, in the order the bots first ran. */
export function ledgerRows(job) {
  if (!isObj(job) || !Array.isArray(job.steps)) return [];
  const latest = new Map();
  for (const s of job.steps) {
    if (!s || !s.botId) continue;
    latest.set(s.botId, s);
  }
  return [...latest.values()]
    .filter((s) => s.status !== "queued")
    .map((s) => {
      const read = s.ledger ? s.ledger.read : null;
      return {
        botId: s.botId,
        botName: s.botName || s.botId,
        status: s.status,
        summary: s.summary || "",
        handoff:
          read === "ok" && isObj(s.ledger.handoff) ? s.ledger.handoff : null,
        problem:
          read && read !== "ok"
            ? read === "broken"
              ? `${READ_TEXT.broken} (${s.ledger.error || "it doesn't parse"}).`
              : READ_TEXT[read]
            : null,
      };
    });
}

/** The ledger as the file a user saves: ledger.json. */
export function ledgerJson(job) {
  const rows = ledgerRows(job);
  return JSON.stringify(
    {
      job: isObj(job)
        ? {
            id: job.id,
            number: job.number || null,
            title: job.title || "",
            item: job.item || null,
            workspace: job.workspace || null,
          }
        : null,
      entries: rows.map((r) => ({
        bot: r.botName,
        botId: r.botId,
        status: r.status,
        summary: r.summary,
        handoff: r.handoff,
        ...(r.problem ? { problem: r.problem } : {}),
      })),
    },
    null,
    2,
  );
}

/** What a step's bot was given: { kind: "prompt", text } | { kind: "program", use, settings } | null. */
export function givenView(step) {
  const g = isObj(step) && isObj(step.given) ? step.given : null;
  if (!g) return null;
  if (isObj(g.program)) {
    const settings = Object.entries(g.program.with || {}).map(
      ([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`,
    );
    return { kind: "program", use: g.program.use || "", settings };
  }
  if (typeof g.prompt === "string" && g.prompt.trim())
    return { kind: "prompt", text: g.prompt };
  return null;
}

/** "What the bots know (3 bots)". */
export const ledgerTitle = (rows) =>
  `What the bots know (${rows.length} bot${rows.length === 1 ? "" : "s"})`;
