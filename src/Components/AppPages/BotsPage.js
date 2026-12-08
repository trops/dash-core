import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  ButtonIcon3,
  ChatAvatar,
  ConfirmationModal,
  ListRow,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  Switch,
} from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useSpending } from "../Bots/useSpending";
import { money } from "../Bots/spendingText";
import { useAllBots } from "./useAllBots";
import { DetailSection, ManageLayout } from "./ManageLayout";
import { LeadTag, TeamOverview } from "./TeamOverview";
import { DashTeamSettings } from "./DashTeamSettings";
import { TeamIcon } from "./TeamIcon";
import { StatusDot } from "./StatusDot";
import { avatarFamily, initialsOf } from "./botSummary";
import { botsTree, emptyTeamFor, teamKeyOf } from "./botsTree";
import { useProfiles } from "../../hooks/useProfiles";
import { SpendingView } from "./SpendingView";
import { AuditLogView } from "./AuditLogView";
import { BotPageModal } from "../Bots/BotPageModal";
import { useTeamSetups } from "../Bots/useTeamSetup";
import { TeamSetupBadge } from "../Bots/TeamSetupBanner";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";

const isDashTeamBot = (bot) => !!bot && bot.system === "dash-team";
// The views the list's foot opens beside it, in place of a team's settings
// (bot-factory US-019 AC5: spending by bot, dashboard and provider; US-003
// AC5 / US-014 AC9: the saved audit log; TEAM-002: automatic leads).
const PAGE_LINKS = [
  { value: "spending", label: "Spending" },
  { value: "log", label: "Activity log" },
  { value: "leads", label: "Team leads" },
];
// What the tree shows (frame 23).
const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "needs", label: "Needs you" },
  { value: "running", label: "Running" },
  { value: "paused", label: "Paused" },
];
const openWorkspace = (key) =>
  window.dispatchEvent(
    new CustomEvent("dash:open-workspace", { detail: { key } }),
  );

/**
 * BotsPage — Settings › Bots (DASH-297, the mockup; before it lead-workspace
 * release 5, frames 14, 15, 23–26): a narrow list column — "Bots" and
 * "+ New bot", search, the status filter, then every team with its bots
 * under it (the Dash team, each dashboard's team, "Dashboards with no
 * bots", bots on no dashboard) and Spending, Activity log and Team leads at
 * its foot — beside a flat detail.
 *
 * A team row shows its Team settings on the right (TeamOverview; the Dash
 * team's DashTeamSettings). Every bot row — a lead, a team's bot, a bot on
 * no dashboard, a Dash team role — opens the bot's settings window
 * (BotPageModal) over its team's settings.
 */
