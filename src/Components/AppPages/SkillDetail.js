import React, { useEffect, useRef, useState } from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  ChatAvatar,
  DropdownPanel,
  FontAwesomeIcon,
  InputText,
  MenuItem2,
  SectionLabel,
  TextArea,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection } from "./ManageLayout";
import { SettingsSaveBar } from "../Settings/SettingsSaveBar";
import { avatarFamily, initialsOf } from "./botSummary";
import { toSkillName } from "./skillsSummary";

const SAVE_NOTE =
  "Edit in place. Bots pick up a saved change on their next run.";

/**
 * SkillIcon — a skill's mark on Settings › Skills (DASH-299, the mockup): a
 * square outline with a book, like TeamIcon's. `large` is the detail
 * header's (40px); the list row's is 22px.
 */
export const SkillIcon = ({ large = false }) => {
  const { muted, hairline } = useConfigTokens();
  const size = large
    ? "h-10 w-10 rounded-lg text-lg"
    : "h-6 w-6 rounded-md text-xs";
  return (
    <span
      aria-hidden="true"
      data-testid="skill-icon"
      className={`flex-shrink-0 flex items-center justify-center border ${size} ${hairline} ${muted}`}
    >
      <FontAwesomeIcon icon="book" />
    </span>
  );
};

const draftOf = (s) => ({
  name: (s && s.name) || "",
  description: (s && s.description) || "",
  body: (s && s.body) || "",
});

/**
 * The Used by rows: each team that has it (Remove), each bot that has it
 * as its own (Remove) and each bot that gets it from its team (Open).
 */
export function usedByRows(skill, workspaces = []) {
  const wsName = (id) => {
    const w = (workspaces || []).find((x) => String(x.id) === String(id));
    return (w && (w.name || w.label)) || `Dashboard ${id}`;
  };
  const teams = (skill.teams || []).map((t) => ({
    key: `t-${t.workspaceId}`,
    kind: "team",
    name: t.name || wsName(t.workspaceId),
    via: "whole team",
    workspaceId: t.workspaceId,
  }));
  const bots = (skill.usedBy || []).map((b) => ({
    key: `b-${b.id}-${b.via}`,
    kind: b.via === "team" ? "team-bot" : "bot",
    id: b.id,
    name: b.name,
    via:
      b.via === "team"
        ? `from ${b.workspaceId != null ? wsName(b.workspaceId) : "its team"}`
        : "its own",
    workspaceId: b.workspaceId,
  }));
  return [...teams, ...bots];
}

/** "Give to a team…": a menu of the teams that don't have it yet. */
const GiveToTeam = ({ teams, onPick }) => {
  const [open, setOpen] = useState(false);
  if (!teams.length) return null;
  return (
    <div className="relative" data-testid="skill-give-team">
      <Button2
        title="Give to a team…"
        size="sm"
        onClick={() => setOpen((v) => !v)}
      />
      <DropdownPanel
        isOpen={open}
        onClose={() => setOpen(false)}
        position="absolute right-0 top-full mt-1"
        align="right"
        width="w-56"
      >
        {teams.map((w) => (
          <MenuItem2
            key={w.id}
            onClick={() => {
              setOpen(false);
              onPick(String(w.id));
            }}
          >
            {w.name || w.label || `Dashboard ${w.id}`}
          </MenuItem2>
        ))}
      </DropdownPanel>
    </div>
  );
};

/**
 * SkillDetail — one skill on Settings › Skills (DASH-299, the mockup): a
 * header (book icon, "Your skill" / "Built-in skill", the name, a trash
 * icon for yours), then flat sections edited in place, saved by the
 * Settings window's one Save / Discard:
 *
 *   Bots can't use it yet   only when it has problems: each one
 *   When to use it          the description
 *   Instructions            the body
 *   Used by                 teams and bots, Open / Remove, Give to a team…
 *
 * A built-in skill is read-only. `isNew` is a skill being written: its
 * name is a field and Save says Create (`withinCreate`: the Create window's
 * blank skill, saved from Create's footer).
 *
 * @param {(draft) => Promise<{ skill }|{ problems }>} onSave
 * @param {(dirty: boolean) => void} onDirtyChange
 * @param {{ current }} controlRef  gets { save(), discard() } for the page
 */
