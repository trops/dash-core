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
  ButtonIcon3,
  FontAwesomeIcon,
  Panel,
  PanelHeader,
  SegmentedControl,
  Tag3,
} from "@trops/dash-react";
import { WorkspaceContext } from "../../Context/WorkspaceContext";
import { useNeedsYou } from "../Bots/BotNotifications/useNeedsYou";
import { useNeedsList } from "../Bots/BotNotifications/useNeedsList";
import { dashboardNames, useSeenAt } from "../Bots/BotNotifications/seenAt";
import { NeedsYouSection } from "../Bots/BotNotifications/NeedsYouSection";
import { openPlace } from "../Bots/BotNotifications/notificationPlaces";
import { useJobs } from "../../hooks/useJobs";
import { OpenJobContext } from "../Jobs/openJobContext";
import { openJobOnDashboard } from "../Jobs/jobText";
import { PlannerLead } from "./PlannerLead";
import { PlannerChats, leadChats } from "./PlannerChats";
import { useRecentEntries } from "../LeadWorkspace/leadHelpers";
import { LeadWorkspace } from "../LeadWorkspace/LeadWorkspace";
import { PlannerJobs } from "./PlannerJobs";
import { LeadDock } from "./LeadDock";
import {
  railWidth,
  useAttentionPulse,
  useNotificationRequests,
  usePlannerOpen,
  useWindowWidth,
} from "./usePlannerOpen";
import { RailComposer } from "./RailComposer";
import {
  busyDashboards,
  dockLeads,
  latestChats,
  leadPlace,
  railJobs,
  railLead,
} from "./plannerRailView";
import { BotFace } from "../Bots/BotFace";
import { useAboutJob } from "./useAboutJob";
import { useDashLead } from "./useDashLead";
import { useLeadModel } from "./useLeadModel";
import { WidthGrip, usePanelWidth } from "../Home/panelWidth";

const EMPTY = [];

// The theme insets a panel's title 8px past the tabs and the chat under it.
const HEAD_CSS =
  "html .lead-head .dr-panel-head.dr-panel-head{padding-left:16px!important}";

/**
 * PlannerRail — the team lead's panel beside the screen (DASH-291; the
 * lead in the right sidebar, DASH-330, lead-workspace.md Release 7b): the
 * thin right sidebar with every team's lead (LeadDock) on every screen, and
 * the panel it opens, titled with the lead's name, with the same four tabs
 * in every state: Lead / Inbox / Running / History.
 *
 * - Lead: straight into the Lead conversation (PlannerLead; the board has
 *   no bar of switches under the tabs, DASH-308). It opens large over the
 *   app (its conversations and outputs as columns) by itself when the
 *   conversation needs the room (a way of making something, the wizard's
 *   Looks step, an output opened from the chat), and "Back to the rail"
 *   brings it back.
 * - Inbox: what needs you, from every dashboard (NeedsYouSection).
 * - Running: the shown dashboard's jobs going and queued (every one's
 *   where no dashboard shows), as rows; none: "Nothing running".
 *   History: your past Lead chats (each opens in a window over the app,
 *   DASH-308), then the filter and the jobs that ended; none: "No jobs
 *   yet". The tabs never come and go with data.
 * - Opening a job goes through one callback, `openHere`: the Jobs page at
 *   that job (and its step), not a sheet over the dashboard (John,
 *   2026-12-15: DASH-308's job sheet added little).
 *
 * Every door that opened the Lead opens the panel on it (`request`). The
 * sidebar shows in the dashboard editor too (the screen map draws it on
 * every screen; C9); a door there opens the Lead in its full view over the
 * editor, as the window was.
 *
 * Renders outside any Workspace: WorkspaceContext gives the dashboard
 * shown and the list (DashboardStage's dock context).
 *
 * @param {object|null} request  the newest door's request ({ seq, … })
 * @param {boolean} editing  the dashboard is being edited
 * @param {object} leadProps  LeadWorkspace's door callbacks
 * @param {object[]} [folders]  the dashboards' folders (the left nav's order)
 */
