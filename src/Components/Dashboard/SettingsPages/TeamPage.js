import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  ButtonIcon3,
  ConfirmationModal,
  Caption,
  Card,
  ChatAvatar,
  EmptyState,
  FontAwesomeIcon,
  InputText,
  ListRow,
  SegmentedControl,
  SelectableCard,
  StatusBadge,
  Toast,
  useStatusTokens,
} from "@trops/dash-react";
import { useTeamBots } from "../../Bots/useTeamBots";
import { useTeamSetup } from "../../Bots/useTeamSetup";
import { lastSetupCheck, rememberSetupCheck } from "../../Bots/teamSetupStore";
import { BotPageModal } from "../../Bots/BotPageModal";
import { TeamSettingsPanel } from "../../Bots/TeamSettingsForm";
import { STOP_ROWS } from "../../Bots/TeamSetupParts";
import { TeamSkills } from "../../Bots/TeamSkills";
import { initialsOf } from "../../Bots/TeamStrip";
import { useSpending } from "../../Bots/useSpending";
import { money } from "../../Bots/spendingText";
import { useTeamActions } from "../../Bots/Workflow/useTeamActions";
import {
  lineBots,
  lineSteps,
  storedFirst,
} from "../../Bots/Workflow/workflowModel";
import { useConfigTokens } from "../ConfigListRow";
import { AddBotsWindow } from "./AddBotsWindow";
import { SharedValueForm, kindLabel } from "./SharedValueForm";
import { noteSetupChanged } from "../../Bots/teamSetupStore";

/**
 * TeamPage — Dashboard settings › Team (DASH-334; screen map marks 16,
 * 52–56; app-navigation NAV-016 AC18). It replaces the Bots page, and
 * everything that page had is here: a bot opens its bot window over
 * Dashboard settings (DASH-323), Open workflow, Export team, Publish team…
 * and the team budget (TEAM-008). Top to bottom, each a card that shows in
 * every state:
 *
 *   Bots           Open workflow in its header (55); the team's bots as
 *                  profile tiles (where each works, and its status when
 *                  it isn't idle), each with a setup dot (56): green has
 *                  what it needs, amber needs something (why, on hover)
 *   Shared values  the team's declared settings (52): Work folder, Repos,
 *                  Base branch, Tracker… (bots.getTeamValues); + Add a
 *                  shared value, and each one's kind, Edit and Remove
 *                  (77–79, written as saved)
 *   Team skills    as the bot window's Skills page: tick, Always load,
 *                  + New skill (80)
 *   Budget         the limit and Day / Week / Month, then Each bot this
 *                  period (54, bots.spendingForPeriod)
 *   Export team · Publish team…
 *
 * Shared values and the budget wait for the window's Save (`saveRef`,
 * `onChangeCount`); team skills apply right away.
 *
 * @param {object} workspace  the dashboard
 * @param {object[]} [workspaces]  every dashboard (the bot window's Used in)
 * @param {() => void} [onOpenBotsView]  Open workflow
 * @param {{ current: object }} [saveRef]  set to { save() → ok, discard() }
 * @param {(n: number) => void} [onChangeCount]  unsaved changes here
 */

const EMPTY = [];
const PERIODS = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];
// "Stop and ask me before" is the Workflow's How it runs (TEAM-018).
const OMIT = STOP_ROWS.map((r) => r.name);

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/** Where a bot works: "Lead", "Step N" in the workflow, or not in it. */
export function botRoles(bots = [], workspace = null) {
  const steps = lineSteps(lineBots(bots, storedFirst(workspace)));
  const out = {};
  for (const b of bots) {
    if (!b) continue;
    const at = steps.findIndex((s) => s.k === "bot" && s.botId === b.id);
    out[b.id] =
      b.role === "lead"
        ? "Lead"
        : at >= 0
          ? `Step ${at + 1}`
          : "Not in the workflow";
  }
  return out;
}

