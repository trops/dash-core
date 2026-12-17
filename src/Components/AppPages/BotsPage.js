import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Button2,
  ConfirmationModal,
  StatusBadge,
  Switch,
} from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useSpending } from "../Bots/useSpending";
import { money } from "../Bots/spendingText";
import { useAllBots } from "./useAllBots";
import { BoardPage, BoardRow, DetailSection } from "./ManageLayout";
import { TeamOverview } from "./TeamOverview";
import { DashTeamSettings } from "./DashTeamSettings";
import { botsTree, emptyTeamFor, teamKeyOf } from "./botsTree";
import { useProfiles } from "../../hooks/useProfiles";
import { SpendingView } from "./SpendingView";
import { AuditLogView } from "./AuditLogView";
import { BotPageModal } from "../Bots/BotPageModal";
import { useTeamSetups } from "../Bots/useTeamSetup";
import { TeamSetupBadge } from "../Bots/TeamSetupBanner";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";

import { isOnTeam } from "../Bots/teamUtils";
const isDashTeamBot = (bot) => !!bot && bot.system === "dash-team";
// The views the page's foot opens in place (bot-factory US-019 AC5:
// spending by bot, dashboard and provider; US-003 AC5 / US-014 AC9: the
// saved audit log; TEAM-002: automatic leads). Kept: the Library board has
// no spot for them.
const PAGE_LINKS = [
  { value: "spending", label: "Spending" },
  { value: "log", label: "Activity log" },
  { value: "leads", label: "Team leads" },
];
const openWorkspace = (key) =>
  window.dispatchEvent(
    new CustomEvent("dash:open-workspace", { detail: { key } }),
  );

/** "Code Factory team" — a dashboard's name as its team. */
export const teamName = (name) =>
  /\bteam$/i.test(String(name || "").trim())
    ? String(name).trim()
    : `${String(name || "Untitled").trim()} team`;

/**
 * The Library board's rows (DASH-317), from the bots tree: each dashboard's
 * team ("Code Factory team · lead Planner · on Code Factory", Setup), each
 * dashboard with no bots yet as its team, the Dash team as its lead (Edit),
 * then each bot on no dashboard (Edit).
 * @returns {Array<{ id, kind: "team"|"dash"|"bot", name, meta, teamKey?,
 *   botId?, needs, setup }>}
 */
export function boardRows(tree = []) {
  const rows = [];
  const lead = (b) => (b ? `lead ${b.name || "Lead"} \u00b7 ` : "");
  for (const t of tree) {
    if (t.kind === "team") {
      rows.push({
        id: t.key,
        kind: "team",
        name: teamName(t.name),
        meta: `${lead(t.lead)}on ${t.name}`,
        teamKey: t.key,
        needs: t.needs || 0,
        setup: t.setup || null,
      });
    } else if (t.kind === "empty") {
      for (const d of t.dashboards || []) {
        rows.push({
          id: teamKeyOf(d.id),
          kind: "team",
          name: teamName(d.name),
          meta: `${lead(d.lead)}on ${d.name}`,
          teamKey: teamKeyOf(d.id),
          needs: 0,
          setup: null,
        });
      }
    }
  }
  const dash = tree.find((t) => t.kind === "dash");
  if (dash) {
    rows.push({
      id: dash.key,
      kind: "dash",
      name: (dash.lead && dash.lead.name) || "Dash Lead",
      meta: null,
      teamKey: dash.key,
      needs: dash.needs || 0,
      setup: null,
    });
  }
  const lone = tree.find((t) => t.kind === "lone");
  for (const b of (lone && lone.allMembers) || []) {
    rows.push({
      id: `bot:${b.id}`,
      kind: "bot",
      name: b.name || "Untitled bot",
      meta: null,
      botId: b.id,
      needs: 0,
      setup: null,
    });
  }
  return rows;
}

/**
 * BotsPage — Settings › Bots & teams, as the Library board draws it
 * (DASH-317): "Bots & teams" with + New team, then a row per team (its
 * lead and dashboard, Setup), the Dash Lead (Edit) and each bot on no
 * dashboard (Edit). Setup opens the team's settings in place (TeamOverview;
 * the Dash team's DashTeamSettings), with "← Bots & teams" back; a bot
 * opens its settings window (BotPageModal, DASH-313's Bot settings).
 * Spending, Activity log and Team leads stay at the page's foot.
 */
