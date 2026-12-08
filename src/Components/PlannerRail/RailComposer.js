import React, { useState } from "react";
import { Button2, ChatComposer } from "@trops/dash-react";
import { RAIL_STARTERS } from "./plannerRailView";

export { RAIL_STARTERS };

/**
 * RailSuggestions — the suggestion chips over the rail's composers (the
 * story's): each sends its words. They wrap onto more lines in the rail.
 */
export const RailSuggestions = ({ items = RAIL_STARTERS, onPick }) => (
  <div
    className="flex flex-row flex-wrap gap-1.5"
    data-testid="rail-suggestions"
  >
    {items.map((s) => (
      <Button2 key={s} size="xs" shape="pill" onClick={() => onPick(s)}>
        {s}
      </Button2>
    ))}
  </div>
);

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
      above={<RailSuggestions onPick={send} />}
    />
  );
};

export default RailComposer;