export const PlannerRail = ({
  request = null,
  editing = false,
  leadProps = {},
  folders = EMPTY,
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
  // A message from the composer under Inbox, Running or History.
  const [send, setSend] = useState(null);
  const windowWidth = useWindowWidth();
  // Wide enough to read; its edge drags it up to 60% of the window.
  const [width, setWidth, range] = usePanelWidth("dash:lead-width", {
    start: Math.max(railWidth(windowWidth), Math.min(windowWidth * 0.3, 620)),
    min: 340,
    max: Math.max(400, Math.round(windowWidth * 0.6)),
  });

  const seenAt = useSeenAt(!(open && tab === "inbox"));
  const {
    needs: allNeeds,
    contacts,
    bots,
    leads,
  } = useNeedsYou({ current, dashboards, seenAt });
  const list = useNeedsList(allNeeds);
  // A lead picked in the right sidebar (Release 7c): the panel is on it
  // while the dashboard shown stays. Another dashboard, or a door, ends it.
  const [picked, setPicked] = useState(null);
  const about =
    picked &&
    (picked.dashboardId == null ||
      (leads || []).some((l) => String(l.dashboardId) === picked.dashboardId))
      ? picked.dashboardId
      : current;
  // The Jobs screen's "Ask the lead": the panel opens on that dashboard's
  // lead, about that job (PRD AC10d).
  const { aboutJob, clear: clearAboutJob } = useAboutJob((d) => {
    setOpen(true);
    setTab("lead");
    setPicked({
      dashboardId: d.workspaceId != null ? String(d.workspaceId) : null,
      seq: Date.now(),
    });
  });
  useEffect(() => {
    setPicked(null);
    clearAboutJob();
  }, [current, clearAboutJob]);
  const dashboardLead = railLead(leads, about);
  // The head and the message box name who the chat is really with: a
  // conversation a door opened (Create's, with the Dash Lead) may not be
  // with this dashboard's lead.
  const [chatWith, setChatWith] = useState(null);
  const lead = chatWith || dashboardLead;
  const leadModel = useLeadModel(lead.botId || null, open);
  const { jobs: openJobs } = useJobs(null, { open: true, work: true });
  const { jobs: ended } = useJobs(null, {
    limit: 50,
    work: true,
    skip: !(open && tab === "history"),
  });
  const jobs = useMemo(
    // The panel is this dashboard's lead's: its jobs (every one's where no
    // dashboard shows, the Dash Lead's). Settings › Jobs lists them all.
    () => railJobs({ open: openJobs, ended, current: about, scope: "here" }),
    [openJobs, ended, about],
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
  // A door: the rail opens on the Lead.
  const seq = request ? request.seq : null;
  useEffect(() => {
    if (seq == null) return;
    setOpen(true);
    setPicked(null);
    clearAboutJob();
    setTab("lead");
    setFull(false);
    setAutoOff(false);
    if (editing) setOverEditor(true);
    if (request.say) setSend({ text: request.say, seq });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  useEffect(() => {
    if (!editing) setOverEditor(false);
  }, [editing]);
  useEffect(() => {
    if (!wantsFull) setAutoOff(false);
  }, [wantsFull]);

  // A job opens on its dashboard's Jobs screen at that job and step
  // (DASH-339, call 2 A; Settings › Jobs for a job on no dashboard);
  // anything else where it's answered.
  const openHere = useCallback(
    (place) => {
      if (place && place.jobId) {
        const known = [...(openJobs || []), ...(ended || [])].find(
          (j) => j && String(j.id) === String(place.jobId),
        );
        const workspaceId =
          place.workspaceId != null
            ? place.workspaceId
            : known
              ? known.workspaceId
              : null;
        openJobOnDashboard(place.jobId, place.stepId || null, workspaceId);
        return;
      }
      openPlace(place);
    },
    [openJobs, ended],
  );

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

  const shown = open || (editing && overEditor);
  // Over the editor it stays over it, whichever tab shows.
  const expanded =
    shown &&
    ((editing && overEditor) ||
      // Popped out, every tab shows in the window (John, 2026-12-20); only
      // the Lead's own "needs the room" opens it by itself.
      full ||
      (tab === "lead" && wantsFull && !autoOff));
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
  // Escape closes the full view (not while a dialog is over them; a folded column closes first, in
  // the Lead's own handler).
  useEffect(() => {
    if (!expanded || typeof window === "undefined") return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded, back]);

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
  // Docked, the panel is square: aurora's .dr-panel radius is !important,
  // so only an inline !important beats it (John, 2026-12-20).
  const asideRef = useRef(null);
  useEffect(() => {
    const el = asideRef.current && asideRef.current.querySelector(".dr-panel");
    if (!el) return;
    if (expanded) el.style.removeProperty("border-radius");
    else el.style.setProperty("border-radius", "0", "important");
  }, [expanded, shown]);
  // The Inbox's question card (DASH-330): Go to <dashboard> shows it, the
  // panel open on its lead; Answer here opens its Jobs screen at the
  // question's step, where it's answered (John 2026-12-18, QB).
  const goTo = useCallback((workspaceId) => {
    const fn = propsRef.current.onOpenDashboard;
    if (fn) fn(workspaceId);
  }, []);
  const answerHere = useCallback(
    ({ n }) =>
      openHere({ jobId: n.jobId, stepId: n.stepId, workspaceId: n.dashboard }),
    [openHere],
  );

  const openPast = useCallback(
    (t) =>
      setPast({
        key: t.owner || "role:dashlead",
        recentId: t.id,
        seq: `past:${t.id}:${Date.now()}`,
      }),
    [],
  );
  // A job from the past chat: the window closes, the Jobs page opens.
  const openFromPast = useCallback(
    (place) => {
      setPast(null);
      openHere(place);
    },
    [openHere],
  );
  const sendToLead = useCallback((text, pictures = null) => {
    setTab("lead");
    setSend({ text, pictures, seq: Date.now() });
  }, []);

  const count = list.needs.length;
  const close = useCallback(() => {
    setOpen(false);
    setOverEditor(false);
    setFull(false);
  }, [setOpen]);
  const railOpen = shown && !expanded;
  const pulse = useAttentionPulse(list.newestAt, !open);
  // The right sidebar's leads, and which one the open panel is on (none for
  // a door's conversation with a lead that isn't there).
  const theDashLead = useDashLead();
  const dock = useMemo(
    () =>
      dockLeads({
        leads,
        workspaces,
        folders,
        current,
        needs: list.needs,
        jobs: openJobs,
        busy: busyDashboards(contacts.running, bots, workspaces),
        dashLead: theDashLead,
        dashLeadBusy: (contacts.running || []).some(
          (r) => theDashLead && r.botId === theDashLead.id,
        ),
      }),
    [
      leads,
      workspaces,
      folders,
      current,
      list.needs,
      openJobs,
      contacts.running,
      theDashLead,
      bots,
    ],
  );
  const inDock = dock.find((l) =>
    l.key === "role:dashlead" && !lead.botId
      ? lead.name === "Dash Lead"
      : l.botId && l.botId === lead.botId,
  );
  const selected = shown && inDock ? inDock.key : null;
  // Whose lead it is, when that isn't the dashboard shown.
  const place = inDock && inDock !== dock[0] ? leadPlace(inDock) : "";
  const pick = (l) => {
    if (l.key === selected) {
      close();
      return;
    }
    clearAboutJob();
    setPicked({ dashboardId: l.dashboardId, seq: Date.now() });
    setTab("lead");
    setFull(false);
    setAutoOff(false);
    setOpen(true);
  };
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
        ref={asideRef}
        aria-label={lead.name}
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
        {expanded ? null : (
          <WidthGrip
            label={`${lead.name} width`}
            side="left"
            width={width}
            range={range}
            onChange={setWidth}
          />
        )}
        <Panel
          padding={false}
          spacing="p-0"
          rounded={expanded ? "rounded-xl" : "rounded-none"}
          className="flex flex-col h-full min-h-0 overflow-hidden"
        >
          {/* The board's head (L2): the lead's avatar and name, then ✕.
              Pause all left for Settings › Bots & teams (call 4 A, John
              2026-12-19, DASH-340); Back to the rail shows in the full
              view. */}
          {/* Not the Panel's direct child: dash-react's aurora CSS sizes a
              direct child's title 16px; the board's is 14px (DASH-330). */}
          <div className="lead-head flex-shrink-0">
            <style>{HEAD_CSS}</style>
            <PanelHeader
              testId="planner-rail-head"
              title={
                <span className="flex flex-row items-center gap-2 min-w-0">
                  <BotFace
                    bot={{
                      id: inDock ? inDock.botId : lead.botId,
                      name: lead.name,
                    }}
                    size={28}
                  />
                  <span className="truncate">{lead.name}</span>
                  {place ? (
                    <span
                      className="truncate text-xs"
                      style={{ opacity: 0.75, fontWeight: 400 }}
                    >
                      {place}
                    </span>
                  ) : null}
                  {leadModel ? (
                    <span
                      className="truncate text-xs"
                      title="The model it runs on"
                      style={{ opacity: 0.6, fontWeight: 400 }}
                    >
                      {leadModel}
                    </span>
                  ) : null}
                </span>
              }
              actions={
                <>
                  {/* The full view opens by itself when the Lead needs the
                    room; from there this goes back to the rail. */}
                  {expanded ? (
                    <ButtonIcon3
                      icon="compress"
                      ariaLabel="Back to the rail"
                      tooltip="Back to the rail"
                      tooltipSide="bottom"
                      onClick={back}
                    />
                  ) : (
                    // Pop the panel out into the full view, any tab, to
                    // read it bigger (John, 2026-12-20); its ⤡ comes back.
                    <ButtonIcon3
                      icon="expand"
                      ariaLabel="Open in a window"
                      tooltip="Open in a window"
                      tooltipSide="bottom"
                      onClick={openFull}
                    />
                  )}
                  <ButtonIcon3
                    icon="xmark"
                    ariaLabel={`Close ${lead.name}`}
                    tooltipSide="bottom"
                    onClick={close}
                  />
                </>
              }
            />
          </div>
          <div
            className="px-4 pt-1 flex-shrink-0"
            // In the full view the tabs keep the rail's width; this box, and
            // the line under it, run the whole window (John, 2026-12-24).
            style={
              expanded
                ? {
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 406px)",
                  }
                : undefined
            }
          >
            <SegmentedControl
              block
              // A small window's rail is narrower: the smaller tabs fit.
              size={width >= 380 ? "md" : "sm"}
              ariaLabel={`${lead.name} views`}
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
                picked={picked}
                leads={leads}
                hidden={tab !== "lead"}
                expanded={expanded}
                onWantsFull={setWantsFull}
                onExpand={openFull}
                latest={latest}
                onBack={back}
                leadProps={doors}
                sendRequest={send}
                panelLead={lead.name}
                aboutJob={aboutJob}
                onWith={setChatWith}
              />
            ) : null}
          </OpenJobContext.Provider>
          {tab === "lead" ? null : (
            <div
              className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-4 px-4 py-3"
              data-testid={`planner-tab-${tab}`}
              // Popped out, the list reads in a centered column.
              style={
                expanded
                  ? { width: "100%", maxWidth: 760, margin: "0 auto" }
                  : undefined
              }
            >
              {tab === "inbox" ? (
                <NeedsYouSection
                  list={list}
                  contacts={contacts}
                  bots={bots}
                  onOpen={openHere}
                  dashboards={dashboards}
                  onGoTo={goTo}
                  onAnswer={answerHere}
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
                    onOpen={openHere}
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
      {/* The thin right sidebar: every team's lead, on every screen. */}
      <LeadDock
        leads={dock}
        selected={selected}
        pulse={pulse && !shown}
        onPick={pick}
      />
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
    </>
  );
};

export default PlannerRail;