export const SkillDetail = ({
  skill,
  isNew = false,
  workspaces = [],
  onSave,
  onDelete = null,
  onSetTeam = null,
  onRemoveFromBot = null,
  onOpenBot = null,
  // A new one's Discard: back to the list.
  onCancelNew = null,
  onDirtyChange = null,
  controlRef = null,
  // The Create window's blank skill (release 8, mark 74): Settings › Skills'
  // Write one, whole, with Create's footer Create (through controlRef) and
  // ← Back as its Discard — no save bar of its own.
  withinCreate = false,
  // (can) — whether Create can save it now (a name it can be saved as).
  onCanSave = null,
  // In the Settings Skills page's column (the board, DASH-344): no scroll
  // or padding of its own (the page scrolls as one); the window's Save.
  inline = false,
}) => {
  const { muted, hairline } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const saved = draftOf(skill);
  const savedKey = `${saved.name}\n${saved.description}\n${saved.body}`;
  const [baseline, setBaseline] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const [saveProblems, setSaveProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const readOnly = !!skill.readOnly;
  const dirty =
    !readOnly &&
    (draft.name !== baseline.name ||
      draft.description !== baseline.description ||
      draft.body !== baseline.body);
  const editing = useRef(dirty);
  editing.current = dirty;
  // A new save of the skill (here or elsewhere) is the new baseline. Edits
  // not saved yet stay: a change made elsewhere never drops them silently.
  useEffect(() => {
    setBaseline(saved);
    if (!editing.current) {
      setDraft(saved);
      setSaveProblems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  useEffect(() => {
    if (dirtyRef.current) dirtyRef.current(dirty);
  }, [dirty]);
  useEffect(
    () => () => {
      if (dirtyRef.current) dirtyRef.current(false);
    },
    [],
  );

  const save = async () => {
    if (!onSave || readOnly) return false;
    setSaving(true);
    try {
      const r = await onSave({
        ...draft,
        name: isNew ? toSkillName(draft.name) : skill.name,
        description: draft.description.trim(),
      });
      if (r && r.problems) {
        setSaveProblems(r.problems);
        return false;
      }
      setSaveProblems([]);
      setBaseline(draft);
      return true;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(baseline);
    setSaveProblems([]);
  };
  if (controlRef) controlRef.current = { save, discard };
  const canSaveNew = !!toSkillName(draft.name);
  const canRef = useRef(onCanSave);
  canRef.current = onCanSave;
  useEffect(() => {
    if (canRef.current) canRef.current(isNew ? canSaveNew : dirty);
  }, [canSaveNew, dirty, isNew]);

  const set = (key) => (v) => setDraft((d) => ({ ...d, [key]: v }));
  const problems = [...(skill.problems || []), ...saveProblems];
  const rows = isNew ? [] : usedByRows(skill, workspaces);
  const teamIds = new Set(
    (skill.teams || []).map((t) => String(t.workspaceId)),
  );
  const otherTeams = (workspaces || []).filter(
    (w) => w && w.id != null && !teamIds.has(String(w.id)),
  );
  const kind = isNew
    ? "New skill"
    : skill.source === "built-in"
      ? "Built-in skill"
      : "Your skill";

  const action = (r) => {
    if (r.kind === "team" && onSetTeam) {
      return (
        <Button3
          title="Remove"
          size="sm"
          ariaLabel={`Remove from ${r.name}`}
          onClick={() => onSetTeam(r.workspaceId, false)}
        />
      );
    }
    if (r.kind === "bot" && onRemoveFromBot) {
      return (
        <Button3
          title="Remove"
          size="sm"
          ariaLabel={`Remove from ${r.name}`}
          onClick={() => onRemoveFromBot(r.id)}
        />
      );
    }
    if (r.kind === "team-bot" && onOpenBot && r.workspaceId != null) {
      return (
        <Button3
          title="Open"
          size="sm"
          ariaLabel={`Open ${r.name}`}
          onClick={() => onOpenBot(r.workspaceId, r.id)}
        />
      );
    }
    return null;
  };

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid="skill-detail">
      {/* Inside Create it sits in Create's own scrolling column. */}
      <div
        className={
          withinCreate || inline
            ? ""
            : "flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2"
        }
      >
        <div
          className="flex flex-row items-center gap-3 pb-4 min-w-0"
          data-testid="skill-header"
        >
          <SkillIcon large />
          <div className="flex-1 min-w-0 flex flex-col">
            <SectionLabel text={kind} />
            {isNew ? (
              <div className="flex flex-col gap-1">
                <InputText
                  ariaLabel="Name"
                  value={draft.name}
                  autoFocus
                  onChange={set("name")}
                  placeholder="e.g. open-a-pull-request"
                />
                <span className={`text-xs ${muted}`}>
                  Saved as {toSkillName(draft.name) || "…"}: lowercase letters,
                  digits and hyphens.
                </span>
              </div>
            ) : (
              <span
                className="text-xl font-semibold font-mono truncate"
                data-testid="skill-name"
              >
                {skill.name}
              </span>
            )}
            {readOnly ? (
              <span className={`text-xs ${muted}`} data-testid="skill-readonly">
                Built-in: read only
              </span>
            ) : null}
          </div>
          {/* Copy to edit (the mockup's, for a built-in) isn't here: Dash
              can't copy a skill yet. */}
          {!isNew && !readOnly && onDelete ? (
            <ButtonIcon3
              icon="trash"
              variant="outline"
              ariaLabel="Delete skill"
              tooltip="Delete skill"
              onClick={() => onDelete(skill)}
            />
          ) : null}
        </div>

        {problems.length ? (
          <DetailSection
            title={
              <span className={statusTokens.warning.text}>
                Bots can&apos;t use it yet
              </span>
            }
            label="Bots can't use it yet"
            testId="skill-problems"
          >
            <ul className="flex flex-col gap-1 text-sm">
              {problems.map((p) => (
                <li key={p} className="flex flex-row gap-2">
                  <span aria-hidden="true">•</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </DetailSection>
        ) : null}

        <DetailSection
          heading={inline}
          title="When to use it"
          help="A bot sees only this line until a task needs the skill."
          testId="skill-when"
        >
          {readOnly ? (
            // A built-in: plain text, nothing that looks editable.
            <p className="text-sm" data-testid="skill-when-text">
              {skill.description}
            </p>
          ) : (
            <InputText
              ariaLabel="When to use it"
              value={draft.description}
              onChange={set("description")}
              placeholder="When working on a Jira ticket end to end"
            />
          )}
        </DetailSection>

        <DetailSection
          heading={inline}
          title="Instructions"
          help="What a bot reads when it loads this skill."
          testId="skill-instructions"
        >
          {readOnly ? (
            <pre
              data-testid="skill-body-text"
              className={`font-mono text-xs whitespace-pre-wrap rounded-lg border p-3 ${hairline}`}
            >
              {skill.body}
            </pre>
          ) : (
            <TextArea
              ariaLabel="Instructions"
              value={draft.body}
              onChange={set("body")}
              rows={8}
              autoGrow
              // The board's instructions are plain text-sm (DASH-344).
              inputClassName={inline ? "" : "font-mono text-xs"}
              placeholder="The steps, in Markdown. Team values like {repoUrl} are filled in when a bot loads it."
            />
          )}
          {skill.ignored && skill.ignored.length ? (
            <span className={`text-xs ${muted}`}>
              Ignored: {skill.ignored.join(", ")}. A skill never gives a bot
              tools or permissions.
            </span>
          ) : null}
        </DetailSection>

        {isNew ? null : (
          <DetailSection
            heading={inline}
            title="Used by"
            testId="skill-used-by"
            action={
              onSetTeam && !problems.length ? (
                <GiveToTeam
                  teams={otherTeams}
                  onPick={(id) => onSetTeam(id, true)}
                />
              ) : null
            }
          >
            {rows.length ? (
              <div className="flex flex-col">
                {rows.map((r) => (
                  <div
                    key={r.key}
                    data-testid="skill-used-by-row"
                    className={`flex flex-row items-center gap-2.5 py-1.5 border-b text-sm ${hairline}`}
                  >
                    <ChatAvatar
                      color={avatarFamily({ name: r.name })}
                      size={inline ? "sm" : undefined}
                      className={inline ? "" : "h-6 w-6 rounded-md text-xs"}
                    >
                      {initialsOf(r.name)}
                    </ChatAvatar>
                    <span className="flex-1 min-w-0 truncate">
                      {r.name}
                      <span className={muted}> · {r.via}</span>
                    </span>
                    {action(r)}
                  </div>
                ))}
              </div>
            ) : (
              <span className={`text-sm ${muted}`}>
                No bot has it yet. Give it to a team, or add it from a
                bot&apos;s Skills.
              </span>
            )}
          </DetailSection>
        )}
      </div>
      {/* A built-in has nothing to save: no note, no Save / Discard. */}
      {readOnly || withinCreate ? null : (
        <SettingsSaveBar
          note={SAVE_NOTE}
          dirty={dirty}
          saving={saving}
          saveLabel={isNew ? "Create" : "Save"}
          canSave={!isNew || !!toSkillName(draft.name)}
          onSave={save}
          onDiscard={() => {
            discard();
            if (isNew && onCancelNew) onCancelNew();
          }}
          testId="skill-save-bar"
          statusTestId="skill-changes"
        />
      )}
    </div>
  );
};

export default SkillDetail;