/** Why a bot needs something, from its setup row (teamSetupStatus). */
export function setupReason(row) {
  if (!row) return null;
  const parts = [
    ...(row.missing || []).map((m) => `“${m.label || m.name}”`),
    ...(row.problems || []),
  ];
  return parts.length ? parts.join("; ") : null;
}

/** The lead first, then the others in the team's order. */
function teamOrder(lead, members) {
  return [...(lead ? [lead] : []), ...(members || [])];
}

/** A bot's face with its setup dot (56). */
const TileAvatar = ({ bot, needs }) => {
  const why = needs ? `Needs something: ${needs}` : "Has what it needs";
  return (
    <span className="relative inline-flex">
      <ChatAvatar className="h-12 w-12 rounded-full text-sm">
        {initialsOf(bot)}
      </ChatAvatar>
      <span
        role="img"
        aria-label={why}
        title={why}
        data-testid="bot-setup-dot"
        data-state={needs ? "warning" : "success"}
        className="absolute"
        style={{ right: -4, bottom: -4 }}
      >
        <StatusBadge compact state={needs ? "warning" : "success"} />
      </span>
    </span>
  );
};

/** The team's bots as profile tiles; a tile opens the bot's window. */
const BotsCard = ({
  bots,
  loading,
  roles,
  needsOf,
  statusOf,
  onOpen,
  onOpenBotsView,
  onAddBots,
}) => (
  <Card
    variant="outline"
    title="Bots"
    padding="px-4 py-3"
    testId="team-bots"
    actions={
      <div className="flex flex-row items-center gap-3">
        <Button3
          title="Open workflow"
          size="sm"
          disabled={!onOpenBotsView}
          onClick={() => onOpenBotsView && onOpenBotsView()}
        />
        <Button2 title="+ Add to team" size="sm" onClick={onAddBots} />
      </div>
    }
  >
    {bots.length ? (
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}
      >
        {bots.map((b) => {
          const needs = needsOf(b.id);
          // What the Bots page said: a bot that isn't idle says so
          // (Running, Paused, Needs approval…).
          const now = statusOf(b.id);
          return (
            <SelectableCard
              key={b.id}
              icon={<TileAvatar bot={b} needs={needs} />}
              label={b.name || "Untitled bot"}
              description={[
                roles[b.id] || null,
                now && now !== "Idle" ? now : null,
                needs ? "Needs something" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              onSelect={() => onOpen(b.id)}
            />
          );
        })}
      </div>
    ) : loading ? null : (
      <EmptyState
        icon={<FontAwesomeIcon icon="robot" className="h-8 w-8 opacity-50" />}
        title="No bots on this dashboard yet"
        description="+ Add to team adds one of your bots, or makes a new one."
      />
    )}
  </Card>
);

/** Typed dollars → a positive amount, null (no limit) or NaN (not money). */
function readAmount(text) {
  const typed = String(text || "")
    .trim()
    .replace(/^\$/, "");
  if (typed === "") return null;
  const n = Number(typed);
  return n > 0 ? n : NaN;
}

const shownAmount = (usd) =>
  usd === null || usd === undefined ? "" : `$${usd}`;

/**
 * What each bot of the team spent in a period (TEAM-008 AC5): from
 * bots.spendingForPeriod, read again when the period changes.
 */
function usePeriodSpend(workspaceId, period, summary) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const api = botsApi();
    setFailed(false);
    if (!api || !api.spendingForPeriod || workspaceId == null) {
      setData(null);
      setFailed(true);
      return undefined;
    }
    Promise.resolve(api.spendingForPeriod(workspaceId, period))
      .then((r) => alive && setData(r && Array.isArray(r.bots) ? r : null))
      .catch(() => {
        if (!alive) return;
        setData(null);
        setFailed(true);
      });
    return () => {
      alive = false;
    };
    // The summary changes after runs and budget changes: read again.
  }, [workspaceId, period, summary]);
  return { data, failed };
}