export const BotsPage = ({
  workspaces = [],
  dashApi = null,
  onOpenBotInBotsView = () => {},
  onOpenAppSettings = null,
  onOpenWorkspace = null,
  // "+ New bot" (AppPage: a Dash Lead conversation about making one).
  onNewBot = null,
  // A team's setup from elsewhere (DASH-118): { workspaceId, setup, nonce }.
  teamLink = null,
}) => {
  const { muted, accent } = useConfigTokens();
  const appContext = useContext(AppContext) || {};
  const botsApi = dashApi && dashApi.bots;
  const all = useAllBots();
  const { summary } = useSpending();
  const profiles = useProfiles(appContext.credentials?.appId);
  // A bot being taken out of the active profile (it stays on the computer).
  const [removeTarget, setRemoveTarget] = useState(null);

  // What the detail shows instead of a team: "spending" | "log" | "leads".
  const [pageView, setPageView] = useState(null);
  // The Log's Bot filter — a bot's details open the Log filtered to it.
  const [logBotIds, setLogBotIds] = useState([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  // "team:<key>" | "bot:<id>"; null = the first team that needs the user.
  const [selected, setSelected] = useState(null);
  // The tab a picked bot's window opens on ("Finish setup" opens Settings).
  const [botTab, setBotTab] = useState("activity");
  // The bot's window, or a team's settings (DASH-128), has unsaved
  // settings: leaving it asks first.
  // Kept apart (DASH-297 review): the team page's edits stay under a bot's
  // window, and Discard throws away the ones it asked about.
  const [teamDirty, setTeamDirty] = useState(false);
  const [botDirty, setBotDirty] = useState(false);
  const teamPage = useRef(null);
  // Closing Settings, or another section, asks first too.
  useSettingsDirty(teamDirty || botDirty);
  const [pendingLeave, setPendingLeave] = useState(null);
  // A team's setup from elsewhere (Team setup in the Bots view, a fresh
  // install): pick the team and show its setup steps.
  const [setupFocus, setSetupFocus] = useState(null);
  const linkNonce = teamLink ? teamLink.nonce : null;
  useEffect(() => {
    if (!teamLink || teamLink.workspaceId == null) return;
    setPageView(null);
    setBotTab("activity");
    setSelected(`team:${teamLink.workspaceId}`);
    if (teamLink.setup) setSetupFocus(teamLink.nonce);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkNonce]);
  // Global switch: give every dashboard an idle team lead (TEAM-002).
  const [autoLeads, setAutoLeads] = useState(null);

  useEffect(() => {
    let alive = true;
    if (!botsApi || typeof botsApi.getSettings !== "function") return undefined;
    Promise.resolve(botsApi.getSettings())
      .then((s) => {
        if (alive) setAutoLeads(!(s && s.autoLeads === false));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [botsApi]);

  const toggleAutoLeads = async (next) => {
    setAutoLeads(next);
    try {
      await botsApi.setSettings({ autoLeads: next });
    } catch (_e) {
      setAutoLeads(!next);
    }
  };

  const dashTeam = all.dashTeam || [];
  // Each dashboard team's setup status (DASH-119): its row's badge, and
  // its settings' badge.
  const setups = useTeamSetups(
    (workspaces || [])
      .filter((w) => w && w.id !== undefined && w.id !== null)
      .map((w) => ({
        workspaceId: w.id,
        bots: all.bots.filter((b) => String(b.workspaceId) === String(w.id)),
      })),
  );
  const setupOf = (id) => setups.get(String(id)) || null;
  const fullTree = botsTree({
    bots: all.bots,
    dashTeam,
    workspaces,
    statusOf: all.statusOf,
    setupOf,
  });
  // A pick that's gone (deleted elsewhere, its team folded away) falls
  // back to the default.
  const exists = (key) =>
    !!key &&
    (key.startsWith("bot:")
      ? [...all.bots, ...dashTeam].some((b) => `bot:${b.id}` === key)
      : fullTree.some((t) => t.key === key) ||
        // A dashboard with no bots yet is a team too (DASH-240).
        !!emptyTeamFor(fullTree, key));
  // Nothing picked yet: the first team that needs the user, else the first
  // dashboard's team, else the first.
  const current =
    (exists(selected) && selected) ||
    (
      fullTree.find((t) => t.needs > 0) ||
      fullTree.find((t) => t.kind === "team") ||
      fullTree[0] || { key: null }
    ).key;
  // Every team shows its bots (the mockup): none folds away.
  const allOpen = Object.fromEntries(fullTree.map((t) => [t.key, true]));
  const teams = botsTree({
    bots: all.bots,
    dashTeam,
    workspaces,
    statusOf: all.statusOf,
    query,
    filter: statusFilter,
    open: allOpen,
    selected: current,
    setupOf,
  });

  const selBotId =
    current && current.startsWith("bot:") ? current.slice(4) : null;
  const selBot = selBotId
    ? [...all.bots, ...dashTeam].find((b) => String(b.id) === selBotId) || null
    : null;
  const selTeam =
    current && current.startsWith("team:")
      ? fullTree.find((t) => t.key === current) ||
        emptyTeamFor(fullTree, current)
      : null;
  const spentOf = (id) => {
    const row = ((summary && summary.bots) || []).find((b) => b.id === id);
    return money(row ? row.usd : 0);
  };

  // A picked bot opens its window (BotPageModal, DASH-287) over its team's
  // settings: the team it's in (the Dash team's roles too), or its empty
  // dashboard's.
  const botTeam = selBot
    ? fullTree.find(
        (t) =>
          (t.lead && t.lead.id === selBot.id) ||
          (t.allMembers || []).some((b) => b.id === selBot.id),
      ) ||
      (selBot.workspaceId != null
        ? emptyTeamFor(fullTree, teamKeyOf(selBot.workspaceId))
        : null)
    : null;
  const shownTeam = selTeam || botTeam;
  const botRequest = useMemo(
    () => (selBot ? { botId: selBot.id, tab: botTab } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selBot && selBot.id, botTab],
  );

  // Leaving unsaved edits asks first (NAV-016 AC3, DASH-128). A team's
  // edits: anything that takes its page away — another team, a view, a bot
  // on another team. A bot of the shown team opens over the page, which
  // keeps them. A bot's window with edits: another bot asks in the window
  // itself (DASH-287).
  function guard(leave, { toBot = false, keepsTeam = false } = {}) {
    const asks =
      (teamDirty && !keepsTeam) || (botDirty && !(toBot && botRequest));
    if (asks) setPendingLeave(() => leave);
    else leave();
  }
  function discardAndLeave() {
    const leave = pendingLeave;
    setPendingLeave(null);
    // Really dropped: the team page's drafts go back to what's saved.
    if (teamDirty && teamPage.current) teamPage.current.discardAll();
    setTeamDirty(false);
    setBotDirty(false);
    if (leave) leave();
  }
  // A team row: its Team settings.
  const pickTeam = (key) =>
    guard(
      () => {
        setPageView(null);
        setBotTab("activity");
        setSelected(key);
      },
      // The team already shown: its page (and its edits) stay.
      { keepsTeam: !pageView && !!shownTeam && shownTeam.key === key },
    );
  // Any bot row, the Dash team's roles included: its settings window.
  // `tab`: the page it opens on.
  const pickBot = (botId, tab = "activity") => {
    const team = fullTree.find(
      (t) =>
        (t.lead && String(t.lead.id) === String(botId)) ||
        (t.allMembers || []).some((b) => String(b.id) === String(botId)),
    );
    return guard(
      () => {
        setBotTab(tab);
        setSelected(`bot:${botId}`);
      },
      {
        toBot: true,
        keepsTeam:
          !pageView && !!team && !!shownTeam && team.key === shownTeam.key,
      },
    );
  };
  const closeBot = () => {
    setBotDirty(false);
    setBotTab("activity");
    setSelected(botTeam ? botTeam.key : null);
  };
  const showView = (v) =>
    guard(() => {
      setPageView(v);
      if (selBot) setSelected(botTeam ? botTeam.key : null);
    });

  let detail;
  if (pageView === "spending") {
    detail = (
      <div className="flex flex-col flex-1 min-h-0 gap-3 px-7 pt-5">
        <h1 className="text-xl font-semibold">Spending</h1>
        <SpendingView />
      </div>
    );
  } else if (pageView === "log") {
    detail = (
      <div className="flex flex-col flex-1 min-h-0 gap-3 px-7 pt-5">
        <h1 className="text-xl font-semibold">Activity log</h1>
        <AuditLogView
          bots={all.bots}
          botIds={logBotIds}
          onBotIdsChange={setLogBotIds}
        />
      </div>
    );
  } else if (pageView === "leads") {
    detail = (
      <div className="flex flex-col" data-testid="team-leads-view">
        <h1 className="text-xl font-semibold pb-4">Team leads</h1>
        <DetailSection title="Leads">
          {autoLeads !== null ? (
            <div
              className="flex flex-col gap-1"
              data-testid="auto-leads-setting"
            >
              <Switch
                label="Create team leads automatically"
                checked={autoLeads}
                onChange={toggleAutoLeads}
              />
              <span className={`text-xs ${muted}`}>
                Every dashboard gets an idle lead that plans work for its bots.
              </span>
            </div>
          ) : (
            <span className={`text-sm ${muted}`}>Loading…</span>
          )}
        </DetailSection>
      </div>
    );
  } else if (shownTeam && shownTeam.kind === "dash") {
    detail = (
      <DashTeamSettings
        team={shownTeam}
        all={all}
        onPickBot={pickBot}
        onOpenConversation={() => openWorkspace("role:dashlead")}
      />
    );
  } else if (shownTeam) {
    detail = (
      <TeamOverview
        team={shownTeam}
        statusOf={all.statusOf}
        spentOf={spentOf}
        approvals={all.approvals}
        onPickBot={pickBot}
        onPickTeam={pickTeam}
        setup={shownTeam.setup}
        onOpenBotSettings={(id) => pickBot(id, "settings")}
        setupFocus={setupFocus}
        onBotsChanged={all.refresh}
        // Unsaved settings on the team's page: leaving asks first (DASH-128).
        onDirtyChange={setTeamDirty}
        controlRef={teamPage}
        onOpenConversation={() =>
          openWorkspace(`lead:${shownTeam.lead && shownTeam.lead.id}`)
        }
        onOpenDashboard={onOpenWorkspace}
        onOpenSettings={onOpenAppSettings}
      />
    );
  } else {
    detail = (
      <span className={`text-sm ${muted}`}>
        {all.bots.length || dashTeam.length
          ? "No bots match these filters."
          : "No bots yet. Create one to delegate recurring work."}
      </span>
    );
  }

  const avatar = (bot) => (
    <ChatAvatar
      color={avatarFamily(bot)}
      className="h-6 w-6 rounded-md text-xs"
    >
      {initialsOf(bot.name)}
    </ChatAvatar>
  );
  // A bot under its team: indented, its avatar, Lead first, its status.
  const botRow = (bot, { isLead = false } = {}) => (
    <div key={`bot:${bot.id}`} className="pl-5" data-testid="bots-tree-bot">
      <ListRow
        size="sm"
        icon={avatar(bot)}
        title={<span data-name>{bot.name || "Untitled bot"}</span>}
        ariaLabel={`${bot.name || "Untitled bot"}: open bot settings`}
        onClick={() => pickBot(bot.id)}
        control={
          <span className="flex flex-row items-center gap-2 pr-2.5">
            {isLead ? <LeadTag /> : null}
            <StatusDot status={all.statusOf(bot.id)} />
          </span>
        }
      />
    </div>
  );
  // A dashboard with no bots, under its group: its own team settings.
  const dashboardRow = (d) => (
    <div key={`dash:${d.id}`} className="pl-5" data-testid="bots-tree-bot">
      <ListRow
        size="sm"
        icon={avatar(d.lead || { name: d.name })}
        title={<span data-name>{d.name}</span>}
        ariaLabel={`${d.name}: team settings`}
        selected={!pageView && shownTeam && shownTeam.key === teamKeyOf(d.id)}
        onClick={() => pickTeam(teamKeyOf(d.id))}
        control={
          <span className={`text-xs pr-2.5 ${muted}`}>
            {d.lead ? "Lead only" : "No lead"}
          </span>
        }
      />
    </div>
  );
  const teamRow = (team) => {
    const active = !pageView && !!shownTeam && shownTeam.key === team.key;
    const label = `${team.name}: team settings`;
    return (
      <ListRow
        icon={<TeamIcon />}
        title={
          <span data-name className="font-semibold">
            {team.name}
          </span>
        }
        // One line, cut short: the full line on hover.
        meta={
          <span className="block truncate" title={team.sub}>
            {team.sub}
          </span>
        }
        ariaLabel={label}
        selected={active}
        onClick={() => pickTeam(team.key)}
        control={
          <span className="flex flex-row items-center gap-1.5 pr-1">
            <TeamSetupBadge status={team.setup} compact />
            {team.needs ? (
              <span
                data-testid="team-needs-count"
                title={`${team.needs} need${team.needs === 1 ? "s" : ""} you`}
              >
                <StatusBadge
                  state="warning"
                  size="xs"
                  dot={false}
                  label={String(team.needs)}
                />
              </span>
            ) : null}
            <ButtonIcon3
              icon="gear"
              ariaLabel={`Open ${team.name}'s team settings`}
              tooltip="Team settings"
              onClick={() => pickTeam(team.key)}
            />
          </span>
        }
      />
    );
  };

  return (
    <ManageLayout
      layout="columns"
      testId="bots-page"
      heading="Bots"
      headingAction={
        onNewBot ? (
          <Button title="+ New bot" size="sm" onClick={onNewBot} />
        ) : null
      }
      listLabel="Teams and bots"
      detailLabel={
        pageView
          ? (PAGE_LINKS.find((l) => l.value === pageView) || {}).label
          : "Team settings"
      }
      detailTestId="bot-detail"
      // Spending, the log and a team's settings (its Save bar at the foot)
      // scroll themselves; the Dash team's settings scroll in the pane.
      detailFlush={
        pageView === "spending" ||
        pageView === "log" ||
        (!pageView && !!shownTeam && shownTeam.kind !== "dash")
      }
      toolbar={
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search bots and teams"
          />
          <SegmentedControl
            ariaLabel="Status"
            options={STATUS_FILTERS}
            value={statusFilter}
            onChange={setStatusFilter}
            // Compact (DASH-298): "Paused" fits the 272px column.
            size="compact"
            block
          />
        </>
      }
      listFooter={
        <nav
          aria-label="More about bots"
          className="flex flex-row flex-wrap gap-4"
        >
          {PAGE_LINKS.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-current={pageView === l.value ? "page" : undefined}
              onClick={() => showView(l.value)}
              className={`text-xs ${pageView === l.value ? "font-semibold" : ""} ${accent}`}
            >
              {l.label}
            </button>
          ))}
        </nav>
      }
      list={
        <>
          {teams.map((team) => (
            <div
              key={team.key}
              className="flex flex-col gap-px mb-2"
              data-testid="bots-tree-team"
            >
              {teamRow(team)}
              {team.kind === "empty" ? team.dashboards.map(dashboardRow) : null}
              {team.kind !== "empty" && team.lead
                ? botRow(team.lead, { isLead: true })
                : null}
              {team.kind !== "empty"
                ? team.members.map((b) => botRow(b))
                : null}
            </div>
          ))}
          {!teams.length ? (
            <span className={`text-sm px-2 ${muted}`}>No bots match.</span>
          ) : null}
        </>
      }
      detail={detail}
    >
      {/* Every bot's window (DASH-287, DASH-297): management only. */}
      <BotPageModal
        request={botRequest}
        onClose={closeBot}
        workspaces={workspaces}
        onOpenInBotsView={onOpenBotInBotsView}
        onOpenSettings={onOpenAppSettings}
        pageProps={{
          // The window asks before dropping unsaved edits itself.
          onOpenBot: (id, tab) => {
            setBotTab(tab || "activity");
            setSelected(`bot:${id}`);
          },
          menuItems:
            profiles.hasProfiles && selBot && !isDashTeamBot(selBot)
              ? [
                  {
                    label: `Remove from ${profiles.active?.name || "this profile"}`,
                    icon: "circle-minus",
                    onClick: () => setRemoveTarget(selBot),
                  },
                ]
              : null,
          onChanged: all.refresh,
          onDirtyChange: setBotDirty,
          onDeleted: () => {
            setBotDirty(false);
            setSelected(null);
            all.refresh();
          },
        }}
      />
      <ConfirmationModal
        isOpen={!!pendingLeave}
        setIsOpen={() => setPendingLeave(null)}
        title="Discard unsaved changes?"
        message={
          teamDirty
            ? "Your changes to this team's settings haven't been saved."
            : "Your changes to this bot haven't been saved."
        }
        confirmLabel="Discard"
        variant="danger"
        onConfirm={discardAndLeave}
        onCancel={() => setPendingLeave(null)}
      />
      <ConfirmationModal
        isOpen={!!removeTarget}
        setIsOpen={() => setRemoveTarget(null)}
        title={`Remove "${removeTarget?.name || "bot"}" from ${
          profiles.active?.name || "this profile"
        }`}
        message={(() => {
          if (!removeTarget) return "";
          const elsewhere = profiles.otherHolders("bots", removeTarget.id);
          return elsewhere.length
            ? `"${removeTarget.name}" stays in ${elsewhere.join(", ")} and stops running here.`
            : `"${removeTarget.name}" isn't in any other profile, so it won't run or show anywhere. It stays on this computer — add it back in Settings › Profiles.`;
        })()}
        confirmLabel="Remove"
        onConfirm={async () => {
          const target = removeTarget;
          setRemoveTarget(null);
          if (!target) return;
          const res = await profiles.removeFromActive("bots", target.id);
          if (!res.success) {
            window.dispatchEvent(
              new CustomEvent("dash:notify", {
                detail: {
                  type: "error",
                  title: "Couldn't remove the bot from this profile",
                  message: res.error || "Try again.",
                  duration: 8000,
                },
              }),
            );
            return;
          }
          setSelected(null);
          all.refresh();
        }}
        onCancel={() => setRemoveTarget(null)}
      />
    </ManageLayout>
  );
};

export default BotsPage;
