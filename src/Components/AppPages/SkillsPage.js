import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertBanner,
  Button,
  Button3,
  ConfirmationModal,
  InputText,
  SearchInput,
  SectionLabel,
  SegmentedControl,
  SelectInput,
  StatusBadge,
  TextArea,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { ManageLayout } from "./ManageLayout";
import { StepProse } from "../Jobs/StepMessage";
import {
  FromBotPicker,
  SharedTextList,
  SkillExtractForm,
} from "./SkillExtract";
import { SkillSuggestions } from "./SkillSuggestions";
import {
  SKILL_FILTERS,
  filterSkills,
  loadsText,
  skillSubtitle,
  toSkillName,
  tryItDefinition,
  usedByText,
} from "./skillsSummary";

const skillsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.skills) ||
  null;
const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const EMPTY = { name: "", description: "", body: "" };

/** "Triage · Code Factory": bots on different teams often share a name. */
const botLabel = (b, workspaces) => {
  const w = (workspaces || []).find(
    (x) => b.workspaceId != null && String(x.id) === String(b.workspaceId),
  );
  return w ? `${b.name} · ${w.name || w.label || "a dashboard"}` : b.name;
};

/** Make or change a skill of yours: name (new only), description, text. */
const SkillForm = ({ initial, isNew, onSaved, onCancel }) => {
  const { muted } = useConfigTokens();
  const [name, setName] = useState(initial.name || "");
  const [description, setDescription] = useState(initial.description || "");
  const [body, setBody] = useState(initial.body || "");
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const api = skillsApi();
    if (!api) return;
    setSaving(true);
    try {
      const r = await api.save({
        name: isNew ? toSkillName(name) : initial.name,
        description: description.trim(),
        body,
        version: initial.version || "1",
        needs: initial.needs || [],
      });
      if (r && r.problems) setProblems(r.problems);
      else if (r && r.skill) onSaved(r.skill);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-4" data-testid="skill-form">
      {isNew ? (
        <div className="flex flex-col gap-1">
          <InputText
            label="Name"
            value={name}
            onChange={setName}
            placeholder="e.g. open-a-pull-request"
          />
          <span className={`text-xs ${muted}`}>
            Saved as {toSkillName(name) || "…"}: lowercase letters, digits and
            hyphens.
          </span>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">When to use it</span>
        <TextArea
          value={description}
          onChange={setDescription}
          rows={2}
          placeholder="What it's for and when a bot should load it. This is all a bot sees until it loads the skill."
        />
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">Instructions</span>
        <TextArea
          value={body}
          onChange={setBody}
          rows={14}
          autoGrow
          placeholder="The steps, in Markdown. Team values like {repoUrl} are filled in when a bot loads it."
        />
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
          title={saving ? "Saving…" : "Save skill"}
          size="sm"
          onClick={save}
          disabled={saving}
        />
        <Button3 title="Cancel" size="sm" onClick={onCancel} />
      </div>
    </div>
  );
};

/** Run one of the user's bots on a prompt with this skill added (a test). */
const TryIt = ({ skill, bots, workspaces = [] }) => {
  const { muted } = useConfigTokens();
  const usable = bots.filter((b) => b.role !== "lead" && !b.system);
  const [picked, setBotId] = useState("");
  // The bots arrive after the page opens: until one is picked, the first.
  const botId = usable.some((b) => b.id === picked)
    ? picked
    : usable[0]
      ? usable[0].id
      : "";
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  if (!usable.length) {
    return (
      <span className={`text-sm ${muted}`}>
        Make a bot first, then try this skill with it.
      </span>
    );
  }
  const run = async () => {
    const bot = usable.find((b) => b.id === botId);
    const api = botsApi();
    if (!bot || !api) return;
    setRunning(true);
    setResult(null);
    try {
      const testId = `test-${Math.random().toString(36).slice(2, 10)}`;
      const r = await api.test(tryItDefinition(bot, skill.name), {
        testId,
        prompt: prompt.trim(),
        keep: false,
      });
      setResult(r || { error: "No answer." });
    } catch (e) {
      setResult({ error: (e && e.message) || String(e) });
    } finally {
      setRunning(false);
    }
  };
  const loaded =
    result &&
    (result.toolCalls || []).some(
      (c) => c.tool === "use_skill" && c.skill === skill.name,
    );
  return (
    <div className="flex flex-col gap-3" data-testid="skill-try-it">
      <SelectInput
        label="Bot"
        value={botId}
        onChange={setBotId}
        options={usable.map((b) => ({
          value: b.id,
          label: botLabel(b, workspaces),
        }))}
      />
      <TextArea
        value={prompt}
        onChange={setPrompt}
        rows={2}
        placeholder="A task this skill should help with"
      />
      <div className="flex flex-row items-center gap-3">
        <Button3
          title={running ? "Running…" : "Try it"}
          size="sm"
          onClick={run}
          disabled={running || !prompt.trim()}
        />
        <span className={`text-xs ${muted}`}>
          A test run: nothing is saved or sent.
        </span>
      </div>
      {result ? (
        <div className="flex flex-col gap-2">
          {result.error ? (
            <AlertBanner variant="error" title="The test didn't finish">
              {result.error}
            </AlertBanner>
          ) : (
            <>
              <span>
                <StatusBadge
                  state={loaded ? "success" : "warning"}
                  label={
                    loaded
                      ? `It loaded ${skill.name}`
                      : `It didn't load ${skill.name}`
                  }
                />
              </span>
              {/* Its answer as Markdown, like a job step's. */}
              <StepProse text={result.answer || ""} />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
};

/** One skill: what it says, who uses it, Try it, edit and delete. */
const SkillDetail = ({ skill, bots, workspaces, onChanged, onDelete }) => {
  const { muted, strong, hairline } = useConfigTokens();
  const [editing, setEditing] = useState(false);
  const [teamPick, setTeamPick] = useState("");
  useEffect(() => {
    setEditing(false);
    setTeamPick("");
  }, [skill.name]);
  if (editing) {
    return (
      <SkillForm
        initial={skill}
        isNew={false}
        onSaved={() => {
          setEditing(false);
          onChanged(skill.name);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }
  const teamIds = new Set(
    (skill.teams || []).map((t) => String(t.workspaceId)),
  );
  const otherTeams = (workspaces || []).filter(
    (w) => w && w.id != null && !teamIds.has(String(w.id)),
  );
  const setTeam = async (workspaceId, add) => {
    const api = skillsApi();
    if (!api) return;
    // The team's skills now: every skill whose teams list it.
    const all = await api.list();
    const now = all
      .filter((s) =>
        (s.teams || []).some(
          (t) => String(t.workspaceId) === String(workspaceId),
        ),
      )
      .map((s) => s.name)
      .filter((n) => n !== skill.name);
    await api.setTeamSkills(workspaceId, add ? [...now, skill.name] : now);
    setTeamPick("");
    onChanged(skill.name);
  };
  const wsName = (id) => {
    const w = (workspaces || []).find((x) => String(x.id) === String(id));
    return (w && (w.name || w.label)) || `Dashboard ${id}`;
  };
  return (
    <div className="flex flex-col gap-5" data-testid="skill-detail">
      <div className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="flex flex-row items-center gap-2 min-w-0">
            <h3 className={`text-lg font-semibold truncate ${strong}`}>
              {skill.name}
            </h3>
            <StatusBadge
              state="neutral"
              label={skill.source === "built-in" ? "Built-in" : "Yours"}
            />
            {skill.version ? (
              <span className={`text-xs ${muted}`}>v{skill.version}</span>
            ) : null}
          </span>
          <span className={`text-sm ${muted}`}>
            {usedByText(skill)} · {loadsText(skill)}
          </span>
        </div>
        {skill.readOnly ? null : (
          <div className="flex flex-row gap-2">
            <Button3 title="Edit" size="sm" onClick={() => setEditing(true)} />
            <Button3 title="Delete" size="sm" onClick={() => onDelete(skill)} />
          </div>
        )}
      </div>
      {skill.problems && skill.problems.length ? (
        <AlertBanner variant="warning" title="Bots can't use this skill yet">
          <ul className="list-disc pl-5">
            {skill.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </AlertBanner>
      ) : null}
      {skill.ignored && skill.ignored.length ? (
        <span className={`text-xs ${muted}`}>
          Ignored: {skill.ignored.join(", ")}. A skill never gives a bot tools
          or permissions.
        </span>
      ) : null}
      <div className="flex flex-col gap-1">
        <SectionLabel text="When to use it" />
        <span className="text-sm">{skill.description}</span>
      </div>
      <div className="flex flex-col gap-2">
        <SectionLabel text="Used by" />
        {skill.usedBy && skill.usedBy.length ? (
          <ul className="flex flex-col gap-1">
            {skill.usedBy.map((b) => (
              <li key={`${b.id}-${b.via}`} className="text-sm">
                {b.name}
                {b.via === "team" ? (
                  <span className={muted}> · from its team</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <span className={`text-sm ${muted}`}>
            No bot has it yet. Add it in a bot&apos;s Settings › Skills, or give
            it to a whole team below.
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <SectionLabel text="Teams" />
        {(skill.teams || []).map((t) => (
          <div
            key={t.workspaceId}
            className="flex flex-row items-center justify-between gap-2"
          >
            <span className="text-sm">
              {t.name || wsName(t.workspaceId)}
              <span className={muted}> · every bot on it</span>
            </span>
            <Button3
              title="Remove"
              size="sm"
              onClick={() => setTeam(t.workspaceId, false)}
            />
          </div>
        ))}
        {otherTeams.length && !(skill.problems && skill.problems.length) ? (
          <div className="flex flex-row items-end gap-2">
            <div className="flex-1">
              <SelectInput
                label="Give it to a team"
                value={teamPick}
                onChange={setTeamPick}
                options={[
                  { value: "", label: "Choose a dashboard's team…" },
                  ...otherTeams.map((w) => ({
                    value: String(w.id),
                    label: w.name || w.label || `Dashboard ${w.id}`,
                  })),
                ]}
              />
            </div>
            <Button3
              title="Add"
              size="sm"
              disabled={!teamPick}
              onClick={() => setTeam(teamPick, true)}
            />
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <SectionLabel text="Instructions" />
        <span className={`text-xs ${muted}`}>
          What a bot reads when it loads this skill
          {skill.hash ? ` (sha ${skill.hash})` : ""}.
        </span>
        <pre
          className={`text-sm whitespace-pre-wrap rounded-lg border p-3 ${hairline}`}
        >
          {skill.body}
        </pre>
      </div>
      {skill.problems && skill.problems.length ? null : (
        <div className="flex flex-col gap-2">
          <SectionLabel text="Try it" />
          {/* Its own Try it per skill: nothing carries over. */}
          <TryIt
            key={skill.name}
            skill={skill}
            bots={bots}
            workspaces={workspaces}
          />
        </div>
      )}
    </div>
  );
};

/**
 * SkillsPage — Settings › Skills (bot-skills PRD, DASH-269): every skill,
 * built-in and yours, who uses it and how often it's loaded; make, edit,
 * import, delete, give to a team, and Try it with one of your bots.
 */
export const SkillsPage = ({
  workspaces = [],
  createRequested = false,
  onCreateAcknowledged = null,
}) => {
  const { muted, strong, selectedBg, selectedBorder } = useConfigTokens();
  const [skills, setSkills] = useState([]);
  const [bots, setBots] = useState([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  // "new" | "shared" | "frombot" | "extract" | null (a skill's detail)
  const [mode, setMode] = useState(null);
  const [suggestNonce, setSuggestNonce] = useState(0);
  // Save as skill (DASH-272): what it starts from { body, targets }.
  const [extract, setExtract] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [status, setStatus] = useState(null);

  const reload = useCallback(async (pick) => {
    const api = skillsApi();
    if (!api) return;
    const list = (await api.list()) || [];
    setSkills(list);
    const b = botsApi();
    if (b) setBots(((await b.list()) || []).filter((x) => x && x.id));
    if (pick) setSelected(pick);
  }, []);

  useEffect(() => {
    reload();
    const api = skillsApi();
    const off = api && api.onChanged ? api.onChanged(() => reload()) : null;
    // A bot made, renamed or deleted elsewhere: Try it and From a bot see it.
    const b = botsApi();
    const botsId =
      b && typeof b.onListChanged === "function"
        ? b.onListChanged(() => reload())
        : null;
    return () => {
      if (typeof off === "function") off();
      if (botsId && b && typeof b.removeListener === "function") {
        b.removeListener(botsId);
      }
    };
  }, [reload]);

  useEffect(() => {
    if (!createRequested) return;
    setMode("new");
    if (onCreateAcknowledged) onCreateAcknowledged();
  }, [createRequested, onCreateAcknowledged]);

  const shown = useMemo(
    () => filterSkills(skills, { query, filter }),
    [skills, query, filter],
  );
  // The detail follows the list: a skill the search or filter hides isn't
  // shown beside "No skills match".
  const current = mode
    ? null
    : shown.find((s) => s.name === selected) || shown[0] || null;

  const importFolder = async () => {
    const dialog = window.mainApi && window.mainApi.dialog;
    const api = skillsApi();
    if (!dialog || !api) return;
    const dir = await dialog.chooseFile(false);
    if (!dir) return;
    const r = await api.importFolder(dir);
    if (r && r.problems) setStatus(r.problems.join(" "));
    else if (r && r.skill) {
      setStatus(`Imported ${r.skill.name}.`);
      setMode(null);
      await reload(r.skill.name);
    }
  };

  const confirmDelete = async () => {
    const api = skillsApi();
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!api || !target) return;
    const r = await api.remove(target.name, { detach: true });
    if (r && r.removed) {
      setStatus(
        r.detached
          ? `Deleted ${target.name} and took it off ${r.detached} bot${r.detached === 1 ? "" : "s"} or team${r.detached === 1 ? "" : "s"}.`
          : `Deleted ${target.name}.`,
      );
      setSelected(null);
      await reload();
    } else if (r && r.error) setStatus(r.error);
  };

  const startExtract = (x) => {
    setExtract(x);
    setMode("extract");
  };
  const detail =
    mode === "suggest" ? (
      // A fresh read each time it's opened.
      <SkillSuggestions key={suggestNonce} />
    ) : mode === "shared" ? (
      <SharedTextList workspaces={workspaces} onPick={startExtract} />
    ) : mode === "frombot" ? (
      <FromBotPicker
        bots={bots}
        workspaces={workspaces}
        onPick={startExtract}
      />
    ) : mode === "extract" && extract ? (
      <SkillExtractForm
        body={extract.body}
        targets={extract.targets}
        onDone={(r) => {
          const trimmed = (r.bots || []).filter((b) => b.trimmed).length;
          setStatus(
            `Saved ${r.skill.name}: given to ${(r.bots || []).length}, trimmed ${trimmed}.`,
          );
          setMode(null);
          setExtract(null);
          reload(r.skill.name);
        }}
        onCancel={() => {
          setMode(null);
          setExtract(null);
        }}
      />
    ) : mode === "new" ? (
      <SkillForm
        initial={EMPTY}
        isNew
        onSaved={(s) => {
          setMode(null);
          setStatus(`Saved ${s.name}.`);
          reload(s.name);
        }}
        onCancel={() => setMode(null)}
      />
    ) : current ? (
      <SkillDetail
        skill={current}
        bots={bots}
        workspaces={workspaces}
        onChanged={(name) => reload(name)}
        onDelete={setDeleteTarget}
      />
    ) : (
      <span className={`text-sm ${muted}`}>
        A skill is instructions for one kind of work that bots load only when
        they need it.
      </span>
    );

  const inUse = deleteTarget
    ? (deleteTarget.usedBy || []).length + (deleteTarget.teams || []).length
    : 0;

  return (
    <ManageLayout
      testId="skills-page"
      listLabel="Skills"
      detailTestId="skill-detail-pane"
      toolbar={
        <>
          <div className="w-72">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search skills…"
            />
          </div>
          <SegmentedControl
            ariaLabel="Show"
            options={SKILL_FILTERS}
            value={filter}
            onChange={setFilter}
          />
          <span className="flex-1" />
          {status ? <span className={`text-sm ${muted}`}>{status}</span> : null}
          {/* Save as skill (DASH-272): from text your bots share, or part
              of one bot's instructions. */}
          {/* Suggested skills (DASH-273): checks a bot keeps failing. */}
          <Button3
            title="Suggestions"
            size="sm"
            onClick={() => {
              setSuggestNonce((n) => n + 1);
              setMode("suggest");
            }}
          />
          <Button3
            title="Find shared text"
            size="sm"
            onClick={() => setMode("shared")}
          />
          <Button3
            title="From a bot…"
            size="sm"
            onClick={() => setMode("frombot")}
          />
          <Button3 title="Import folder…" size="sm" onClick={importFolder} />
          {/* Skills in Create (DASH-270): the Dash team plans one with you. */}
          <Button3
            title="Make with AI"
            size="sm"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("dash:open-workspace", {
                  detail: {
                    key: "role:dashlead",
                    making: { kind: "skill", from: "skills" },
                  },
                }),
              )
            }
          />
        </>
      }
      list={
        <div className="flex flex-col gap-0.5">
          {shown.map((s) => {
            const active = !mode && current && s.name === current.name;
            const broken = s.problems && s.problems.length;
            return (
              <button
                key={`${s.source}-${s.name}`}
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => {
                  setMode(null);
                  setSelected(s.name);
                }}
                className={`w-full text-left rounded-lg px-2 py-2 border flex flex-row items-center gap-3 ${
                  active
                    ? `${selectedBg} ${selectedBorder}`
                    : "border-transparent"
                }`}
              >
                <span className="flex-1 min-w-0 flex flex-col">
                  <span
                    data-name
                    className={`text-sm font-medium truncate ${strong}`}
                  >
                    {s.name}
                  </span>
                  <span className={`text-xs truncate ${muted}`}>
                    {skillSubtitle(s)}
                  </span>
                </span>
                {broken ? (
                  <StatusBadge state="warning" label="Problem" />
                ) : null}
              </button>
            );
          })}
          {!shown.length ? (
            <span className={`text-sm px-2 ${muted}`}>No skills match.</span>
          ) : null}
        </div>
      }
      detail={detail}
    >
      <ConfirmationModal
        isOpen={!!deleteTarget}
        setIsOpen={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget ? deleteTarget.name : ""}"?`}
        message={
          inUse
            ? `It's used by ${inUse} bot${inUse === 1 ? "" : "s"} or team${inUse === 1 ? "" : "s"}; it will be taken off them. Its folder is deleted.`
            : "Its folder is deleted. No bot uses it."
        }
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </ManageLayout>
  );
};

export default SkillsPage;
