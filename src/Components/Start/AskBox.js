import React, { useState } from "react";
import { Button, Button2, TextArea } from "@trops/dash-react";
import { DashboardActionsApi } from "../../Api/DashboardActionsApi";

/** A new Dash Lead conversation that starts with these words. */
export function askDashLead(words) {
  window.dispatchEvent(
    new CustomEvent("dash:open-workspace", {
      detail: { key: "role:dashlead", say: words },
    }),
  );
}

/**
 * AskBox — the first screen's and home screen's box to Dash Lead. Send opens
 * a conversation with the words and narrows the left nav; an idea fills the box, so it can be changed
 * first. With no AI model, Send is off and says why.
 *
 * @param {string} placeholder
 * @param {string[]} ideas
 * @param {boolean|null} ready  there's an AI model to answer (null: not known yet)
 */
export const AskBox = ({ placeholder, ideas, ready }) => {
  const [words, setWords] = useState("");
  const text = words.trim();
  const send = () => {
    if (!ready || !text) return;
    askDashLead(text);
    // The conversation is what matters now (John, 2027-01-01).
    DashboardActionsApi.closeSidebar();
    setWords("");
  };
  return (
    <div data-testid="start-ask">
      <div className="ds-ask">
        <TextArea
          ariaLabel="Ask Dash Lead"
          placeholder={placeholder}
          rows={1}
          autoGrow
          value={words}
          onChange={setWords}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing)
              return;
            e.preventDefault();
            send();
          }}
        />
        <div className="ds-ask-row">
          {ideas.map((idea) => (
            <Button2 key={idea} title={idea} onClick={() => setWords(idea)} />
          ))}
          <div className="ds-ask-send">
            <span className="ds-muted">
              {ready === false ? "Connect an AI model first" : ""}
            </span>
            <Button title="Send" disabled={!ready || !text} onClick={send} />
          </div>
        </div>
      </div>
    </div>
  );
};
