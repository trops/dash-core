/**
 * CodeText.js: a bot's one line with its `code` drawn as code, not with its
 * backticks (a step's row on the Jobs screen).
 */
import React from "react";
import { Code } from "@trops/dash-react";

/** "Fixed `a.js`" → ["Fixed ", { code: "a.js" }]. Pure. */
export function codeParts(text) {
  return String(text || "")
    .split(/(`[^`\n]+`)/)
    .filter(Boolean)
    .map((t) => (/^`[^`]+`$/.test(t) ? { code: t.slice(1, -1) } : t));
}

/** The line as text when it has no code (a row keeps its title), else drawn. */
export function codeText(text) {
  const parts = codeParts(text);
  if (!parts.some((p) => p.code)) return text;
  return parts.map((p, i) =>
    p.code ? <Code key={i}>{p.code}</Code> : <span key={i}>{p}</span>,
  );
}
