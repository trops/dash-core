/**
 * reviewVerdict.js — what a reviewer in a bot's checks says (DASH-206):
 *
 *   pass   the work is right: it goes on
 *   fail   it isn't: back to the bot with the fix list (or as onFail says)
 *   ask    it's unsure (a choice the work leaves open, a risky change such
 *          as security, a release or deleting data, or code it couldn't
 *          read): the user decides, with the reason. Not a failed try.
 *
 * A reviewer gives it with write_done ("passed", "failed" or "ask", the
 * summary its reason). A reviewer that ends its run without a done record
 * can end its answer with the verdict line instead, and Dash records it:
 *
 *   VERDICT: PASS — <why>
 *   VERDICT: FAIL — <what to fix>
 *   VERDICT: ASK — <what the user should decide>
 *
 * PASSED and FAILED (the Checker's words) read the same. The last verdict
 * line wins.
 *
 * Pure: no Electron, no I/O.
 */
"use strict";

const VERDICTS = ["pass", "fail", "ask"];
const MAX_REASON = 4000;

// "VERDICT: ASK — reason", "Verdict: fail: reason", "VERDICT: PASSED".
const LINE =
  /^[\s>*_`#-]*verdict[*_`]*\s*:\s*[*_`]*\s*(pass(?:ed)?|fail(?:ed)?|ask)\b[*_`]*\s*(?:[—–:-]+\s*)?(.*)$/i;

const STATUS_OF = { pass: "passed", fail: "failed", ask: "ask" };

/**
 * The verdict an answer ends with: { verdict, reason } or null. The reason
 * is the rest of the verdict line, else the answer before it.
 */
function parseVerdict(answer) {
  const text = String(answer == null ? "" : answer);
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = LINE.exec(lines[i]);
    if (!m) continue;
    const word = m[1].toLowerCase();
    const verdict = word.startsWith("pass")
      ? "pass"
      : word.startsWith("fail")
        ? "fail"
        : "ask";
    let reason = String(m[2] || "").trim();
    if (!reason) reason = lines.slice(0, i).join("\n").trim();
    if (reason.length > MAX_REASON)
      reason = `${reason.slice(0, MAX_REASON - 1)}…`;
    return { verdict, reason };
  }
  return null;
}

/** The done record's status for a verdict: "passed", "failed" or "ask". */
const statusOfVerdict = (verdict) => STATUS_OF[verdict] || null;

/** What a reviewer step is told about its verdict (stepPrompt). */
const VERDICT_HELP = [
  'You judge the work. Give your verdict with write_done on the task: "passed" when it is right (say why), "failed" when it is not (a fix list, one line per thing to fix), or "ask" when you are unsure — a choice the work leaves open, a risky change (security, a release, deleting data), or code you could not read — with what the user should decide. "ask" sends it to the user; it is not a failed try.',
  "If you can't call write_done, end your answer with one last line Dash reads: VERDICT: PASS — <why>, VERDICT: FAIL — <what to fix>, or VERDICT: ASK — <what the user should decide>.",
].join(" ");

module.exports = { VERDICTS, parseVerdict, statusOfVerdict, VERDICT_HELP };
