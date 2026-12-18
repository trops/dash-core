/**
 * leadReplies.js — the replies a lead's answer offers (DASH-330, the screen
 * map's LeadOpen: "Queue after #12", "Tonight" under its question). The
 * lead ends an answer that asks the user to pick with
 *
 *   <replies>["Queue after #12", "Tonight"]</replies>
 *
 * Dash shows each as a button under the answer; clicking one sends it as
 * your message. The rule the lead gets is electron/bots/builtinInstructions.js
 * LEAD_REPLIES_RULE. Pure, no React.
 */
import { extractHandoff, withoutHandoff } from "./handoff";
import { extractJob, withoutJob } from "./leadJob";

const MAX_REPLIES = 4;
const MAX_REPLY = 60;

/** The replies an answer offers ([] for none). */
export function extractReplies(answer) {
  const m = /<replies>([\s\S]*?)<\/replies>/i.exec(String(answer || ""));
  if (!m) return [];
  let raw;
  try {
    raw = JSON.parse(m[1].trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch (_e) {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const r of raw) {
    const t = typeof r === "string" ? r.trim().slice(0, MAX_REPLY) : "";
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= MAX_REPLIES) break;
  }
  return out;
}

/** The answer without its replies — a half-streamed one included. */
export function withoutReplies(answer) {
  return String(answer || "")
    .replace(/<replies>[\s\S]*?<\/replies>/gi, "")
    .replace(/<replies>[\s\S]*$/i, "")
    .replace(/<(r(e(p(l(i(es?)?)?)?)?)?)?$/i, "")
    .trim();
}

/** The words a lead's answer shows: no handoff, job or replies markers. */
export const leadText = (answer) =>
  withoutReplies(withoutJob(withoutHandoff(answer)));

/**
 * A lead's answer as its chat message's fields: { text, handoff?, job?,
 * replies? }.
 */
export function leadAnswer(answer) {
  const handoff = extractHandoff(answer);
  const job = extractJob(answer); // the workflow it offers (DASH-316)
  const replies = extractReplies(answer);
  return {
    text: leadText(answer) || "(no answer)",
    ...(handoff ? { handoff } : {}),
    ...(job ? { job } : {}),
    ...(replies.length ? { replies } : {}),
  };
}
