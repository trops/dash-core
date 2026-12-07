/**
 * Test harness for BotDetail (DASH-288): the form has no layout or footer of
 * its own, so tests render every page it has, one under another, with a
 * footer like the Bot settings window's — Create/Save (through formRef,
 * enabled by the form's status), "Saving…", "Saved", its error and its test
 * note. Not a test file itself.
 */
import React, { useRef, useState } from "react";
import { BotDetail as Form } from "./BotDetail";
import { pageContext, pageKeys } from "../../Bots/SettingsPages/pages";

// Every page the form shows, in the window's order.
export const FORM_PAGES = [
  "soul",
  "skills",
  "tools",
  "cmds",
  "model",
  "runs",
  "steps",
  "job",
];

/** The form's pages for `bot` (those it has), or `page` when given. */
export function BotDetail(props) {
  const { page, onStatus, isCreating } = props;
  const formRef = useRef(null);
  const [status, setStatus] = useState(null);
  const has = pageKeys(pageContext(props.bot || null, { hasDashboard: true }));
  const pages = page || FORM_PAGES.filter((p) => has.includes(p));
  const s = status || {};
  return (
    <div>
      <Form
        {...props}
        page={pages}
        formRef={formRef}
        onStatus={(next) => {
          setStatus(next);
          if (onStatus) onStatus(next);
        }}
      />
      {props.stageChanges ? null : (
        <div data-testid="bot-detail-footer">
          {s.error ? <span role="alert">{s.error}</span> : null}
          {s.justSaved ? <span>Saved</span> : null}
          {s.testNote ? (
            <span data-testid="bot-test-note">{s.testNote}</span>
          ) : null}
          <button
            type="button"
            disabled={!s.canSave}
            onClick={() => formRef.current && formRef.current.save()}
          >
            {s.saving ? "Saving…" : isCreating ? "Create" : "Save"}
          </button>
        </div>
      )}
    </div>
  );
}
