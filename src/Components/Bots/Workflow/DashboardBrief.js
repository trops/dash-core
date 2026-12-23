import React, { useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  Checkbox,
  InputText,
  ListRow,
  SearchInput,
  SegmentedControl,
  SettingsModal,
  TextArea,
  useDashTokens,
} from "@trops/dash-react";
import { BotCharacter } from "../BotCharacter";
import {
  briefChanged,
  briefMarkdown,
  briefToEdit,
  briefTokens,
} from "../../../utils/dashboardBrief";
import {
  briefBots,
  findBots,
  firstShown,
  skillsLine,
  soulLine,
  stepText,
  taskLine,
} from "./briefModel";
import { XL_HEIGHT, XL_WIDTH } from "../../../utils/windowSize";

// The board's window: 1280 × 844 at most.
const WINDOW_WIDTH = XL_WIDTH;
const WINDOW_HEIGHT = XL_HEIGHT;
const VIEWS = [
  { value: "form", label: "Sections" },
  { value: "md", label: "As a file" },
];

/** A bot's face: its two letters on the accent tint (the board's `.bav`). */
function Face({ text }) {
  const t = useDashTokens();
  return (
    <span
      aria-hidden="true"
      className={`flex items-center justify-center flex-none rounded-md text-xs font-semibold ${t.accentSoft} ${t.accent}`}
      style={{ width: 24, height: 24 }}
    >
      {text}
    </span>
  );
}

/** One layer of what a bot sees (the board's `.layer`). */
function Layer({ title, right = null, text, hi = false, dim = false }) {
  const t = useDashTokens();
  return (
    <Card
      variant="outline"
      padding="px-3 py-2"
      selected={hi}
      className={dim ? "opacity-60 border-dashed" : ""}
      testId="brief-layer"
    >
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2 text-sm font-semibold">
          <span className={t.text}>{title}</span>
          {right ? (
            <Caption className="font-mono font-normal">{right}</Caption>
          ) : null}
        </div>
        <Caption>{text}</Caption>
      </div>
    </Card>
  );
}

/**
 * The bot picker of "What a bot sees": the bot, its step in the workflow
 * and ▾; open, a "Find a bot" search and the workflow's bots.
 */
