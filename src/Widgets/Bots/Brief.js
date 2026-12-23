import React from "react";

// Said elsewhere on the card, or only for Dash.
const SKIP = ["summary", "status"];
const label = (key) => {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const isText = (v) => ["string", "number"].includes(typeof v) && `${v}`.trim();

/**
 * The structured result a bot ends its answer with (a ```json block with a
 * "summary"), read for the card: the summary, its short facts, and its lists
 * as steps or chips. Null when the answer has none.
 */
export function briefOf(output) {
  const blocks = [
    ...String(output || "").matchAll(/```json\s*([\s\S]*?)```/gi),
  ];
  if (!blocks.length) return null;
  let data;
  try {
    data = JSON.parse(blocks[blocks.length - 1][1]);
  } catch (_e) {
    return null;
  }
  if (!data || typeof data.summary !== "string" || !data.summary.trim())
    return null;
  const rest = Object.entries(data).filter(([k]) => !SKIP.includes(k));
  const lists = rest.filter(
    ([, v]) => Array.isArray(v) && v.length && v.every(isText),
  );
  const short = ([, v]) => v.every((x) => `${x}`.length < 28);
  return {
    summary: data.summary.trim(),
    facts: rest.filter(([, v]) => isText(v)),
    chips: lists.filter(short),
    steps: lists.filter((l) => !short(l)),
  };
}

/** A bot's result as a brief: what it found, the facts, what to do. */
export const Brief = ({ brief, onWhole }) => (
  <div className="brief" data-testid="bot-results-answer">
    <h4>{brief.summary}</h4>
    <dl>
      {brief.facts.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt>{label(k)}</dt>
          <dd>{v}</dd>
        </React.Fragment>
      ))}
      {brief.chips.map(([k, v]) => (
        <React.Fragment key={k}>
          <dt>{label(k)}</dt>
          <dd className="brief-chips">
            {v.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </dd>
        </React.Fragment>
      ))}
    </dl>
    {brief.steps.map(([k, v]) => (
      <React.Fragment key={k}>
        <h5>{label(k)}</h5>
        <ol>
          {v.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </React.Fragment>
    ))}
    <button type="button" onClick={onWhole}>
      Show the whole answer
    </button>
  </div>
);
