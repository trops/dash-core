import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  FontAwesomeIcon,
  Panel,
  SegmentedControl,
  Tag3,
} from "@trops/dash-react";
import { WorkspaceContext } from "../../Context/WorkspaceContext";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { useNeedsYou } from "../Bots/BotNotifications/useNeedsYou";
import { useNeedsList } from "../Bots/BotNotifications/useNeedsList";
import { dashboardNames, useSeenAt } from "../Bots/BotNotifications/seenAt";
import { NeedsYouSection } from "../Bots/BotNotifications/NeedsYouSection";
import { openPlace } from "../Bots/BotNotifications/notificationPlaces";
import { useJobs } from "../../hooks/useJobs";
import { OpenJobContext } from "../Jobs/openJobContext";
import { PlannerLead } from "./PlannerLead";
import { PlannerChats, leadChats } from "./PlannerChats";
import { useRecentEntries } from "../LeadWorkspace/leadHelpers";
import { LeadWorkspace } from "../LeadWorkspace/LeadWorkspace";
import { PlannerJobs } from "./PlannerJobs";
import { PlannerLauncher } from "./PlannerLauncher";
import { JobSheet } from "./JobSheet";
import {
  railWidth,
  useAttentionPulse,
  useNotificationRequests,
  usePauseAll,
  usePlannerOpen,
  useWindowWidth,
} from "./usePlannerOpen";
import { RailComposer } from "./RailComposer";
import {
  defaultLeadRequest,
  lastReplyText,
  latestChats,
  launcherLine,
  railJobs,
  railLead,
} from "./plannerRailView";

const EMPTY = [];

/**
 * The last reply in a lead's newest chat (the launcher's line when nothing
 * needs you, DASH-308): read again when that chat changes.
 */