/** Budget (54): the limit, its period, and each bot this period. */
const BudgetCard = ({ workspaceId, bots, saveRef, onChange }) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const { summary, setBudget } = useSpending();
  const id = workspaceId == null ? null : String(workspaceId);
  const row = ((summary && summary.dashboards) || []).find((d) => d.id === id);
  const saved = {
    amount: row && row.budget > 0 ? row.budget : null,
    period: (row && row.period) || "month",
  };
  const [text, setText] = useState("");
  const [period, setPeriod] = useState("month");
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(null);
  // What's saved shows until it's changed here.
  useEffect(() => {
    if (touched) return;
    setText(shownAmount(saved.amount));
    setPeriod(saved.period);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.amount, saved.period, touched]);

  const amount = readAmount(text);
  const invalid = Number.isNaN(amount);
  const changed =
    touched &&
    (invalid ||
      amount !== saved.amount ||
      (amount !== null && period !== saved.period));
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  useEffect(() => {
    if (changeRef.current) changeRef.current(changed ? 1 : 0);
  }, [changed]);

  const discard = () => {
    setTouched(false);
    setError(null);
    setText(shownAmount(saved.amount));
    setPeriod(saved.period);
  };
  const save = async () => {
    if (!changed) return true;
    if (invalid) {
      setError("Enter an amount in dollars, like 5 or 12.50.");
      return false;
    }
    try {
      await setBudget(
        "workspace",
        id,
        amount === null ? null : { amount, period },
      );
      setTouched(false);
      setError(null);
      return true;
    } catch (e) {
      setError((e && e.message) || "The budget wasn't saved.");
      return false;
    }
  };
  if (saveRef) saveRef.current = { save, discard };

  const spend = usePeriodSpend(id, period, summary);
  // Without the period's numbers (an older Dash), a month is the summary's.
  const monthRows = ((summary && summary.bots) || []).filter(
    (b) => b.workspaceId === id,
  );
  const amountOf = (botId) => {
    if (spend.data) {
      const r = spend.data.bots.find((b) => b.id === botId);
      return r ? money(r.usd) : money(0);
    }
    if (period === "month" && spend.failed) {
      const r = monthRows.find((b) => b.id === botId);
      return money(r ? r.usd : 0);
    }
    return "—";
  };

  return (
    <Card
      variant="outline"
      title="Budget"
      padding="px-4 py-3"
      testId="team-budget"
    >
      <div className="flex flex-row flex-wrap items-center gap-3">
        <div className="w-24">
          <InputText
            ariaLabel="Team budget"
            value={text}
            placeholder="No limit"
            inputMode="decimal"
            onChange={(v) => {
              setTouched(true);
              setError(null);
              setText(v);
            }}
          />
        </div>
        <SegmentedControl
          size="compact"
          ariaLabel="Per"
          value={period}
          onChange={(v) => {
            setTouched(true);
            setPeriod(v);
          }}
          options={PERIODS}
        />
      </div>
      {invalid || error ? (
        <span
          className={`text-sm ${status.error.text}`}
          data-testid="team-budget-error"
        >
          {error || "Enter an amount in dollars, like 5 or 12.50."}
        </span>
      ) : null}
      <ListRow
        flush
        title="Each bot this period"
        expandLabel="Show each bot's spending"
        expanded={open}
        onToggle={setOpen}
        testId="team-budget-each"
        details={
          <div className="flex flex-col gap-1" data-testid="team-budget-bots">
            {bots.length ? (
              bots.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-row items-baseline justify-between gap-3 text-sm"
                >
                  <span className="truncate">{b.name || b.id}</span>
                  <Caption className="font-mono">{amountOf(b.id)}</Caption>
                </div>
              ))
            ) : (
              <span className={`text-sm ${muted}`}>No bots yet.</span>
            )}
          </div>
        }
      />
    </Card>
  );
};

const cleanPath = (p) =>
  String(p || "")
    .trim()
    .replace(/[\\/]+$/, "");

/**
 * The other teams' work folders (W1): [{ name, path }] for each other
 * dashboard whose team declares a folder setting with a value.
 */
