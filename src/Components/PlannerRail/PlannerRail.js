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
import { useRecentRuns } from "../Bots/BotNotifications/useRecentRuns";
import {
  dashboardNames,
  useSeenAt,
} from "../Bots/BotNotifications/BotNotificationsPanel";
import { NeedsYouSection } from "../Bots/BotNotifications/NeedsYouSection";
import { ActivitySection } from "../Bots/BotNotifications/ActivitySection";
import { openPlace } from "../Bots/BotNotifications/notificationPlaces";
import { useJobs } from "../../hooks/useJobs";
import { jobIndex } from "../Jobs/jobText";
import { OpenJobContext } from "../Jobs/openJobContext";
import { PlannerLead } from "./PlannerLead";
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
import { launcherLine, railJobs, railLead } from "./plannerRailView";

const EMPTY = [];

/**
 * PlannerRail — the Planner beside the dashboard (DASH-291, the mockup's
 * Main screen and dash-react's Screens/Main and Planner): one rail with
 * Lead / Inbox / Running / History, a launcher when it's closed, and a job
 * sheet over the dashboard.
 *
 * - Lead: the Lead conversation (PlannerLead), which used to open as a
 *   window. "Full view" opens it large over the app (its conversations and
 *   outputs as columns); it opens there by itself when the conversation
 *   needs the room (a way of making something, the wizard's Looks step,
 *   expanded outputs), and "Back to the rail" brings it back.
 * - Inbox: what needs you, from every dashboard (NeedsYouSection).
 * - Running: jobs going and queued, with Stop. History: jobs that ended,
 *   then what the bots did (ActivitySection). This dashboard's or all.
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
 * @param {number} launcherBottom  px from the bottom for the launcher
 * @param {object} leadProps  LeadWorkspace's door callbacks
 */
export const PlannerRail = ({
  request = null,
  editing = false,
  launcherBottom = 20,
  leadProps = {},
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
  const [scope, setScope] = useState("here");
  const [sheet, setSheet] = useState(null);
  // A message from the composer under Inbox, Running or History.
  const [send, setSend] = useState(null);
  const pauseAll = usePauseAll();
  const width = railWidth(useWindowWidth());

  const seenAt = useSeenAt(!(open && tab === "inbox"));
  const {
    needs: allNeeds,
    contacts,
    bots,
    leads,
    recentJobs,
  } = useNeedsYou({ current, dashboards, seenAt });
  const list = useNeedsList(allNeeds);
  const runs = useRecentRuns();
  const jobsBy = useMemo(() => jobIndex(recentJobs), [recentJobs]);
  const lead = railLead(leads, current);
  const { jobs: openJobs } = useJobs(null, { open: true });
  const { jobs: ended } = useJobs(null, {
    limit: 50,
    skip: !(open && tab === "history"),
  });
  const jobs = useMemo(
    () => railJobs({ open: openJobs, ended, current, scope }),
    [openJobs, ended, current, scope],
  );

  // Another dashboard: its jobs.
  useEffect(() => setScope("here"), [current]);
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
              const fn = propsRef.current[k];
              return fn ? fn(...args) : undefined;
            }
          : v;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doorKeys, doorDashboards]);
  const sendToLead = useCallback((text) => {
    setTab("lead");
    setSend({ text, seq: Date.now() });
  }, []);

  const count = list.needs.length;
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
          <PanelHeader
            title="Planner and activity"
            actions={
              <>
                {pauseAll.can ? (
                  <Button2
                    size="sm"
                    onClick={pauseAll.toggle}
                    ariaLabel={
                      pauseAll.paused ? "Resume all bots" : "Pause all bots"
                    }
                  >
                    <FontAwesomeIcon
                      icon={pauseAll.paused ? "play" : "pause"}
                      className="h-3 w-3"
                    />
                    {pauseAll.paused ? "Resume all" : "Pause all"}
                  </Button2>
                ) : null}
                {tab === "lead" ? (
                  <ButtonIcon3
                    icon={expanded ? "compress" : "expand"}
                    ariaLabel={expanded ? "Back to the rail" : "Full view"}
                    tooltip={expanded ? "Back to the rail" : "Full view"}
                    onClick={() => (expanded ? back() : setFull(true))}
                  />
                ) : null}
                <ButtonIcon3
                  icon="xmark"
                  ariaLabel="Close the Planner"
                  onClick={() => {
                    setOpen(false);
                    setOverEditor(false);
                    setFull(false);
                  }}
                />
              </>
            }
          />
          <div
            className="px-4 pt-3 pb-1 flex-shrink-0"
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
                <PlannerJobs
                  kind={tab}
                  jobs={tab === "running" ? jobs.running : jobs.history}
                  scope={scope}
                  hasDashboard={current != null}
                  onScope={setScope}
                  onOpen={openHere}
                  after={
                    tab === "history" ? (
                      <ActivitySection
                        runs={runs}
                        bots={bots}
                        dashboards={dashboards}
                        current={current}
                        jobsBy={jobsBy}
                        scope={scope}
                        onOpen={openHere}
                      />
                    ) : null
                  }
                />
              )}
            </div>
          )}
          {/* Message the lead from any tab (the Lead has its own box). */}
          {tab === "lead" ? null : (
            <RailComposer name={lead.name} onSend={sendToLead} />
          )}
        </Panel>
      </aside>
      <JobSheet
        sheet={sheet}
        right={railOpen ? width : 0}
        dashboards={dashboards}
        onClose={closeSheet}
      />
      {!open && !editing ? (
        <PlannerLauncher
          name={lead.name}
          line={launcherLine(list.needs)}
          count={count}
          bottom={launcherBottom}
          pulse={pulse}
          onOpen={() => setOpen(true)}
        />
      ) : null}
    </>
  );
};

export default PlannerRail;
