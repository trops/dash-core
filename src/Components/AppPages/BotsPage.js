import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Button2, ConfirmationModal, FontAwesomeIcon } from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useSpending } from "../Bots/useSpending";
import { money } from "../Bots/spendingText";
import { useAllBots } from "./useAllBots";
import { BoardPage, DETAIL_IN_VIEW } from "./ManageLayout";
import { TeamOverview } from "./TeamOverview";
import { DashTeamTeamPage } from "./DashTeamTeamPage";
import { DASH_KEY, botsTree, emptyTeamFor, teamKeyOf } from "./botsTree";
import { useProfiles } from "../../hooks/useProfiles";
import { SpendingView } from "./SpendingView";
import { AuditLogView } from "./AuditLogView";
import { BotPageModal } from "../Bots/BotPageModal";
import { useTeamSetups } from "../Bots/useTeamSetup";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";
import { usePauseAll } from "../PlannerRail/usePlannerOpen";
import { BotDirectorySummary, BotsDirectoryList } from "./BotsDirectory";
import {
  ALL_TEAMS,
  botShown,
  directoryBots,
  teamFilterOptions,
} from "./botsDirectoryModel";

import { isOnTeam } from "../Bots/teamUtils";
const isDashTeamBot = (bot) => !!bot && bot.system === "dash-team";
// The views the page's foot opens in place (bot-factory US-019 AC5:
// spending by bot, dashboard and provider; US-003 AC5 / US-014 AC9: the
// saved audit log). Kept: the board has no spot for them. The Team leads
// view went with mandatory leads (DASH-340, screen map 27, 28).
const PAGE_LINKS = [
  { value: "spending", label: "Spending" },
  { value: "log", label: "Activity log" },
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
 * BotsPage — Settings › Bots & teams as the screen map draws it (DASH-340,
 * marks 17, 24, 26–28, call 4 A; app-navigation NAV-016 AC19): "Bots &
 * teams" with **Pause all bots** and **New bot** (the Create window), then
 * every bot once, A to Z, with the teams it's on (search and the Team menu
 * narrow it), the Dash team's bots in their own "Built into Dash" section,
 * and the picked bot's summary: **Edit bot** (its one window; greyed out
 * for a bot built into Dash) and the teams it's on, each with what that
 * team adds and Open (its workflow). There's no "+ New team" (a team comes
 * with its dashboard) and no Team leads view (every dashboard has its
 * lead).
 *
 * Kept from the Library board (DASH-317), with no spot on the screen map:
 * each team's setup badge, needs-you count and Setup (its settings in
 * place, TeamOverview, "← Bots & teams" back), a team's setup from
 * elsewhere (`teamLink`, DASH-118), and Spending and Activity log at the
 * page's foot.
 */