export function useOtherFolders(workspaceId, workspaces) {
  const ids = (Array.isArray(workspaces) ? workspaces : [])
    .filter((w) => w && w.id != null && String(w.id) !== String(workspaceId))
    .map((w) => `${w.id}\u0000${w.name || ""}`)
    .join("|");
  const [found, setFound] = useState([]);
  useEffect(() => {
    let alive = true;
    const api = botsApi();
    if (!api || !api.getTeamValues || !ids) {
      setFound([]);
      return undefined;
    }
    const all = ids.split("|").map((x) => x.split("\u0000"));
    Promise.all(
      all.map(([id, name]) =>
        Promise.resolve(api.getTeamValues(id))
          .then((t) => {
            const declared =
              (t && Array.isArray(t.declared) && t.declared) || [];
            const values = (t && t.values) || {};
            return declared
              .filter(
                (d) => d && d.type === "folder" && cleanPath(values[d.name]),
              )
              .map((d) => ({ name, path: cleanPath(values[d.name]) }));
          })
          .catch(() => []),
      ),
    ).then((rows) => alive && setFound(rows.flat()));
    return () => {
      alive = false;
    };
  }, [workspaceId, ids]);
  return found;
}

/** "Probe also works in ~/Code/dash. …" (W1), or null. */
export function sharedFolderText(path, others = []) {
  const p = cleanPath(path);
  if (!p) return null;
  const names = [
    ...new Set(others.filter((o) => o.path === p).map((o) => o.name)),
  ];
  if (!names.length) return null;
  const who =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${who} also work${names.length === 1 ? "s" : ""} in ${p}. If both teams run a job at the same time, they can overwrite each other's changes.`;
}