export const BotsPage = ({
  workspaces = [],
  dashApi = null,
  onOpenBotInBotsView = () => {},
  onOpenAppSettings = null,
  onOpenWorkspace = null,
  // "+ New bot" (AppPage: a Dash Lead conversation about making one).
  onNewBot = null,
  // "+ New team" (AppPage: a new dashboard, whose lead comes with it).
  onNewTeam = null,
  // A team's setup from elsewhere (DASH-118): { workspaceId, setup, nonce }.
  teamLink = null,
  // Settings' menu items Spending / Activity log (DASH-343): { view, nonce }
  // opens that view (null: the page); onViewChange says which is showing.
  viewLink = null,
  onViewChange = null,
}) => {
  const { muted, accent } = useConfigTokens();
  const appContext = useContext(AppContext) || {};
  const botsApi = dashApi && dashApi.bots;
  const all = useAllBots();
  const { summary } = useSpending();
  const profiles = useProfiles(appContext.credentials?.appId);
  // A bot being taken out of the active profile (it stays on the computer).
  const [removeTarget, setRemoveTarget] = useState(null);

  // What's open in place of the page: a view ("spending" | "log" |
  // "leads"), or a team's settings ("team:<key>").
  const [pageView, setPageView] = useState((viewLink && viewLink.view) || null);
  const [teamKey, setTeamKey] = useState(null);
  // A menu item opens its view (Settings already asked about unsaved edits).
  useEffect(() => {
    if (!viewLink) return;
    setTeamKey(null);
    setPageView(viewLink.view || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewLink && viewLink.nonce]);
  // The menu marks the view showing, however it was opened.
  useEffect(() => {
    if (onViewChange) onViewChange(pageView);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageView]);
  // The Log's Bot filter — a bot's details open the Log filtered to it.
  const [logBotIds, setLogBotIds] = useState([]);
  // The bot whose window is open, and the tab it opens on.
  const [botId, setBotId] = useState(null);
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
  // A team's setup (its row's Setup, Team setup in the Bots view, a fresh
  // install): open the team and show its setup steps.
  const [setupFocus, setSetupFocus] = useState(null);
  const linkNonce = teamLink ? teamLink.nonce : null;
  useEffect(() => {
    if (!teamLink || teamLink.workspaceId == null) return;
    setPageView(null);
    setBotId(null);
    setTeamKey(`team:${teamLink.workspaceId}`);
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
        bots: all.bots.filter((b) => isOnTeam(b, w.id)),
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
  const rows = boardRows(fullTree);
  const shownTeam = teamKey
    ? fullTree.find((t) => t.key === teamKey) ||
      // A dashboard with no bots yet is a team too (DASH-240).
      emptyTeamFor(fullTree, teamKey)
    : null;
  const selBot = botId
    ? [...all.bots, ...dashTeam].find((b) => String(b.id) === String(botId)) ||
      null
    : null;
  const spentOf = (id) => {
    const row = ((summary && summary.bots) || []).find((b) => b.id === id);
    return money(row ? row.usd : 0);
  };
  const botRequest = useMemo(
    () => (selBot ? { botId: selBot.id, tab: botTab } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selBot && selBot.id, botTab],
  );

  // Leaving unsaved edits asks first (NAV-016 AC3, DASH-128). A team's
  // edits: anything that takes its page away (another team, a view, back
  // to the page). A bot's window opens over the page, which keeps them. A
  // bot's window with edits: another bot asks in the window itself
  // (DASH-287).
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
  // A team's settings, in place of the page. `setup`: show its setup steps.
  const pickTeam = (key, { setup = false } = {}) =>
    guard(
      () => {
        setPageView(null);
        setTeamKey(key);
        if (setup) setSetupFocus(Date.now());
      },
      // The team already shown: its page (and its edits) stay.
      { keepsTeam: !pageView && teamKey === key },
    );
  // A bot's settings window, over whatever is shown. `tab`: the page it
  // opens on.
  const pickBot = (id, tab = "activity") =>
    guard(
      () => {
        setBotTab(tab);
        setBotId(id);
      },
      { toBot: true, keepsTeam: true },
    );
  const closeBot = () => {
    setBotDirty(false);
    setBotTab("activity");
    setBotId(null);
  };
  const showView = (v) =>
    guard(() => {
      setTeamKey(null);
      setPageView(v);
    });
  const backToPage = () =>
    guard(() => {
      setPageView(null);
      setTeamKey(null);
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
    detail = null;
  }

  const page = (
    <>
      <div role="list" aria-label="Teams and bots" className="flex flex-col">
        {rows.map((row) => (
          <BoardRow
            key={row.id}
            testId="bots-board-row"
            name={row.name}
            meta={row.meta}
          >
            <TeamSetupBadge status={row.setup} compact />
            {row.needs ? (
              <span
                data-testid="team-needs-count"
                title={`${row.needs} need${row.needs === 1 ? "s" : ""} you`}
              >
                <StatusBadge
                  state="warning"
                  size="xs"
                  dot={false}
                  label={String(row.needs)}
                />
              </span>
            ) : null}
            {row.kind === "team" ? (
              <Button2
                title="Setup"
                size="sm"
                ariaLabel={`Set up ${row.name}`}
                onClick={() => pickTeam(row.teamKey, { setup: true })}
              />
            ) : (
              <Button2
                title="Edit"
                size="sm"
                ariaLabel={`Edit ${row.name}`}
                onClick={() =>
                  row.kind === "dash"
                    ? pickTeam(row.teamKey)
                    : pickBot(row.botId)
                }
              />
            )}
          </BoardRow>
        ))}
        {!rows.length ? (
          <span className={`text-sm ${muted}`}>
            No bots yet. Create one to delegate recurring work.
          </span>
        ) : null}
      </div>
      {/* Kept: the views the board has no spot for. */}
      <nav
        aria-label="More about bots"
        className="flex flex-row flex-wrap gap-4 pt-1"
      >
        {PAGE_LINKS.map((l) => (
          <button
            key={l.value}
            type="button"
            onClick={() => showView(l.value)}
            className={`text-xs ${accent}`}
          >
            {l.label}
          </button>
        ))}
      </nav>
    </>
  );

  return (
    <BoardPage
      testId="bots-page"
      heading="Bots & teams"
      headingAction={
        <>
          {onNewBot ? <Button2 title="+ New bot" onClick={onNewBot} /> : null}
          {onNewTeam ? (
            <Button2 title="+ New team" onClick={onNewTeam} />
          ) : null}
        </>
      }
      detail={detail}
      backLabel="Bots & teams"
      onBack={backToPage}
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
      modals={
        <>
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
                setBotId(id);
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
                setBotId(null);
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
              setBotId(null);
              all.refresh();
            }}
            onCancel={() => setRemoveTarget(null)}
          />
        </>
      }
    >
      {page}
    </BoardPage>
  );
};

export default BotsPage;
