import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertBanner,
  Button,
  Button3,
  Caption,
  ConfirmationModal,
  DropdownPanel,
  ListRow,
  MenuItem2,
  SearchInput,
  SectionLabel,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { BoardPage, DETAIL_IN_VIEW } from "./ManageLayout";
import {
  FromBotPicker,
  SharedTextList,
  SkillExtractForm,
} from "./SkillExtract";
import { SkillSuggestions } from "./SkillSuggestions";
import { SkillDetail, SkillIcon } from "./SkillDetail";
import { filterSkills, groupSkills, skillRowTag } from "./skillsSummary";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";
import { shownBots } from "../Bots/teamUtils";

const skillsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.skills) ||
  null;
const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const EMPTY = { name: "", description: "", body: "" };

// Each way's title over its detail (the Settings Skills board).
const FLOW_TITLES = {
  suggest: "Repeat fixes",
  shared: "Find shared text",
  frombot: "From a bot",
  extract: "Make a skill",
};

/** "+ New skill ▾": the ways to make one. */
const NewSkillMenu = ({ items }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" data-testid="new-skill-menu">
      <Button
        title="+ New skill ▾"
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
        {items.map((item) => (
          <MenuItem2
            key={item.label}
            onClick={() => {
              setOpen(false);
              item.onClick();
            }}
          >
            {item.label}
          </MenuItem2>
        ))}
      </DropdownPanel>
    </div>
  );
};

/**
 * SkillsPage — Settings › Skills (DASH-299, the mockup; before it bot-skills
 * DASH-269; drawn as the screen map's Settings Skills board, DASH-344):
 * "Skills" and "+ New skill ▾" (write one, Make with AI, From a bot…,
 * Import folder…, Find shared text) across the page, then a 272px column —
 * search, a line when bots keep needing the same fix (Review opens the
 * suggestions), then Yours and Built-in — beside a flat detail
 * (SkillDetail) edited in place and saved by the Settings window's one
 * Save / Discard. Leaving unsaved edits asks first, here and when Settings
 * closes; a search doesn't drop them (the edited skill stays shown).
 */
