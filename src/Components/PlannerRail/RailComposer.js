import React, { useState } from "react";
import { Button2, ChatComposer } from "@trops/dash-react";

// Things to ask from any tab (the story's suggestion chips).
export const RAIL_STARTERS = [
  "What did my bots do today?",
  "Is anything waiting on me?",
  "What's running right now?",
];

/**
 * RailComposer — "Message <lead>" under the Inbox, Running and History
 * tabs (DASH-291, the story's composer with suggestions above it). What's
 * sent goes to the Lead tab, into its open conversation or a new one.
 *
 * @param {string} name  the lead's name
 * @param {(text) => void} onSend
 */
export const RailComposer = ({ name, onSend }) => {
  const [draft, setDraft] = useState("");
  const send = (text) => {
    const t = String(text || "").trim();
    if (!t) return;
    onSend(t);
    setDraft("");
  };
  return (
    <ChatComposer
      ariaLabel={`Message ${name}`}
      value={draft}
      onChange={setDraft}
      onSend={() => send(draft)}
      placeholder={`Message ${name}`}
      sendLabel="Send"
      rows={1}
      hint={null}
      className="flex-shrink-0"
      above={
        <div className="flex flex-row flex-wrap gap-1.5">
          {RAIL_STARTERS.map((s) => (
            <Button2 key={s} size="xs" shape="pill" onClick={() => send(s)}>
              {s}
            </Button2>
          ))}
        </div>
      }
    />
  );
};

export default RailComposer;