function BotPick({ bots, shown, workflowName, onPick }) {
  const t = useDashTokens();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const cur = bots.find((b) => b.id === shown) || null;
  return (
    <div className="relative">
      {/* The board's `.bbtn`: face, the name and "· step N of …" on one
          line, then ▾ at its right edge, inside the box. */}
      <button
        type="button"
        data-testid="brief-bot-pick"
        aria-haspopup="true"
        aria-expanded={open}
        disabled={!bots.length}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left text-sm ${t.hairline} ${t.surface}`}
      >
        {cur ? (
          <BotCharacter bot={cur.bot} size={24}>
            <Face text={cur.av} />
          </BotCharacter>
        ) : null}
        <span
          className="flex-1 min-w-0 truncate"
          data-testid="brief-bot-pick-line"
        >
          <b className={`font-semibold ${t.text}`}>
            {cur ? cur.name : "No bots in this workflow yet"}
          </b>
          {cur ? (
            <span className={`text-xs ${t.muted}`}>
              {` · ${stepText(cur, workflowName)}`}
            </span>
          ) : null}
        </span>
        <span aria-hidden="true" className={t.muted}>
          ▾
        </span>
      </button>
      {open ? (
        <Card
          variant="default"
          padding="p-1.5"
          className={`absolute left-0 right-0 z-10 mt-1 shadow-lg border ${t.hairline}`}
          testId="brief-bot-menu"
        >
          <div className="flex flex-col gap-0.5" role="menu">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Find a bot"
              ariaLabel="Find a bot"
            />
            {findBots(bots, query).map((b) => (
              <ListRow
                key={b.id}
                size="sm"
                selected={b.id === shown}
                icon={
                  <BotCharacter bot={b.bot} size={24}>
                    <Face text={b.av} />
                  </BotCharacter>
                }
                title={b.name}
                onClick={() => {
                  onPick(b.id);
                  setOpen(false);
                  setQuery("");
                }}
              />
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** The done checks: each on or off, then "+ Add check" (a name and its id). */
function DoneChecks({ checks, onChange }) {
  const [adding, setAdding] = useState(null); // { label, id }
  const flip = (i) =>
    onChange(checks.map((c, j) => (j === i ? { ...c, on: !c.on } : c)));
  const add = () => {
    const label = String((adding && adding.label) || "").trim();
    const id = String((adding && adding.id) || "").trim();
    if (!label && !id) return;
    onChange([...checks, { label: label || id, id: id || label, on: true }]);
    setAdding(null);
  };
  return (
    <div className="flex flex-col gap-1.5" data-testid="brief-checks">
      {checks.map((c, i) => (
        <ListRow
          key={`${c.id}-${i}`}
          className="rounded-lg border"
          chosen={!!c.on}
          leading={
            <Checkbox
              checked={!!c.on}
              onChange={() => flip(i)}
              ariaLabel={c.label}
            />
          }
          title={c.label}
          control={<Caption className="font-mono">{c.id}</Caption>}
          onClick={() => flip(i)}
        />
      ))}
      {adding ? (
        <div className="flex flex-wrap items-center gap-2">
          <InputText
            value={adding.label}
            onChange={(v) => setAdding({ ...adding, label: v })}
            placeholder="What it checks"
            ariaLabel="What it checks"
          />
          <InputText
            value={adding.id}
            onChange={(v) => setAdding({ ...adding, id: v })}
            placeholder="dash-check id, e.g. ci.green"
            ariaLabel="dash-check id"
          />
          <Button2 title="Add" size="sm" onClick={add} />
          <Button3 title="Cancel" size="sm" onClick={() => setAdding(null)} />
        </div>
      ) : (
        <div>
          <Button2
            title="+ Add check"
            size="sm"
            onClick={() => setAdding({ label: "", id: "" })}
          />
        </div>
      )}
    </div>
  );
}

/**
 * DashboardBrief — "<dashboard> brief" (DASH-316, the approved
 * DashboardBrief board): the goal, house rules and done checks every bot
 * on the dashboard reads before its task.
 *
 * Left: Sections (Goal, House rules, Done checks) or As a file (the brief
 * as the Markdown a bot gets). Right: "What a bot sees when a job starts"
 * for a bot of the workflow (picked from its menu): its SOUL.md, this
 * brief (about how many tokens), the task the job hands it, and its
 * skills. Footer: Discard, Save brief.
 *
 * @param {object} workspace  the dashboard (its name and `brief`)
 * @param {object[]} steps  the workflow's line (workflowModel.lineSteps)
 * @param {string} workflowName
 * @param {(brief) => Promise<{error?}>|void} onSave
 * @param {() => void} onClose
 */
export function DashboardBrief({
  workspace,
  steps = [],
  workflowName = "",
  onSave,
  onClose,
}) {
  const t = useDashTokens();
  const name = (workspace && workspace.name) || "Dashboard";
  const kept = workspace ? workspace.brief : null;
  const [brief, setBrief] = useState(() => briefToEdit(kept));
  const [view, setView] = useState("form");
  const bots = useMemo(() => briefBots(steps), [steps]);
  const [shown, setShown] = useState(() => firstShown(bots));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = briefChanged(brief, kept);
  const md = briefMarkdown(name, brief);
  const cur = bots.find((b) => b.id === shown) || bots[bots.length - 1] || null;

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const r = onSave ? await onSave(brief) : null;
      if (r && r.error) setError(r.error);
      else onClose();
    } catch (e) {
      setError((e && e.message) || "Couldn't save the brief.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsModal
      isOpen
      setIsOpen={(open) => {
        if (!open) onClose();
      }}
      width={WINDOW_WIDTH}
      height={WINDOW_HEIGHT}
    >
      <SettingsModal.Title
        padding="px-5 py-3.5"
        title={`${name} brief`}
        closable={false}
        actions={
          <>
            <SegmentedControl
              ariaLabel="Edit as"
              options={VIEWS}
              value={view}
              onChange={setView}
            />
            <Button3 title="Close" onClick={onClose} />
          </>
        }
      />
      <SettingsModal.Body padding="p-0" scrollable={false}>
        <div className="flex h-full min-h-0" data-testid="dashboard-brief">
          <section className="flex-1 min-w-0 overflow-y-auto px-6 py-5 flex flex-col gap-4">
            {view === "form" ? (
              <>
                <TextArea
                  label="Goal"
                  rows={2}
                  value={brief.goal}
                  onChange={(v) => setBrief({ ...brief, goal: v })}
                />
                <TextArea
                  label="House rules"
                  rows={4}
                  value={brief.rules}
                  onChange={(v) => setBrief({ ...brief, rules: v })}
                />
                <div className="flex flex-col gap-1.5">
                  <span className={`text-sm font-semibold ${t.text}`}>
                    Done checks
                  </span>
                  <DoneChecks
                    checks={brief.checks}
                    onChange={(checks) => setBrief({ ...brief, checks })}
                  />
                </div>
              </>
            ) : (
              <pre
                className={`m-0 whitespace-pre-wrap rounded-lg border px-4 py-3.5 font-mono text-xs ${t.hairline} ${t.well} ${t.text}`}
                data-testid="brief-file"
              >
                {md}
              </pre>
            )}
          </section>
          <aside
            aria-label="What a bot sees"
            className={`flex-none flex flex-col gap-3 overflow-y-auto border-l p-5 ${t.hairline}`}
            style={{ width: 440 }}
          >
            <h3 className={`text-sm font-semibold ${t.text}`}>
              What a bot sees when a job starts
            </h3>
            <BotPick
              bots={bots}
              shown={cur ? cur.id : null}
              workflowName={workflowName}
              onPick={setShown}
            />
            {cur ? (
              <>
                <Layer title="1 · Its SOUL.md" text={soulLine(cur.bot)} />
                <Layer
                  hi
                  title="2 · This brief"
                  right={briefTokens(md)}
                  text="Goal and house rules."
                />
                <Layer title="3 · The task" text={taskLine(cur, bots)} />
                <Layer dim title="Skills" text={skillsLine(cur.bot)} />
              </>
            ) : null}
          </aside>
        </div>
      </SettingsModal.Body>
      <SettingsModal.Footer note={error || null}>
        <Button2
          title="Discard"
          disabled={!dirty || saving}
          onClick={() => setBrief(briefToEdit(kept))}
        />
        <Button title="Save brief" disabled={!dirty || saving} onClick={save} />
      </SettingsModal.Footer>
    </SettingsModal>
  );
}

export default DashboardBrief;