export const SkillsPage = ({
  workspaces = [],
  // Used by: a bot that has it from its team (workspace, botId).
  onOpenBotInBotsView = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const [skills, setSkills] = useState([]);
  const [bots, setBots] = useState([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  // "new" | "shared" | "frombot" | "extract" | "suggest" | null (a skill)
  const [mode, setMode] = useState(null);
  const [suggestNonce, setSuggestNonce] = useState(0);
  // Bots that keep needing the same fix (SkillSuggestions' open ones).
  const [suggestCount, setSuggestCount] = useState(0);
  const [suggestAdded, setSuggestAdded] = useState(0);
  // Save as skill (DASH-272): what it starts from { body, targets }.
  const [extract, setExtract] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [status, setStatus] = useState(null);

  // Unsaved edits in the detail: leaving them asks first, and so does
  // closing Settings or another section.
  const [dirty, setDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState(null);
  const detailControl = useRef(null);
  useSettingsDirty(dirty);
  const guard = (leave) => {
    if (dirty) setPendingLeave(() => leave);
    else leave();
  };
  const discardAndLeave = () => {
    const leave = pendingLeave;
    setPendingLeave(null);
    if (detailControl.current) detailControl.current.discard();
    setDirty(false);
    if (leave) leave();
  };

  const reload = useCallback(async (pick) => {
    const api = skillsApi();
    if (!api) return;
    const list = (await api.list()) || [];
    setSkills(list);
    const b = botsApi();
    if (b) setBots(shownBots(await b.list()).filter((x) => x && x.id));
    if (pick) setSelected(pick);
  }, []);

  const loadSuggestions = useCallback(async () => {
    const api = skillsApi();
    if (!api || typeof api.suggestions !== "function") return;
    const d = await Promise.resolve(api.suggestions()).catch(() => null);
    const open = (d && d.open) || [];
    setSuggestCount(new Set(open.map((p) => p.botName)).size);
    // Skills made for one: Review still shows whether they helped.
    setSuggestAdded(((d && d.added) || []).length);
  }, []);

  useEffect(() => {
    reload();
    loadSuggestions();
    const api = skillsApi();
    const off = api && api.onChanged ? api.onChanged(() => reload()) : null;
    // A bot made, renamed or deleted elsewhere: From a bot and Used by see it.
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
  }, [reload, loadSuggestions]);

  const shown = useMemo(() => filterSkills(skills, { query }), [skills, query]);
  const groups = useMemo(() => groupSkills(shown), [shown]);
  // The detail follows the list, except a skill with unsaved edits: a
  // search that hides it keeps it shown (and its edits).
  const pinned = dirty && skills.find((s) => s.name === selected);
  const current = mode
    ? null
    : pinned ||
      shown.find((s) => s.name === selected) ||
      (groups[0] && groups[0].items[0]) ||
      null;

  const openMode = (m) =>
    guard(() => {
      setStatus(null);
      setMode(m);
    });
  const importFolder = () =>
    guard(async () => {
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
    });
  const makeWithAi = () =>
    guard(() =>
      // Skills in Create (DASH-270): the Dash team plans one with you.
      window.dispatchEvent(
        new CustomEvent("dash:open-workspace", {
          detail: {
            key: "role:dashlead",
            making: { kind: "skill", from: "skills" },
            way: "ai",
          },
        }),
      ),
    );

  const saveSkill = async (draft, base) => {
    const api = skillsApi();
    if (!api) return { problems: ["Skills aren't available here."] };
    const r = await api.save({
      name: draft.name,
      description: draft.description,
      body: draft.body,
      version: (base && base.version) || "1",
      needs: (base && base.needs) || [],
    });
    if (r && r.skill) {
      setDirty(false);
      setMode(null);
      setStatus(null);
      await reload(r.skill.name);
    }
    return r;
  };

  const setTeam = async (skill, workspaceId, add) => {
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
    reload(skill.name);
  };

  // Take it off one bot's own skills (the bot keeps everything else).
  const removeFromBot = async (skill, botId) => {
    const b = botsApi();
    const bot = bots.find((x) => x.id === botId);
    if (!b || !bot) return;
    await b.save({
      ...bot,
      skills: (bot.skills || []).filter((n) => n !== skill.name),
    });
    reload(skill.name);
  };

  const openBot = (workspaceId, botId) => {
    const ws = (workspaces || []).find(
      (w) => String(w.id) === String(workspaceId),
    );
    if (ws) guard(() => onOpenBotInBotsView(ws, botId));
  };

  const confirmDelete = async () => {
    const api = skillsApi();
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!api || !target) return;
    const r = await api.remove(target.name, { detach: true });
    if (r && r.removed) {
      setDirty(false);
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
  const closeFlow = () => {
    setMode(null);
    setExtract(null);
  };

  const flow =
    mode === "suggest" ? (
      // A fresh read each time it's opened; acting on one updates the line.
      <SkillSuggestions key={suggestNonce} onCount={loadSuggestions} />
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
          closeFlow();
          reload(r.skill.name);
        }}
        onCancel={closeFlow}
      />
    ) : null;

  let detail;
  if (flow) {
    detail = (
      <div className="flex flex-col gap-3">
        <SubHeading as="h2" title={FLOW_TITLES[mode]} padding={false} />
        {flow}
      </div>
    );
  } else if (mode === "new") {
    detail = (
      <SkillDetail
        key="new"
        isNew
        inline
        skill={EMPTY}
        workspaces={workspaces}
        onSave={(d) => saveSkill(d, null)}
        onCancelNew={() => setMode(null)}
        onDirtyChange={setDirty}
        controlRef={detailControl}
      />
    );
  } else if (current) {
    detail = (
      <SkillDetail
        key={current.name}
        inline
        skill={current}
        workspaces={workspaces}
        onSave={(d) => saveSkill(d, current)}
        onDelete={setDeleteTarget}
        onSetTeam={(ws, add) => setTeam(current, ws, add)}
        onRemoveFromBot={(id) => removeFromBot(current, id)}
        onOpenBot={onOpenBotInBotsView ? openBot : null}
        onDirtyChange={(d) => {
          setDirty(d);
          // Edits pin it: a search then can't swap it for another skill.
          if (d && selected !== current.name) setSelected(current.name);
        }}
        controlRef={detailControl}
      />
    );
  } else {
    detail = (
      <span className={`block text-sm ${muted}`}>
        {skills.length
          ? "No skills match."
          : "A skill is instructions for one kind of work that bots load only when they need it."}
      </span>
    );
  }

  const inUse = deleteTarget
    ? (deleteTarget.usedBy || []).length + (deleteTarget.teams || []).length
    : 0;

  const list = (
    <div
      className="flex flex-col gap-2 min-w-0"
      data-testid="skills-page-list-pane"
    >
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search skills"
      />
      {suggestCount || suggestAdded ? (
        <div data-testid="skill-suggestions-banner">
          <AlertBanner variant="info" quiet showIcon={false} animate={false}>
            <span className="flex flex-row items-center gap-2">
              <span className="flex-1 text-xs">
                {!suggestCount
                  ? "See whether the skills you made for repeat fixes helped."
                  : suggestCount === 1
                    ? "A bot keeps needing the same fix. Make it a skill?"
                    : `${suggestCount} bots keep needing the same fix. Make it a skill?`}
              </span>
              <Button3
                title="Review"
                size="sm"
                onClick={() =>
                  guard(() => {
                    setSuggestNonce((n) => n + 1);
                    setMode("suggest");
                  })
                }
              />
            </span>
          </AlertBanner>
        </div>
      ) : null}
      {status ? (
        <span role="status">
          <Caption>{status}</Caption>
        </span>
      ) : null}
      {groups.map((g) => (
        <div
          key={g.key}
          className="flex flex-col"
          data-testid="skill-group-items"
        >
          <div className="flex flex-row items-center justify-between gap-2 px-2 pt-2 pb-1">
            <div data-testid="skill-group" className="min-w-0 truncate">
              <SectionLabel text={g.label} />
            </div>
            <Caption>{g.items.length}</Caption>
          </div>
          {g.items.map((s) => {
            const tag = skillRowTag(s);
            return (
              <ListRow
                key={`${s.source}-${s.name}`}
                size="sm"
                leading={<SkillIcon />}
                title={
                  // One line of the mono name, 22px as the board's rows.
                  <span
                    data-name
                    className="block font-mono truncate"
                    style={{ lineHeight: "22px" }}
                  >
                    {s.name}
                  </span>
                }
                ariaLabel={tag.text ? `${s.name}: ${tag.text}` : s.name}
                selected={!mode && !!current && s.name === current.name}
                onClick={() =>
                  guard(() => {
                    setMode(null);
                    setSelected(s.name);
                  })
                }
                control={
                  tag.text ? (
                    <span data-testid="skill-row-tag">
                      {tag.fix ? (
                        <StatusBadge dot={false} size="xs" state="warning">
                          {tag.text}
                        </StatusBadge>
                      ) : (
                        <Caption>{tag.text}</Caption>
                      )}
                    </span>
                  ) : null
                }
              />
            );
          })}
        </div>
      ))}
      {!shown.length && skills.length ? (
        <Caption>No skills match.</Caption>
      ) : null}
    </div>
  );

  return (
    <BoardPage
      testId="skills-page"
      modals={
        <>
          {deleteTarget ? (
            <ConfirmationModal
              isOpen
              setIsOpen={() => setDeleteTarget(null)}
              title={`Delete "${deleteTarget.name}"?`}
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
          ) : null}
          {pendingLeave ? (
            <ConfirmationModal
              isOpen
              setIsOpen={() => setPendingLeave(null)}
              title="Discard unsaved changes?"
              message="Your changes to this skill haven't been saved."
              confirmLabel="Discard"
              variant="danger"
              onConfirm={discardAndLeave}
              onCancel={() => setPendingLeave(null)}
            />
          ) : null}
        </>
      }
    >
      {/* The board's page: its heading row scrolls with it, 24px in from
          each side (the page's own padding is 28px). */}
      <div
        className="flex flex-row items-center justify-between gap-2 min-w-0"
        style={{ margin: "0 -4px", paddingTop: 20 }}
      >
        <div className="flex-1 min-w-0">
          <SubHeading as="h1" title="Skills" padding={false} />
        </div>
        <NewSkillMenu
          items={[
            { label: "Write one", onClick: () => openMode("new") },
            { label: "Make with AI", onClick: makeWithAi },
            { label: "From a bot…", onClick: () => openMode("frombot") },
            { label: "Import folder…", onClick: importFolder },
            { label: "Find shared text", onClick: () => openMode("shared") },
          ]}
        />
      </div>
      {/* Then two columns: the 272px list, and the open skill beside a
          thin line. The page scrolls as one and ends at its last row. */}
      <div
        className="grid gap-6 min-w-0"
        style={{
          gridTemplateColumns: "272px minmax(0, 1fr)",
          margin: "2px -4px -20px",
        }}
      >
        {list}
        <section
          aria-label="Skill"
          data-testid="skill-detail-pane"
          className={`min-w-0 border-l pl-6 ${hairline}`}
          // Stays in view while a long list scrolls (John, 2026-12-20).
          style={DETAIL_IN_VIEW}
        >
          {detail}
        </section>
      </div>
    </BoardPage>
  );
};

export default SkillsPage;