export const BotsPage = ({
  workspaces = [],
  onOpenBotInBotsView = () => {},
  onOpenAppSettings = null,
  onOpenWorkspace = null,
  // "New bot" (AppPage: the Create window on Making a bot).
  onNewBot = null,
  // A team's setup from elsewhere (DASH-118): { workspaceId, setup, nonce }.
  teamLink = null,
  // Settings' menu items Spending / Activity log (DASH-343): { view, nonce }
  // opens that view (null: the page); onViewChange says which is showing.
  viewLink = null,
  onViewChange = null,
}) => {
  const { accent } = useConfigTokens();
  const appContext = useContext(AppContext) || {};
  const all = useAllBots();
  const { summary } = useSpending();
  const profiles = useProfiles(appContext.credentials?.appId);
  // Call 4 A: Pause all bots / Resume all bots at the top of this page.
  const pauseAll = usePauseAll();
  // A bot being taken out of the active profile (it stays on the computer).
  const [removeTarget, setRemoveTarget] = useState(null);
  // The directory: the search, the Team menu and the picked bot.
  const [query, setQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState(ALL_TEAMS);
  const [pickedId, setPickedId] = useState(null);

  // What's open in place of the page: a view ("spending" | "log"), or a
  // team's settings ("team:<key>").
  const [pageView, setPageView] = useState(
    (viewLink && viewLink.view !== "leads" && viewLink.view) || null,
  );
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
  // What needs you on each team (its badge on the bot's team rows).
  const needsOf = (wsId) => {
    const node = fullTree.find((t) => t.key === teamKeyOf(wsId));
    return (node && node.needs) || 0;
  };
  // The directory (17, 26): every bot once, then the Dash team's.
  const { yours, builtIn } = directoryBots({ bots: all.bots, dashTeam });
  const filter = { team: teamFilter, query };
  const shownYours = yours.filter((b) => botShown(b, filter));
  const shownBuiltIn = builtIn.filter((b) => botShown(b, filter));
  const everyBot = [...yours, ...builtIn];
  const pickedBot =
    everyBot.find((b) => String(b.id) === String(pickedId)) ||
    shownYours[0] ||
    shownBuiltIn[0] ||
    everyBot[0] ||
    null;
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
  } else if (shownTeam && shownTeam.kind === "dash") {
    detail = (
      <DashTeamTeamPage
        team={shownTeam}
        all={all}
        // Built in, so view only: a tile shows that bot's summary on the
        // page (Edit bot greyed out there, 26), as the board does.
        onPickBot={(id) =>
          guard(() => {
            setPageView(null);
            setTeamKey(null);
            setPickedId(id);
          })
        }
        // The board's heading row has ← Bots & teams (the page's own back
        // is hidden for it).
        onBack={backToPage}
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
      <div
        className="grid gap-6 min-w-0"
        style={{ gridTemplateColumns: "296px minmax(0,1fr)" }}
      >
        <BotsDirectoryList
          yours={shownYours}
          builtIn={shownBuiltIn}
          workspaces={workspaces}
          pickedId={pickedBot ? pickedBot.id : null}
          onPick={setPickedId}
          query={query}
          onQuery={setQuery}
          team={teamFilter}
          onTeam={setTeamFilter}
          teamOptions={teamFilterOptions(workspaces)}
        />
        {pickedBot ? (
          // Stays in view while a long list scrolls (John, 2026-12-20):
          // see DETAIL_IN_VIEW.
          <div style={DETAIL_IN_VIEW} data-testid="bots-detail-in-view">
            <BotDirectorySummary
              bot={pickedBot}
              bots={all.bots}
              workspaces={workspaces}
              spending={summary}
              needsOf={needsOf}
              setupOf={setupOf}
              onEdit={(id) => pickBot(id, "settings")}
              onOpenTeam={onOpenBotInBotsView}
              // C5 (John, 2026-12-19): the Dash team's Team page, in place.
              onOpenDashTeam={() => pickTeam(DASH_KEY)}
            />
          </div>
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
          {/* Call 4 A: every bot, everywhere (bot-factory US-014 AC7). */}
          <Button2
            disabled={!pauseAll.can}
            onClick={pauseAll.toggle}
            ariaLabel={pauseAll.paused ? "Resume all bots" : "Pause all bots"}
          >
            <span className="inline-flex items-center gap-1.5">
              <FontAwesomeIcon
                icon={pauseAll.paused ? "play" : "pause"}
                className="h-3 w-3"
              />
              {pauseAll.paused ? "Resume all bots" : "Pause all bots"}
            </span>
          </Button2>
          {/* 67: the Create window on Making a bot. */}
          {onNewBot ? (
            <Button2 ariaLabel="+ New bot" onClick={onNewBot}>
              <span className="inline-flex items-center gap-1.5">
                <FontAwesomeIcon icon="plus" className="h-3 w-3" />
                New bot
              </span>
            </Button2>
          ) : null}
        </>
      }
      detail={detail}
      backLabel="Bots & teams"
      onBack={backToPage}
      hideBack={!pageView && !!shownTeam && shownTeam.kind === "dash"}
      // The board's page title (SubHeading, 24px).
      subHeading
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
