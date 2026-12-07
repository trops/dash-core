import React, { useEffect, useMemo, useState } from "react";
import {
  AlertBanner,
  Button,
  Button3,
  Checkbox,
  InputText,
  SectionLabel,
  SelectInput,
  StatusBadge,
  TextArea,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { toSkillName } from "./skillsSummary";

const api = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.skills) ||
  null;

/** Paragraphs of a bot's instructions (blank lines between them). */
export const paragraphsOf = (text) =>
  String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/**
 * Save as skill (bot-skills PRD, DASH-272): the skill's name, when to use
 * it and its text, and the bots that get it — each with exactly what leaves
 * its instructions. Nothing changes until Save.
 *
 * @param {string}   body     the text it starts from
 * @param {object[]} targets  [{ id, name, text }] — bots and their own copy
 */
export const SkillExtractForm = ({
  body: start,
  targets,
  onDone,
  onCancel,
}) => {
  const { muted, hairline } = useConfigTokens();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState(start || "");
  const [picked, setPicked] = useState(() => targets.map((t) => t.id));
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const toggle = (id) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = async () => {
    const a = api();
    if (!a) return;
    setSaving(true);
    try {
      const r = await a.extract({
        name: toSkillName(name),
        description: description.trim(),
        body,
        bots: targets
          .filter((t) => picked.includes(t.id))
          .map((t) => ({ id: t.id, remove: t.remove || t.text })),
      });
      if (r && r.problems) setProblems(r.problems);
      else if (r && r.skill) onDone(r);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-4" data-testid="skill-extract">
      <InputText
        label="Name"
        value={name}
        onChange={setName}
        placeholder="e.g. life-hq-handoffs"
      />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">When to use it</span>
        <TextArea
          value={description}
          onChange={setDescription}
          rows={2}
          placeholder="What it's for and when a bot should load it."
        />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Instructions</span>
        <TextArea value={body} onChange={setBody} rows={10} autoGrow />
      </div>
      <div className="flex flex-col gap-2">
        <SectionLabel text="Give it to, and take this text out of" />
        {targets.map((t) => (
          <div
            key={t.id}
            className={`flex flex-col gap-1 rounded-lg border px-3 py-2 ${hairline}`}
          >
            <Checkbox
              checked={picked.includes(t.id)}
              onChange={() => toggle(t.id)}
              label={t.label || t.name}
            />
            <span className={`text-xs ${muted}`}>
              Takes {t.text.length} characters out of its instructions
              {t.near ? " (its copy is worded a little differently)" : ""}:
            </span>
            <pre className={`text-xs whitespace-pre-wrap ${muted}`}>
              {t.text}
            </pre>
          </div>
        ))}
      </div>
      {problems.length ? (
        <AlertBanner variant="warning" title="It can't be saved yet">
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </AlertBanner>
      ) : null}
      <div className="flex flex-row gap-2">
        <Button
          title={saving ? "Saving…" : "Save as skill"}
          size="sm"
          onClick={save}
          disabled={saving || !name.trim() || !body.trim()}
        />
        <Button3 title="Cancel" size="sm" onClick={onCancel} />
      </div>
    </div>
  );
};

/** "Home Bot · Life HQ" — bots on different teams often share a name. */
const labelOf = (b, workspaces) => {
  const w = (workspaces || []).find(
    (x) => b.workspaceId != null && String(x.id) === String(b.workspaceId),
  );
  return w ? `${b.name} · ${w.name || w.label || "a dashboard"}` : b.name;
};

/**
 * Text your bots share (the duplicate finder): each group, the bots that
 * carry it and Make a skill from it.
 */
export const SharedTextList = ({ workspaces, onPick }) => {
  const { muted, hairline } = useConfigTokens();
  const [groups, setGroups] = useState(null);
  useEffect(() => {
    const a = api();
    if (a) a.findShared().then((g) => setGroups(g || []));
  }, []);
  if (!groups) return <span className={`text-sm ${muted}`}>Looking…</span>;
  if (!groups.length) {
    return (
      <span className={`text-sm ${muted}`} data-testid="shared-none">
        None of your bots share a paragraph or more of instructions.
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-3" data-testid="shared-text">
      <span className={`text-sm ${muted}`}>
        Paragraphs two or more of your bots carry in their instructions. Make a
        skill from one to keep one copy and give it to each of them.
      </span>
      {groups.map((g, i) => (
        <div
          key={i}
          className={`flex flex-col gap-2 rounded-lg border p-3 ${hairline}`}
        >
          <span className="flex flex-row flex-wrap items-center gap-2">
            <span className="text-sm font-medium">
              {g.bots.length} bots share this
            </span>
            <span className={`text-xs ${muted}`}>
              {g.chars} characters each
            </span>
            {g.near ? (
              <StatusBadge
                state="neutral"
                label="Some copies differ a little"
              />
            ) : null}
          </span>
          <span className={`text-xs ${muted}`}>
            {g.bots.map((b) => labelOf(b, workspaces)).join(", ")}
          </span>
          <pre className="text-xs whitespace-pre-wrap">
            {g.text.length > 400 ? `${g.text.slice(0, 400)}…` : g.text}
          </pre>
          <span>
            <Button3
              title="Make a skill from it"
              size="sm"
              onClick={() =>
                onPick({
                  body: g.text,
                  targets: g.bots.map((b) => ({
                    id: b.id,
                    name: b.name,
                    label: labelOf(b, workspaces),
                    text: b.text,
                    near: g.near && b.text !== g.text,
                  })),
                })
              }
            />
          </span>
        </div>
      ))}
    </div>
  );
};

/**
 * Save part of one bot's instructions as a skill: pick the bot, tick its
 * paragraphs.
 */
export const FromBotPicker = ({ bots, workspaces, onPick }) => {
  const { muted, hairline } = useConfigTokens();
  const usable = useMemo(
    () => bots.filter((b) => b.role !== "lead" && !b.system && b.instructions),
    [bots],
  );
  const [botId, setBotId] = useState("");
  const bot = usable.find((b) => b.id === botId) || null;
  const paras = bot ? paragraphsOf(bot.instructions) : [];
  const [ticked, setTicked] = useState([]);
  useEffect(() => setTicked([]), [botId]);
  const text = paras.filter((_, i) => ticked.includes(i)).join("\n\n");
  return (
    <div className="flex flex-col gap-3" data-testid="from-bot">
      <span className={`text-sm ${muted}`}>
        Turn part of one bot's instructions into a skill: pick the bot, tick the
        paragraphs, then name it. They leave its instructions when you save.
      </span>
      <SelectInput
        label="Bot"
        value={botId}
        onChange={setBotId}
        options={[
          { value: "", label: "Choose a bot…" },
          ...usable.map((b) => ({
            value: b.id,
            label: labelOf(b, workspaces),
          })),
        ]}
      />
      {bot ? (
        <>
          <span className={`text-xs ${muted}`}>
            Tick the paragraphs that become the skill. They leave its
            instructions when you save.
          </span>
          {paras.map((p, i) => (
            <div
              key={i}
              className={`flex flex-row gap-2 rounded-lg border px-3 py-2 ${hairline}`}
            >
              <Checkbox
                checked={ticked.includes(i)}
                onChange={() =>
                  setTicked((t) =>
                    t.includes(i) ? t.filter((x) => x !== i) : [...t, i],
                  )
                }
              />
              <pre className="text-xs whitespace-pre-wrap flex-1">{p}</pre>
            </div>
          ))}
          <span>
            <Button3
              title="Next"
              size="sm"
              disabled={!text}
              onClick={() =>
                onPick({
                  body: text,
                  targets: [
                    {
                      id: bot.id,
                      name: bot.name,
                      label: labelOf(bot, workspaces),
                      text,
                      // Each ticked paragraph leaves, wherever it is.
                      remove: paras.filter((_, i) => ticked.includes(i)),
                    },
                  ],
                })
              }
            />
          </span>
        </>
      ) : null}
    </div>
  );
};