function useLastReply(id, chats) {
  const [line, setLine] = useState("");
  const at = (chats.find((t) => t.id === id) || {}).updatedAt || 0;
  useEffect(() => {
    let alive = true;
    const b =
      typeof window !== "undefined" && window.mainApi
        ? window.mainApi.bots
        : null;
    if (!id || !b || !b.getCreateRecent) {
      setLine("");
      return undefined;
    }
    Promise.resolve(b.getCreateRecent(id))
      .then((entry) => {
        if (alive) setLine(lastReplyText(entry));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, at]);
  return line;
}

/**
 * PlannerRail — the Planner beside the dashboard (DASH-291, the mockup's
 * Main screen and dash-react's Screens/Main and Planner): one rail with
 * Lead / Inbox / Running / History, a launcher when it's closed, and a job
 * sheet over the dashboard.
 *
 * - Lead: straight into the Lead conversation (PlannerLead; the board has
 *   no bar of switches under the tabs, DASH-308). It opens large over the
 *   app (its conversations and outputs as columns) by itself when the
 *   conversation needs the room (a way of making something, the wizard's
 *   Looks step, an output opened from the chat), and "Back to the rail"
 *   brings it back.
 * - Inbox: what needs you, from every dashboard (NeedsYouSection).
 * - Running: every dashboard's jobs going and queued, as the Inbox
 *   board's cards (Open, Stop). History: your past Lead chats (each opens
 *   in a window over the app, DASH-308), then the jobs that ended, with
 *   the board's filter.
 * - Opening a job shows it in the job sheet (JobSheet), over the
 *   dashboard; the rail stays usable.
 *
 * Every door that opened the Lead opens the rail on it (`request`). In the
 * dashboard editor the rail is hidden; a door there opens the Lead in its
 * full view over the editor, as the window was.
 *
 * Renders outside any Workspace: WorkspaceContext gives the dashboard
 * shown and the list (DashboardStage's dock context).
 *
 * @param {object|null} request  the newest door's request ({ seq, … })
 * @param {boolean} editing  the dashboard is being edited
 * @param {object} leadProps  LeadWorkspace's door callbacks
 * @param {number|null} inboxRequest  a new value opens the Inbox (over the
 *   editor while editing: the edit rail's View, DASH-314)
 * @param {(count: number) => void} [onNeedsCount]  what needs you, counted
 * @param {boolean} [hideLauncher]  a sheet is over its corner (a widget's
 *   settings, DASH-314)
 */
export const PlannerRail = ({
  request = null,
  editing = false,
  leadProps = {},
  inboxRequest = null,
  onNeedsCount = null,
  hideLauncher = false,
}) => {
  const { workspaceData = null, workspaces = EMPTY } =
    useContext(WorkspaceContext) || {};
  const current =
    workspaceData && workspaceData.id != null ? String(workspaceData.id) : null;
  const dashboards = useMemo(() => dashboardNames(workspaces), [workspaces]);
  const [open, setOpen] = usePlannerOpen();
  const [tab, setTab] = useState("lead");
  const [full, setFull] = useState(false);
  const [wantsFull, setWantsFull] = useState(false);
  // "Back to the rail" from a full view the Lead asked for: it stays back
  // until the Lead asks again.
  const [autoOff, setAutoOff] = useState(false);
  // A door opened in the editor: the Lead shows over it until it's closed.
  const [overEditor, setOverEditor] = useState(false);
  const [sheet, setSheet] = useState(null);
  // A message from the composer under Inbox, Running or History.
  const [send, setSend] = useState(null);
  const pauseAll = usePauseAll();
  const { strong } = useConfigTokens();
  const width = railWidth(useWindowWidth());

  const seenAt = useSeenAt(!(open && tab === "inbox"));
  const {
    needs: allNeeds,
    contacts,
    bots,
    leads,
  } = useNeedsYou({ current, dashboards, seenAt });
  const list = useNeedsList(allNeeds);
  const lead = railLead(leads, current);
  const { jobs: openJobs } = useJobs(null, { open: true });
  const { jobs: ended } = useJobs(null, {
    limit: 50,
    skip: !(open && tab === "history"),
  });
  const jobs = useMemo(
    () => railJobs({ open: openJobs, ended, current, scope: "all" }),
    [openJobs, ended, current],
  );
  // A past chat from History, open in a window over the app (DASH-308).
  const [past, setPast] = useState(null);
  // The leads' chats: History lists them; the Lead opens straight into
  // its newest; the launcher says its last reply.
  const { entries: recents, now: recentsNow } = useRecentEntries();
  const chats = useMemo(
    () => leadChats(recents, recentsNow),
    [recents, recentsNow],
  );
  const latest = useMemo(() => latestChats(chats), [chats]);
  const leadLine = useLastReply(
    defaultLeadRequest(leads, current, latest).recentId || null,
    chats,
  );
  // A door: the rail opens on the Lead.
  const seq = request ? request.seq : null;
  useEffect(() => {
    if (seq == null) return;
    setOpen(true);
    setTab("lead");
    setFull(false);
    setAutoOff(false);
    if (editing) setOverEditor(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  useEffect(() => {
    if (!editing) setOverEditor(false);
  }, [editing]);
  // The edit rail's View: the Inbox.
  useEffect(() => {
    if (inboxRequest == null) return;
    setOpen(true);
    setTab("inbox");
    setFull(false);
    if (editing) setOverEditor(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxRequest]);
  useEffect(() => {
    if (!wantsFull) setAutoOff(false);
  }, [wantsFull]);

  // A job opens in the sheet; anything else where it's answered.
  const openHere = useCallback((place) => {
    if (place && place.jobId) {
      setSheet({
        jobId: String(place.jobId),
        stepId: place.stepId ? String(place.stepId) : null,
        nonce: Date.now(),
      });
      return;
    }
    openPlace(place);
  }, []);
  const closeSheet = useCallback(() => setSheet(null), []);

  // A clicked OS notification: the Inbox, and what it's about.
  const [notified, setNotified] = useState(null);
  useNotificationRequests((req) => {
    setOpen(true);
    setTab("inbox");
    if (req.botId) setNotified({ botId: req.botId, at: Date.now() });
  });
  useEffect(() => {
    if (!notified) return;
    setNotified(null);
    const it = list.needs.find(
      (n) => String(n.botId) === String(notified.botId),
    );
    openHere(it ? it.open : { botId: notified.botId });
  }, [notified, list.needs, openHere]);

  const shown = open && (!editing || overEditor);
  // Over the editor it stays over it, whichever tab shows.
  const expanded =
    shown &&
    ((editing && overEditor) ||
      (tab === "lead" && (full || (wantsFull && !autoOff))));
  // The Lead mounts the first time the rail opens or a door fires, then
  // stays (its conversation carries on while hidden).
  const [leadOn, setLeadOn] = useState(false);
  useEffect(() => {
    if (shown || seq != null) setLeadOn(true);
  }, [shown, seq]);
  const back = useCallback(() => {
    if (editing) {
      setOverEditor(false);
      return;
    }
    setFull(false);
    // Back from a full view the Lead asked for: it stays back until it
    // asks again.
    if (wantsFull) setAutoOff(true);
  }, [editing, wantsFull]);
  // Escape closes the top layer only: the job sheet, then the full view
  // (not while a dialog is over them; a folded column closes first, in
  // the Lead's own handler).
  useEffect(() => {
    if ((!sheet && !expanded) || typeof window === "undefined")
      return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      if (sheet) setSheet(null);
      else back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, expanded, back]);

  // The Lead's doors out (a page, a dashboard, the theme editor…): back
  // from the full view first, so what they open shows.
  // Stable (they call the newest callbacks through a ref), so the Lead
  // isn't re-drawn on every stage render.
  const propsRef = useRef(leadProps);
  propsRef.current = leadProps || {};
  const doorKeys = Object.keys(leadProps || {}).join(",");
  const doorDashboards = leadProps ? leadProps.dashboards : undefined;
  const doors = useMemo(() => {
    const out = {};
    for (const [k, v] of Object.entries(propsRef.current)) {
      out[k] =
        typeof v === "function" && k.startsWith("on")
          ? (...args) => {
              setFull(false);
              setAutoOff(true);
              setOverEditor(false);
              setPast(null);
              const fn = propsRef.current[k];
              return fn ? fn(...args) : undefined;
            }
          : v;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doorKeys, doorDashboards]);
  // An output opened from the chat in the narrow rail: the full view,
  // where its column shows it beside the chat.
  const openFull = useCallback(() => setFull(true), []);
  const openPast = useCallback(
    (t) =>
      setPast({
        key: t.owner || "role:dashlead",
        recentId: t.id,
        seq: `past:${t.id}:${Date.now()}`,
      }),
    [],
  );
  // A job from the past chat: the window closes, the sheet opens.
  const openFromPast = useCallback(
    (place) => {
      setPast(null);
      openHere(place);
    },
    [openHere],
  );
  const sendToLead = useCallback((text) => {
    setTab("lead");
    setSend({ text, seq: Date.now() });
  }, []);

  const count = list.needs.length;
  useEffect(() => {
    if (onNeedsCount) onNeedsCount(count);
  }, [count, onNeedsCount]);
  const railOpen = shown && !expanded;
  const pulse = useAttentionPulse(list.newestAt, !open);
  return (
    <>
      {expanded ? (
        <button
          type="button"
          aria-label="Back to the rail"
          tabIndex={-1}
          data-testid="planner-full-backdrop"
          className="fixed top-0 left-0 right-0 bottom-0 z-40 cursor-default"
          style={{ background: "rgba(0, 0, 0, 0.45)" }}
          onClick={back}
        />
      ) : null}
      <aside
        aria-label="Planner and activity"
        data-testid="planner-rail"
        data-expanded={expanded ? "true" : "false"}
        className={
          !shown
            ? "hidden"
            : expanded
              ? "fixed z-40 flex flex-col"
              : "flex-shrink-0 flex flex-col h-full min-h-0"
        }
        style={
          expanded
            ? { top: "5vh", bottom: "5vh", left: "4vw", right: "4vw" }
            : { width }
        }
      >
        <Panel
          padding={false}
          spacing="p-0"
          rounded={expanded ? "rounded-xl" : "rounded-none"}
          className="flex flex-col h-full min-h-0 overflow-hidden"
        >
          {/* The board's head: its title, Pause all and ✕ (no bar under
              the tabs; the Lead tab goes straight into the chat). */}
          <div
            className="flex-shrink-0 flex flex-row items-center justify-between gap-2 px-4 pt-4"
            data-testid="planner-rail-head"
          >
            <h2
              className={`text-base font-semibold truncate ${strong}`}
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Planner and activity
            </h2>
            <div className="flex flex-row items-center gap-2 flex-shrink-0">
              {pauseAll.can ? (
                <Button2
                  size="sm"
                  onClick={pauseAll.toggle}
                  ariaLabel={
                    pauseAll.paused ? "Resume all bots" : "Pause all bots"
                  }
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FontAwesomeIcon
                      icon={pauseAll.paused ? "play" : "pause"}
                      className="h-3 w-3"
                    />
                    {pauseAll.paused ? "Resume all" : "Pause all"}
                  </span>
                </Button2>
              ) : null}
              {/* The full view opens by itself when the Lead needs the
                  room; from there this goes back to the rail. */}
              {expanded ? (
                <ButtonIcon3
                  icon="compress"
                  ariaLabel="Back to the rail"
                  tooltip="Back to the rail"
                  onClick={back}
                />
              ) : null}
              <Button3
                size="sm"
                ariaLabel="Close the Planner"
                className="font-medium"
                onClick={() => {
                  setOpen(false);
                  setOverEditor(false);
                  setFull(false);
                }}
              >
                ✕
              </Button3>
            </div>
          </div>
          <div
            className="px-4 pt-3 pb-3 flex-shrink-0"
            // In the full view the tabs keep the rail's width.
            style={expanded ? { maxWidth: 432 } : undefined}
          >
            <SegmentedControl
              block
              // A small window's rail is narrower: the smaller tabs fit.
              size={width >= 380 ? "md" : "sm"}
              ariaLabel="Planner views"
              className="w-full"
              value={tab}
              onChange={setTab}
              options={[
                { value: "lead", label: "Lead" },
                {
                  value: "inbox",
                  label: (
                    <span className="flex flex-row items-center gap-1.5">
                      Inbox
                      {count ? <Tag3 text={String(count)} /> : null}
                    </span>
                  ),
                },
                { value: "running", label: "Running" },
                { value: "history", label: "History" },
              ]}
            />
          </div>
          <OpenJobContext.Provider value={openHere}>
            {leadOn ? (
              <PlannerLead
                request={request}
                current={current}
                leads={leads}
                hidden={tab !== "lead"}
                expanded={expanded}
                onWantsFull={setWantsFull}
                onExpand={openFull}
                latest={latest}
                onBack={back}
                leadProps={doors}
                sendRequest={send}
              />
            ) : null}
          </OpenJobContext.Provider>
          {tab === "lead" ? null : (
            <div
              className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-4 px-4 py-3"
              data-testid={`planner-tab-${tab}`}
            >
              {tab === "inbox" ? (
                <NeedsYouSection
                  list={list}
                  contacts={contacts}
                  bots={bots}
                  onOpen={openHere}
                />
              ) : (
                <>
                  {/* History: past chats first (each opens in a window),
                      then the jobs that ended. */}
                  {tab === "history" ? (
                    <PlannerChats
                      threads={chats}
                      leads={leads}
                      onOpen={openPast}
                    />
                  ) : null}
                  <PlannerJobs
                    kind={tab}
                    jobs={tab === "running" ? jobs.running : jobs.history}
                    dashboards={dashboards}
                    onOpen={openHere}
                    // Past chats above: no "nothing here" under them.
                    quiet={tab === "history" && chats.length > 0}
                  />
                </>
              )}
            </div>
          )}
          {/* Message the lead from any tab (the Lead has its own box). */}
          {tab === "lead" ? null : (
            <RailComposer name={lead.name} onSend={sendToLead} />
          )}
        </Panel>
      </aside>
      {past ? (
        <OpenJobContext.Provider value={openFromPast}>
          <LeadWorkspace
            key={past.seq}
            {...doors}
            layout="modal"
            request={past}
            onClose={() => setPast(null)}
          />
        </OpenJobContext.Provider>
      ) : null}
      <JobSheet
        sheet={sheet}
        right={railOpen ? width : 0}
        dashboards={dashboards}
        onClose={closeSheet}
      />
      {!open && !editing && !hideLauncher ? (
        <PlannerLauncher
          name={lead.name}
          line={launcherLine(list.needs) || leadLine}
          count={count}
          pulse={pulse}
          onOpen={() => setOpen(true)}
        />
      ) : null}
    </>
  );
};

export default PlannerRail;