export const TeamPage = ({
  workspace,
  workspaces = EMPTY,
  onOpenBotsView = null,
  saveRef = null,
  onChangeCount = null,
}) => {
  const workspaceId = workspace ? workspace.id : null;
  const team = useTeamBots(workspaceId);
  const { lead, members, loading } = team;
  const all = teamOrder(lead, members);
  const refresh = () => team.refresh && team.refresh();

  // The setup dots (56): the team's setup status, with what Check setup
  // finds; checked when the page opens unless this window already has.
  const setup = useTeamSetup(workspaceId, team.bots || all);
  useEffect(() => {
    const api = botsApi();
    if (workspaceId == null || !api || !api.checkSetup) return;
    if (lastSetupCheck(workspaceId)) return;
    let alive = true;
    Promise.resolve(api.checkSetup(workspaceId))
      .then((r) => alive && r && rememberSetupCheck(workspaceId, r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [workspaceId]);
  const needsOf = (botId) =>
    setupReason(
      (setup.bots || []).find((r) => String(r.botId) === String(botId)),
    );
  const roles = botRoles(team.bots || all, workspace);

  // The bot window (DASH-323), as a Workflow bot step opens it.
  const [botWin, setBotWin] = useState(null); // { botId, tab, seq }
  const seq = useRef(0);
  const openBot = (botId, tab = "settings") => {
    seq.current += 1;
    setBotWin({ botId, tab, seq: seq.current });
  };

  // What waits for the window's Save: Shared values and the budget.
  const sharedSave = useRef(null);
  const budgetSave = useRef(null);
  const [counts, setCounts] = useState({ shared: 0, budget: 0 });
  const setShared = useCallback(
    (n) => setCounts((c) => (c.shared === n ? c : { ...c, shared: n })),
    [],
  );
  const setBudgetCount = useCallback(
    (n) => setCounts((c) => (c.budget === n ? c : { ...c, budget: n })),
    [],
  );
  const total = counts.shared + counts.budget;
  const countRef = useRef(onChangeCount);
  countRef.current = onChangeCount;
  useEffect(() => {
    if (countRef.current) countRef.current(total);
  }, [total]);
  if (saveRef) {
    saveRef.current = {
      save: async () => {
        let ok = true;
        if (counts.shared && sharedSave.current)
          ok = (await sharedSave.current.save()) !== false && ok;
        if (counts.budget && budgetSave.current)
          ok = (await budgetSave.current.save()) !== false && ok;
        return ok;
      },
      discard: () => {
        if (sharedSave.current) sharedSave.current.discard();
        if (budgetSave.current) budgetSave.current.discard();
      },
    };
  }

  const [note, setNote] = useState(null); // { text, details? }
  const teamActions = useTeamActions({ workspace, refresh, setNote });
  const { muted } = useConfigTokens();

  // W1: another team working in the same folder (a warning, never a block).
  const otherFolders = useOtherFolders(workspaceId, workspaces);
  const folderNote = (setting, value) => {
    if (!setting || setting.type !== "folder") return null;
    const text = sharedFolderText(value, otherFolders);
    return text ? (
      <AlertBanner
        variant="warning"
        size="compact"
        quiet
        animate={false}
        message={text}
        testId="team-shared-folder-warning"
      />
    ) : null;
  };

  // Shared values the user defines (77–79): + Add a shared value, and each
  // one's Edit and Remove, written as they're saved (bots.setTeamValues).
  const [shared, setSharedTeam] = useState({ declared: [], usedBy: null });
  const [sharedForm, setSharedForm] = useState(null); // "add" | a name
  const [removing, setRemoving] = useState(null); // a setting
  const changeShared = async (change) => {
    const api = botsApi();
    if (!api || !api.setTeamValues)
      return "Changing team settings needs a newer Dash.";
    const r = await api.setTeamValues(workspaceId, change);
    if (r && r.errors && r.errors.length) return r.errors.join(" ");
    if (r && r.error) return r.error;
    noteSetupChanged(workspaceId);
    if (sharedSave.current && sharedSave.current.reload)
      await sharedSave.current.reload();
    return null;
  };
  const saveShared = async (declaration, { kindChanged, value } = {}) => {
    // The form's Value goes in with it; a new kind with none starts empty.
    const given = value !== undefined;
    const e = await changeShared({
      declare: [declaration],
      ...(given
        ? { values: { [declaration.name]: value } }
        : kindChanged
          ? { values: { [declaration.name]: null } }
          : {}),
    });
    if (!e) setSharedForm(null);
    return e;
  };
  const removeShared = async (s) => {
    setRemoving(null);
    const e = await changeShared({ remove: [s.name] });
    if (e) setNote({ text: e });
  };
  const usersOf = (s) => (shared.usedBy && s && shared.usedBy[s.name]) || EMPTY;
  const sharedTools = (s) => (
    <span className="flex flex-row items-center gap-1 flex-shrink-0">
      <Caption>{kindLabel(s.type)}</Caption>
      <ButtonIcon3
        icon="pen"
        size="sm"
        ariaLabel={`Edit ${s.label || s.name}`}
        onClick={() => setSharedForm(s.name)}
      />
      <ButtonIcon3
        icon="xmark"
        size="sm"
        ariaLabel={`Remove ${s.label || s.name}`}
        onClick={() => (usersOf(s).length ? setRemoving(s) : removeShared(s))}
      />
    </span>
  );
  const takenNames = shared.declared.map((s) => s.name);

  // + Add to team (mark 30): your bots move onto this team; a registry
  // bot's review, or a new bot, opens in Create for this dashboard.
  const [adding, setAdding] = useState(false);
  const addBots = async ({ bots = [], registry = null } = {}) => {
    setAdding(false);
    const api = botsApi();
    const failed = [];
    for (const c of bots) {
      try {
        await api.save({ id: c.id, workspaceId: String(workspaceId) });
      } catch (e) {
        failed.push(c.name);
      }
    }
    refresh();
    if (failed.length)
      setNote({ text: `Couldn't add ${failed.join(", ")} to the team.` });
    if (registry)
      teamActions.addBot({
        from: "team",
        registryRef: registry.ref,
        onMade: refresh,
      });
  };
  const makeBot = () => {
    setAdding(false);
    teamActions.addBot({ from: "team", onMade: refresh });
  };

  return (
    <div className="flex flex-col gap-4" data-testid="team-page">
      {/* What Export / Publish said (a saved file, an error). */}
      {note ? (
        <Toast className="w-full">
          <div className="flex items-center gap-2.5">
            <span className="flex-1 text-sm" data-testid="bots-team-note">
              {note.text}
              {note.details && note.details.length
                ? ` Not included: ${note.details.join(", ")}.`
                : ""}
            </span>
            <Button3 title="Close" size="sm" onClick={() => setNote(null)} />
          </div>
        </Toast>
      ) : null}
      <BotsCard
        bots={all}
        loading={loading}
        roles={roles}
        needsOf={needsOf}
        statusOf={(id) => (team.statusOf ? team.statusOf(id) : "Idle")}
        onOpen={(id) => openBot(id)}
        onOpenBotsView={onOpenBotsView}
        onAddBots={() => setAdding(true)}
      />
      <Card
        variant="outline"
        title="Shared values"
        padding="px-4 py-3"
        testId="team-shared"
        actions={
          <Button2
            size="sm"
            title="+ Add a shared value"
            disabled={workspaceId == null}
            onClick={() => setSharedForm("add")}
          />
        }
      >
        {workspaceId == null ? null : (
          <TeamSettingsPanel
            key={`shared-${workspaceId}`}
            workspaceId={workspaceId}
            omit={OMIT}
            bare
            hideSave
            ref={sharedSave}
            onChangeCount={setShared}
            fieldNote={folderNote}
            onTeam={setSharedTeam}
            fieldTools={sharedTools}
            editing={sharedForm && sharedForm !== "add" ? sharedForm : null}
            renderEditor={(s) => (
              <SharedValueForm
                initial={s}
                initialValue={shared.values ? shared.values[s.name] : undefined}
                taken={takenNames}
                onSave={saveShared}
                onCancel={() => setSharedForm(null)}
              />
            )}
            after={
              sharedForm === "add" ? (
                <SharedValueForm
                  taken={takenNames}
                  onSave={saveShared}
                  onCancel={() => setSharedForm(null)}
                />
              ) : null
            }
            empty={
              <span className={`text-sm ${muted}`}>
                No shared values yet. Add one for anything every bot on this
                team needs, like an email account or a folder. Bots use it by
                name, and when you publish the team, whoever installs it fills
                these in.
              </span>
            }
          />
        )}
      </Card>
      <TeamSkills
        workspaceId={workspaceId}
        card
        teamName={(workspace && workspace.name) || ""}
      />
      <BudgetCard
        workspaceId={workspaceId}
        bots={all}
        saveRef={budgetSave}
        onChange={setBudgetCount}
      />
      <div className="flex flex-row flex-wrap items-center gap-3">
        <Button2 title="Export team" onClick={teamActions.exportTeam} />
        <Button2
          title="Publish team…"
          onClick={() => teamActions.openPublish("team")}
        />
      </div>
      {teamActions.dialogs}
      {removing ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setRemoving(null)}
          title={`Remove ${removing.label || removing.name}?`}
          message={`${usersOf(removing).join(", ")} ${
            usersOf(removing).length === 1 ? "uses" : "use"
          } it as {${removing.name}}. ${
            usersOf(removing).length === 1 ? "It" : "They"
          } won't have it once it's removed.`}
          confirmLabel="Remove"
          variant="danger"
          onConfirm={() => removeShared(removing)}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
      <AddBotsWindow
        open={adding}
        workspace={workspace}
        workspaces={workspaces}
        onClose={() => setAdding(false)}
        onAdd={addBots}
        onMake={makeBot}
      />
      <BotPageModal
        request={botWin}
        onClose={() => {
          setBotWin(null);
          refresh();
        }}
        workspaces={workspaces}
        pageProps={{
          onChanged: refresh,
          onDeleted: refresh,
          onOpenBot: (id, tab) => openBot(id, tab),
        }}
      />
    </div>
  );
};

export default TeamPage;
