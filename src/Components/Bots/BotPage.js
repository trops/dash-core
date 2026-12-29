import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionMenu,
  Button,
  Button2,
  Button3,
  ButtonIcon3,
  ChatAvatar,
  ConfirmationModal,
  PageHead,
  SearchInput,
  SettingsModal,
  Sidebar,
  StatusBadge,
  ThemeContext,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { BotCharacter } from "./BotCharacter";
import { AppContext } from "../../Context/App/AppContext";
import { ComponentManager } from "../../ComponentManager";
import { BotDetail } from "../Settings/details/BotDetail";
import { AuditLogView } from "../AppPages/AuditLogView";
import { approvalText, avatarFamily, initialsOf } from "../AppPages/botSummary";
import { ApprovalPreview } from "./ApprovalPreview";
import { BotRunHistory } from "./BotRunHistory";
import { SpendPage } from "./SettingsPages/SpendPage";
import { botCopy } from "./botCopy";
import { LeadActivity } from "./McpTasksPanel";
import { botStatus } from "./botConversation";
import { useBotContacts } from "./useBotContacts";
import { useBotRun } from "./BotRunControls";
import {
  UsedInPage,
  savingNote,
  teamsLine,
  useTeamFacts,
  usedIn,
  workflowNames,
} from "./SettingsPages/UsedInPage";
import {
  WATCH_PAGES,
  changesText,
  initialPage,
  pageContext,
  pageGroups,
  pageKeys,
  pageText,
  tabOfPage,
} from "./SettingsPages/pages";

import { isHelper, isOnTeam } from "./teamUtils";
import { HelperIcon } from "./Workflow/WorkflowParts";
import { prettyServer } from "../Settings/details/botDetailOptions";

/**
 * BotPage — everything about one bot in one window (DASH-287, the Bot
 * settings mockup; dash-react's `Screens/Bot settings`): a SettingsModal
 * surface with the bot in its title bar (status, Run now / Pause / Stop),
 * a menu of pages in groups (Watch: Activity, Spending, Used in, Log; The
 * bot: SOUL.md, Skills, Tools and permissions, Commands, Model, Setup and
 * teardown, Its own settings; no When it runs for any bot — John,
 * 2026-12-17, DASH-338), one page at a time, and a
 * footer with its unsaved changes, Discard and Save. "Delete bot…" is at
 * the foot of the menu. A bot on two or more teams says so in its title
 * ("On 2 teams: …") and, with unsaved changes, in the footer ("Saving
 * changes <bot> on 2 teams: …"; DASH-338 mark 25).
 *
 * The bot's form (BotDetail) stays mounted while pages switch, so edits on
 * one page wait for Save with edits on another. BotPageModal shows it in a
 * modal; every host (Manage › Bots, the Bots view) opens that modal.
 *
 * @param {string} botId
 * @param {string} [initialTab]  a page key, or an old tab name ("activity"
 *   | "log" | "spending" | "settings"); anything else opens Activity
 * @param {string} [focus]  a field to open on (DASH-115): "commands",
 *   "folders", "tools" or "providers"
 * @param {object[]} [workspaces]  dashboards (team names, event picker)
 * @param {(workspace, botId) => void} [onOpenInBotsView]
 * @param {() => void} [onClose]  the window's ✕ (asks first with unsaved
 *   changes)
 * @param {(botId) => void} [onDeleted]
 * @param {() => void} [onChanged]  after Turn on / Pause / Save
 * @param {(dirty: boolean) => void} [onDirtyChange]
 * @param {(tab: string) => void} [onTabChange]  the old tab name of the page
 *   now showing
 * @param {(section: string) => void} [onOpenSettings]  an error's next step
 * @param {(botId, tab) => void} [onOpenBot]  another bot's window
 * @param {React.ReactNode} [actions]  more title bar buttons (the Bots
 *   view's ⋯)
 * @param {React.ReactNode} [below]  shown at the top of the page (that
 *   menu's row)
 */
export const BOT_PAGE_TABS = [
  { value: "activity", label: "Activity" },
  { value: "log", label: "Log" },
  { value: "spending", label: "Spending" },
  { value: "settings", label: "Settings" },
];

