import React, { useEffect, useState } from "react";
import { Button, Button2, Caption, TextArea } from "@trops/dash-react";
import { briefText } from "../../../utils/dashboardBrief";
import { DetailHead } from "./WorkflowParts";

/**
 * The line's first row (AC37): the brief's first sentence, so the line says
 * what it's for; with no brief, what the row is.
 */
export function briefRow(brief) {
  const line = briefText(brief).split("\n")[0].trim();
  if (!line)
    return {
      title: "Read the brief",
      meta: "Optional. Click to say what you want from this workflow.",
    };
  const first = (/^.+?[.!?](?=\s|$)/.exec(line) || [line])[0];
  return {
    title: first.replace(/\.$/, ""),
    meta: "The brief. Click to change what you want from this workflow.",
  };
}

/**
 * **Read the brief**, the line's first row (bot-teams TEAM-018 AC34): one
 * box for what you want from the workflow, in your own words. Every bot in
 * it reads it before its task.
 *
 * @param {object} workspace  the dashboard (its `brief`)
 * @param {(brief) => Promise<{error?}>|void} onSave
 * @param {(dirty: boolean) => void} [setDirty]  unsaved words, so picking
 *   something else asks first
 */
export function BriefPanel({ workspace, onSave, setDirty = null }) {
  const kept = briefText(workspace && workspace.brief);
  const [words, setWords] = useState(kept);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = words.trim() !== kept;
  useEffect(() => {
    if (!setDirty) return undefined;
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const r = onSave ? await onSave({ goal: words }) : null;
      if (r && r.error) setError(r.error);
    } catch (e) {
      setError((e && e.message) || "Couldn't save the brief.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 flex-1" data-testid="workflow-brief">
      <DetailHead kicker="Before every step" title="Read the brief" />
      <TextArea
        label="What do you want this workflow to do?"
        rows={6}
        value={words}
        onChange={setWords}
        placeholder="Check my email for important messages."
      />
      <Caption>
        Optional. Every bot in this workflow reads it before it starts.
      </Caption>
      {error ? (
        <div role="alert">
          <Caption>{error}</Caption>
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button2
          title="Discard"
          size="sm"
          disabled={!dirty || saving}
          onClick={() => setWords(kept)}
        />
        <Button
          title="Save"
          size="sm"
          disabled={!dirty || saving}
          onClick={save}
        />
      </div>
    </div>
  );
}

export default BriefPanel;
