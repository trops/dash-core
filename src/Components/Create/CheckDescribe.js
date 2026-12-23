import React, { useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  ChatComposer,
  ChatMessage,
  InputText,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { CreateScreen } from "./CreateScreens";
import { useReplyFace } from "./useReplyFace";
import {
  ForPill,
  Inputs,
  KindLine,
  Runs,
  checkLibraryApi,
} from "../Checks/CheckParts";
import { asLibraryCheck } from "../Checks/checkLibraryView";

// The examples offered (mark 94); a picked one is sent.
export const DESCRIBE_STARTERS = [
  "The plan lists the files it will change, each with a test",
  "The ticket is still open",
  "The summary is under five lines",
  "Have a bot judge if the reply sounds polite",
];

const COLUMN = { width: "100%", maxWidth: 720, margin: "0 auto" };

/**
 * Describe it (screen map mark 94; lead-workspace CRW-012): "What should
 * the check make sure of?" in the user's words, then the Dash Lead writes
 * it once (mainApi.checkLibrary.draft) and **Here's what it will run**
 * shows it before anything is saved: the name (editable), the kind and its
 * cost, What it checks, what it runs, its inputs and how it fails. A reply
 * has it rewritten; ← Back goes back to the description, keeping it.
 *
 * @param {string|null} forText   "For: …" (a step, or "changing …")
 * @param {object|null} changing  the check of yours being changed
 * @param {() => void} onBack     the ways
 * @param {(check) => Promise} onSave  Save check
 */
export const CheckDescribe = ({
  forText = null,
  changing = null,
  onBack,
  onSave,
  saveNote = "Saved to Settings › Workflow checks.",
}) => {
  const { muted, strong } = useConfigTokens();
  const faceOf = useReplyFace(null);
  const [text, setText] = useState("");
  const [asked, setAsked] = useState([]);
  const [draft, setDraft] = useState(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const write = async (words) => {
    const api = checkLibraryApi();
    if (!api || busy) return;
    const all = draft ? [...asked, words] : [words];
    setAsked(all);
    setText("");
    setBusy(true);
    setError(null);
    try {
      const r =
        (await api.draft(all[0], {
          changes: all.slice(1),
          current: draft ? asLibraryCheck(draft) : changing || null,
        })) || {};
      if (r.error || !r.draft) {
        setError(r.error || "The Dash Lead couldn't write it. Try again.");
        if (!draft) setAsked([]);
        return;
      }
      setDraft(r.draft);
      setName(r.draft.name);
    } catch (e) {
      setError((e && e.message) || "The Dash Lead couldn't write it.");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!draft || !name.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({
        ...asLibraryCheck(draft),
        ...(changing && changing.id ? { id: changing.id } : {}),
        name: name.trim(),
        made: changing ? changing.made : "You described it in Create.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!draft) {
    // The start: what should it make sure of?
    return (
      <>
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col p-6">
          <div
            className="flex flex-col gap-4"
            style={COLUMN}
            data-testid="check-describe"
          >
            <div>
              <Button3 size="sm" title="← Back" onClick={onBack} />
            </div>
            <span className={`text-2xl font-semibold ${strong}`}>
              What should the check make sure of?
            </span>
            <ForPill text={forText} />
            <span className={`text-sm ${muted}`}>
              Say it in your own words, as you&apos;d tell a reviewer. AI writes
              it once as rules, a script, a read-only tool call or a command,
              which Dash runs without AI, and you read it before it&apos;s
              saved. Or ask for a bot to judge the work each time.
            </span>
            <div className="flex flex-row flex-wrap gap-2">
              {DESCRIBE_STARTERS.map((x) => (
                <Button2
                  key={x}
                  size="sm"
                  title={x}
                  disabled={busy}
                  onClick={() => write(x)}
                />
              ))}
            </div>
            {busy ? (
              <span className={`text-sm ${muted}`} role="status">
                The Dash Lead is writing it…
              </span>
            ) : null}
            {error ? (
              <span className={`text-sm ${muted}`} role="alert">
                {error}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex-shrink-0 px-6">
          <div style={COLUMN}>
            <ChatComposer
              ariaLabel="Describe the check"
              value={text}
              onChange={setText}
              onSend={() => text.trim() && write(text.trim())}
              placeholder="Reply"
              sendLabel="Write it"
              hint={null}
            />
          </div>
        </div>
      </>
    );
  }

  // Here's what it will run.
  return (
    <CreateScreen
      title=""
      onBack={() => {
        // Back to the description, keeping it.
        setText(asked[0] || "");
        setDraft(null);
        setAsked([]);
      }}
      testId="check-review"
      edge={
        <ChatComposer
          ariaLabel="Tell Dash Lead what to change"
          value={text}
          onChange={setText}
          onSend={() => text.trim() && write(text.trim())}
          placeholder="Change something, e.g. skip test files"
          sendLabel="Rewrite"
          hint={null}
        />
      }
      footer={
        <>
          <span className={`text-sm ${muted}`}>{saveNote}</span>
          <span className="flex-1" />
          <Button
            size="sm"
            title={saving ? "Saving…" : "Save check"}
            disabled={!name.trim() || saving || busy}
            onClick={save}
          />
        </>
      }
    >
      <ForPill text={forText} />
      {asked.map((m, i) => (
        <ChatMessage key={i} role="you">
          {m}
        </ChatMessage>
      ))}
      <ChatMessage role="reply" label="Dash Lead" avatar={faceOf("Dash Lead")}>
        {draft.says ||
          "Here's what it will run. Read it, then save it, or tell me what to change."}
      </ChatMessage>
      <Card
        variant="outline"
        title="Here's what it will run"
        padding="px-4 py-3"
      >
        <div
          className="grid gap-x-4 gap-y-3 text-sm"
          style={{
            gridTemplateColumns: "112px minmax(0,1fr)",
            alignItems: "start",
          }}
          data-testid="check-will-run"
        >
          <span className={`text-xs ${muted}`}>Name</span>
          <InputText ariaLabel="Check name" value={name} onChange={setName} />
          <span className={`text-xs ${muted}`}>Kind</span>
          <KindLine check={draft} />
          <span className={`text-xs ${muted}`}>What it checks</span>
          <span>{draft.what || "—"}</span>
          <span className={`text-xs ${muted}`}>What it runs</span>
          <Runs check={draft} />
          <span className={`text-xs ${muted}`}>Inputs</span>
          <Inputs check={draft} />
          <span className={`text-xs ${muted}`}>When it fails</span>
          <span>
            {draft.fails
              ? `It says why, e.g. "${draft.fails}", and the step's If it fails decides what happens next.`
              : "It says why, and the step's If it fails decides what happens next."}
          </span>
        </div>
      </Card>
      {busy ? (
        <span className={`text-sm ${muted}`} role="status">
          The Dash Lead is rewriting it…
        </span>
      ) : null}
      {error ? (
        <span className={`text-sm ${muted}`} role="alert">
          {error}
        </span>
      ) : null}
    </CreateScreen>
  );
};

export default CheckDescribe;