const EMPTY = [];
const getWidgetConfig = (name) =>
  (name && ComponentManager.config(name)) || null;
const GUTTER = { scrollbarGutter: "stable" };
// Its initials, for its avatar (botSummary; exported here as before).
export { initialsOf };
const NO_STATUS = { changes: 0, canSave: false, saving: false, error: null };

/**
 * A Dash team role that isn't in `list()` (it's the app's, listDashTeam):
 * read when the window is for one (DASH-297: every bot on Settings › Bots,
 * the Dash team's included, opens this window). Again when the bots change.
 */
function useDashTeamBot(botId, look, version) {
  // { id, bot }: what the last lookup for `id` found (bot null: none).
  const [found, setFound] = useState(null);
  const b = typeof window !== "undefined" && window.mainApi?.bots;
  const can = !!(look && b && b.listDashTeam);
  useEffect(() => {
    let alive = true;
    if (!can) return undefined;
    Promise.resolve(b.listDashTeam())
      .then((team) => {
        if (!alive) return;
        const bot = (Array.isArray(team) ? team : []).find(
          (x) => x && x.id === botId,
        );
        setFound({ id: botId, bot: bot || null });
      })
      .catch(() => alive && setFound({ id: botId, bot: null }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botId, can, version]);
  const mine = found && found.id === botId ? found : null;
  return {
    bot: can && mine ? mine.bot : null,
    // Still asking: not "no longer exists" yet.
    pending: can && !mine,
  };
}

/** Its character, or a helper's icon. */
const BotFace = ({ bot, children }) =>
  isHelper(bot) ? (
    <HelperIcon bot={bot} size={36} />
  ) : (
    <BotCharacter bot={bot} size={40}>
      {children}
    </BotCharacter>
  );

/** A helper's status: no AI, its connection, the workflow it helps in. */
const helperLine = (bot, row) => {
  const uses = (bot.mcpServers || []).map(prettyServer).join(", ");
  return [
    "No AI",
    uses ? `uses ${uses}` : null,
    row && row.step ? `helps in ${row.workflow}` : "not in a workflow",
  ];
};

export const BotPage = ({
  botId,
  initialTab = "activity",
  focus = null,
  workspaces = EMPTY,
  onOpenInBotsView = null,
  onClose = null,
  onDeleted = null,
  onChanged = null,
  onDirtyChange = null,
  onTabChange = null,
  onOpenSettings = null,
  onOpenBot = null,
  actions = null,
  // More ⋯ menu items from the host: [{ label, icon?, onClick }].
  menuItems = null,
  below = null,
}) => {
  const t = useDashTokens();
  const { themeVariant } = useContext(ThemeContext) || {};
  const statusTokens = useStatusTokens();
  const appContext = useContext(AppContext) || {};
  const c = useBotContacts();
  const bots = c.bots || EMPTY;
  const listed = bots.find((b) => b.id === botId) || null;
  const teamRole = useDashTeamBot(botId, !listed && !c.loading, bots);
  const bot = listed || teamRole.bot;
  const loading = c.loading || (!bot && teamRole.pending);
  // A Dash team role: Dash hands it work, and it can't be deleted.
  const isTeamRole = !!bot && bot.system === "dash-team";
  const ws =
    !bot || bot.workspaceId === null || bot.workspaceId === undefined
      ? null
      : workspaces.find((w) => String(w.id) === String(bot.workspaceId)) ||
        null;
  // A bot whose dashboard is gone is on no dashboard (no conversation).
  // Without the dashboards passed in, its workspaceId is all there is.
  const hasDashboard = workspaces.length
    ? !!ws
    : !!bot &&
      bot.workspaceId !== null &&
      bot.workspaceId !== undefined &&
      bot.workspaceId !== "";
  // Every team it's on, with its place there (Used in, DASH-338).
  const teamFacts = useTeamFacts(bot);
  const teamRows = usedIn(bot, bots, workspaces, workflowNames(teamFacts));
  const teamNames = teamRows.map((r) => r.team);
  const ctx = pageContext(bot, { hasDashboard });
  const [page, setPageState] = useState(() =>
    initialPage(initialTab, focus, ctx),
  );
  const [query, setQuery] = useState("");
  // The form's unsaved changes and save state (BotDetail's onStatus).
  const [form, setForm] = useState(NO_STATUS);
  const formRef = useRef(null);
  // "close" waiting on "Discard unsaved changes?".
  const [leaveTo, setLeaveTo] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Remounts the form to drop unsaved edits.
  const [formKey, setFormKey] = useState(0);
  const logBotIds = useMemo(() => [botId], [botId]);
  const run = useBotRun(bot, c, onChanged);
  const { runStatus, setRunStatus, runFix, setRunFix } = run;
  const dirty = form.changes > 0;
  useEffect(() => {
    if (onDirtyChange) onDirtyChange(dirty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);
  // A page this bot no longer has (it became a lead…) falls back.
  const keys = pageKeys(ctx);
  const shown = keys.includes(page) ? page : "activity";
  // Deleted elsewhere mid-edit: its unsaved edits went with it.
  const gone = !bot && !loading;
  useEffect(() => {
    if (gone && dirty) setForm(NO_STATUS);
  }, [gone, dirty]);

  if (!bot) {
    return (
      <SettingsModal inline>
        <SettingsModal.Title
          title={loading ? "Loading…" : "This bot no longer exists."}
          onClose={onClose}
          closable={!!onClose}
        />
        <div
          className={`p-6 text-sm ${t.muted}`}
          data-testid="bot-page-missing"
        >
          {loading ? "Loading…" : "This bot no longer exists."}
        </div>
      </SettingsModal>
    );
  }

  const setPage = (next) => {
    setPageState(next);
    if (onTabChange) onTabChange(tabOfPage(next));
  };
  const approvals = (c.approvals || EMPTY).filter(
    (a) => a && a.request && a.request.botId === bot.id,
  );
  const running = (c.running || EMPTY).map((r) => (r && r.id) || r);
  const { isPaused, isOver } = run;
  const { isLead } = ctx;
  // Turn on / Pause, for this bot only: the Workflow's are the whole
  // team's. Dash's own roles have theirs on the Dash team's page.
  const canPause = run.canPause && !isTeamRole;
  const status = isOver
    ? "Over budget"
    : botStatus({
        botId: bot.id,
        running,
        paused: { bots: isPaused ? [bot.id] : [] },
        approvals,
        lastRun: (c.lastRuns || {})[bot.id] || null,
      });
  const nameOf = (id) => {
    const b = bots.find((x) => x.id === id);
    return b ? b.name : id;
  };
  // A team member is talked to through its lead (frame 15).
  const teamLead =
    !isLead && hasDashboard
      ? bots.find((b) => b.role === "lead" && isOnTeam(b, bot.workspaceId)) ||
        null
      : null;
  const isDashLead = isTeamRole && bot.role === "dashlead";
  const manyTeams = teamsLine(teamNames);
  const talkLine = isTeamRole
    ? isDashLead
      ? "you talk to it in its conversation"
      : "you talk to it through the Dash Lead"
    : isLead
      ? "you talk to it in its conversation"
      : manyTeams
        ? "you talk to it through each team's lead"
        : !hasDashboard
          ? null // no conversation until it's on a team (DASH-341)
          : teamLead
            ? `you talk to it through ${teamLead.name}`
            : "its dashboard has no lead yet";
  // The board's title status (DASH-338): its place ("Step 3 of Fix DASH
  // bugs", a lead's "Lead of <team>"), then how you talk to it. Its state
  // is first (Paused, Running, Failed…); an idle bot you can pause is "On",
  // the word that goes with its Pause (John, 2026-12-27).
  const oneRow = teamRows.length === 1 ? teamRows[0] : null;
  const place = isTeamRole
    ? "Dash team"
    : manyTeams
      ? manyTeams
      : isLead
        ? `Lead of ${ws ? ws.name : "its dashboard"}`
        : ws && oneRow && oneRow.step
          ? `Step ${oneRow.step} of ${oneRow.workflow}`
          : ws
            ? ws.name
            : "No dashboard";
  const helps = isHelper(bot);
  const statusLine = [
    status === "Idle" ? (canPause ? "On" : null) : status,
    ...(helps ? helperLine(bot, oneRow) : [place, isLead ? null : talkLine]),
    bot.installedFrom
      ? `From ${bot.installedFrom.package} v${bot.installedFrom.version}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  function close() {
    if (dirty) {
      setLeaveTo("close");
      return;
    }
    if (onClose) onClose();
  }
  function discard() {
    setForm(NO_STATUS);
    setFormKey((k) => k + 1);
  }
  function discardAndLeave() {
    const next = leaveTo;
    setLeaveTo(null);
    discard();
    if (next === "close" && onClose) onClose();
  }

  async function save(definition) {
    const b = window.mainApi && window.mainApi.bots;
    const saved = await b.save(definition);
    if (onChanged) onChanged();
    return saved;
  }

  async function deleteBot() {
    setConfirmDelete(false);
    const b = window.mainApi && window.mainApi.bots;
    if (!b || !b.delete) return;
    try {
      await b.delete(bot.id);
    } catch (err) {
      const why = ((err && err.message) || "try again").replace(/\.+$/, "");
      setRunStatus(`Couldn't delete ${bot.name || "the bot"}: ${why}.`);
      return;
    }
    if (onDeleted) onDeleted(bot.id);
  }

  // The board's page head: the title and What this is (DASH-338).
  const [title, what] = pageText(shown, bot.name);
  const watch = {
    activity:
      isLead && hasDashboard ? (
        <LeadActivity
          lead={bot}
          bots={bots}
          approvals={c.approvals || EMPTY}
          nameOf={nameOf}
          onApprove={(id, allow) => c.approve(id, { allow })}
          // Team tasks are on Dashboard settings › Team (John,
          // 2026-12-17, DASH-338).
          onOpenTaskSettings={() => {
            window.dispatchEvent(
              new CustomEvent("dash:open-page", {
                detail: { page: "dashboard-settings", tab: "team" },
              }),
            );
            if (onClose) close();
          }}
          onOpenSettings={onOpenSettings}
          onChangeModel={() => setPage("model")}
        />
      ) : (
        <BotRunHistory
          variant="cards"
          bot={bot}
          isLead={isLead}
          nameOf={nameOf}
          onOpenSettings={onOpenSettings}
          onChangeModel={() => setPage("model")}
        />
      ),
    log: (
      <div className="flex flex-col flex-1 min-h-0">
        <AuditLogView bots={bots} botIds={logBotIds} hideBotFilter />
      </div>
    ),
    spend: <SpendPage bot={bot} />,
    used: (
      <UsedInPage
        bot={bot}
        rows={teamRows}
        facts={teamFacts}
        onOpenInBotsView={onOpenInBotsView}
      />
    ),
  }[shown];
  // The board's ⋯ (DASH-338): the host's items — the Workflow screen's
  // Move up, Remove step, Remove from team, Show on dashboard, Publish bot…
  // (and its kept Move down / Turn off lead) — as a dash-react ActionMenu.
  const moreItems = (menuItems || []).filter(Boolean).map((m, i) => ({
    key: m.key || `${i}:${m.label}`,
    label: m.label,
    icon: m.icon,
    danger: m.danger,
    disabled: m.disabled,
    onSelect: m.onSelect || m.onClick,
  }));
  // ⧉ Duplicate (the board): Add bot with a copy of this bot, on its
  // dashboard. Not a lead or a Dash team role (one per team / built in).
  const canCopy = !isTeamRole && !isLead;
  function duplicate() {
    const { initial, note } = botCopy(bot, {
      workspaceId: ws ? ws.id : null,
      dashboardName: ws ? ws.name : "",
      fromDashboardName: ws ? ws.name : "",
    });
    window.dispatchEvent(
      new CustomEvent("dash:new-bot", {
        detail: { workspaceId: ws ? ws.id : null, initial, note },
      }),
    );
    if (onClose) close();
  }
  const groups = pageGroups(ctx, query);
  const footNote = form.error ? (
    <span className={statusTokens.error.text} role="alert">
      {form.error}
    </span>
  ) : dirty && savingNote(bot.name, teamNames) ? (
    // 25: the change applies on every team it's on.
    <span data-testid="bot-page-many-teams">
      <StatusBadge dot={false} state="warning">
        {savingNote(bot.name, teamNames)}
      </StatusBadge>
    </span>
  ) : form.justSaved ? (
    "Saved. Changes apply from its next run."
  ) : form.testNote ? (
    <span data-testid="bot-test-note">{form.testNote}</span>
  ) : (
    "Changes apply from the next job. Its jobs are the proof: see Activity."
  );

  return (
    <div className="flex flex-col h-full w-full min-h-0" data-testid="bot-page">
      <SettingsModal inline>
        <SettingsModal.Title
          padding="px-5 py-4"
          closeIconSize="h-[13px] w-[13px]"
          avatar={
            <BotFace bot={bot}>
              <ChatAvatar size="lg" color={avatarFamily(bot)}>
                {initialsOf(bot.name)}
              </ChatAvatar>
            </BotFace>
          }
          title={bot.name || "Untitled bot"}
          status={<span data-testid="bot-page-status">{statusLine}</span>}
          actions={
            <>
              {/* Kept, with no spot on the board: the host's actions and
                  Open conversation. First, so the board's ⧉ Duplicate and
                  ⋯ keep its places at the right. No Run now / Stop here
                  (John, 2026-12-16): running is on the Workflow and the
                  lead (DASH-338). */}
              {actions}
              {/* No Open conversation (John, 2026-12-19, DASH-340): the
                  lead's icon in the right sidebar opens its conversation,
                  and a bot on no dashboard has none (DASH-341). */}
              {/* Back (John, 2026-12-27): nothing else turned on one paused
                  bot of a team. It saves at once, like Spending. */}
              {canPause ? (
                <Button2
                  title={isPaused ? "Turn on" : "Pause"}
                  onClick={run.togglePause}
                />
              ) : null}
              {canCopy ? (
                <ButtonIcon3
                  icon="clone"
                  variant="outline"
                  ariaLabel="Duplicate"
                  tooltip="Duplicate"
                  onClick={duplicate}
                />
              ) : null}
              {/* One action is its own button, not a menu of one (John
                  2026-12-25: a lead's Turn off lead). */}
              {moreItems.length === 1 ? (
                <Button2
                  title={moreItems[0].label}
                  size="sm"
                  disabled={!!moreItems[0].disabled}
                  onClick={moreItems[0].onSelect}
                />
              ) : moreItems.length ? (
                <ActionMenu
                  variant="outline"
                  label="More actions"
                  items={moreItems}
                />
              ) : null}
            </>
          }
          onClose={onClose ? close : null}
          closable={!!onClose}
        />
        <Sidebar width="w-[260px]">
          <Sidebar.Header className="pb-0">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Find a setting, e.g. shell"
              ariaLabel="Find a setting"
            />
          </Sidebar.Header>
          <Sidebar.Content className="px-3">
            {groups.map((g) => (
              <Sidebar.Group key={g.label} label={g.label}>
                {/* The board's 2px between items (the group's own gap is
                    4px). */}
                <div className="flex flex-col gap-0.5">
                  {g.items.map((p) => (
                    <Sidebar.Item
                      key={p.key}
                      active={p.key === shown}
                      onClick={() => setPage(p.key)}
                    >
                      {p.label}
                    </Sidebar.Item>
                  ))}
                </div>
              </Sidebar.Group>
            ))}
            {groups.length === 0 ? (
              <span className={`block px-3 py-2 text-sm ${t.muted}`}>
                No setting matches.
              </span>
            ) : null}
          </Sidebar.Content>
          {/* The Dash team's roles can't be deleted (pause one instead),
              nor can a lead: every dashboard has its lead (DASH-340, 28). */}
          {isTeamRole || isLead ? null : (
            <Sidebar.Footer border={false} className="px-3 pb-3">
              <Sidebar.Item danger onClick={() => setConfirmDelete(true)}>
                Delete bot…
              </Sidebar.Item>
            </Sidebar.Footer>
          )}
        </Sidebar>
        {/* The page scrolls here, its gutter kept so nothing shifts when
            a page gets long; the Log scrolls itself (no scroll inside a
            scroll). */}
        <SettingsModal.Body padding="p-0" scrollable={false}>
          <div
            className={`h-full min-h-0 px-6 py-5 ${shown === "log" ? "flex flex-col overflow-hidden" : `overflow-y-auto scrollbar scrollbar-thin scrollbar-track-transparent ${themeVariant === "light" ? "scrollbar-thumb-gray-300" : "scrollbar-thumb-gray-700"}`}`}
            style={GUTTER}
            data-testid="bot-page-body"
          >
            <div
              className={`flex flex-col gap-3 ${shown === "log" ? "flex-1 min-h-0" : ""}`}
              data-testid={`bot-page-${shown}`}
            >
              {below}
              {runStatus ? (
                <span
                  className={`text-sm ${t.muted}`}
                  data-testid="bot-page-run-status"
                >
                  {runStatus}
                  {runFix ? (
                    <>
                      {" "}
                      <Button3
                        title="Finish setup ›"
                        size="xs"
                        testId="bot-page-run-fix"
                        onClick={() => {
                          const id = runFix.botId;
                          setRunFix(null);
                          setRunStatus(null);
                          if (String(id) === String(bot.id))
                            setPage(keys.includes("job") ? "job" : "soul");
                          else if (onOpenBot) onOpenBot(id, "settings");
                          else
                            window.dispatchEvent(
                              new CustomEvent("dash:open-bot", {
                                detail: { botId: id, tab: "settings" },
                              }),
                            );
                        }}
                      />
                    </>
                  ) : null}
                </span>
              ) : null}
              {approvals.map((a) => (
                <div
                  key={a.id}
                  className={`flex flex-col gap-2 rounded-lg border px-4 py-3 ${statusTokens.warning.bg} ${statusTokens.warning.border}`}
                >
                  <div className="flex flex-row flex-wrap items-center justify-between gap-3">
                    <span className={`text-sm ${statusTokens.warning.text}`}>
                      {approvalText(a)}
                    </span>
                    <span className="flex flex-row gap-2">
                      <Button
                        title="Allow"
                        size="sm"
                        onClick={() => c.approve(a.id, { allow: true })}
                      />
                      <Button3
                        title="Deny"
                        size="sm"
                        onClick={() => c.approve(a.id, { allow: false })}
                      />
                    </span>
                  </div>
                  <ApprovalPreview request={a.request} />
                </div>
              ))}
              <PageHead
                key={shown}
                title={title}
                what={what}
                testId="bot-page-head"
              />
              {WATCH_PAGES.includes(shown) ? (
                <div
                  className={`${t.text} ${shown === "log" ? "flex flex-col flex-1 min-h-0" : ""}`}
                >
                  {watch}
                </div>
              ) : null}
              {/* Mounted on every page, so edits wait for Save across pages;
                a Watch page shows none of it. */}
              <BotDetail
                key={`${bot.id}-${formKey}`}
                bot={bot}
                page={shown}
                formRef={formRef}
                onStatus={setForm}
                providers={appContext.providers || {}}
                workspaces={workspaces}
                getWidgetConfig={getWidgetConfig}
                bots={bots}
                onSave={save}
                focus={focus}
              />
            </div>
          </div>
        </SettingsModal.Body>
        <SettingsModal.Footer note={footNote}>
          <span
            className={`text-sm ${dirty ? t.text : t.muted}`}
            data-testid="bot-page-changes"
          >
            {changesText(form.changes)}
          </span>
          <Button2
            title="Discard"
            disabled={!dirty || form.saving}
            onClick={discard}
          />
          <Button
            title={form.saving ? "Saving…" : "Save"}
            disabled={!form.canSave}
            onClick={() => formRef.current && formRef.current.save()}
          />
        </SettingsModal.Footer>
      </SettingsModal>

      {/* Mounted only while asking: a dialog's layer is placed when it
          mounts, and one mounted with the window would sit beneath it. */}
      {leaveTo ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setLeaveTo(null)}
          title="Discard unsaved changes?"
          message={`Your changes to ${bot.name || "this bot"} haven't been saved.`}
          confirmLabel="Discard"
          variant="danger"
          onConfirm={discardAndLeave}
          onCancel={() => setLeaveTo(null)}
        />
      ) : null}
      {confirmDelete ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setConfirmDelete(false)}
          title="Delete bot?"
          message="This removes the bot, its run history, and its working directory."
          confirmLabel="Delete"
          variant="danger"
          onConfirm={deleteBot}
          onCancel={() => setConfirmDelete(false)}
        />
      ) : null}
    </div>
  );
};

export default BotPage;
