import React, { useEffect, useRef, useState } from "react";
import { LeadWorkspace } from "../LeadWorkspace/LeadWorkspace";
import { defaultLeadRequest } from "./plannerRailView";

/**
 * PlannerLead — the Planner rail's Lead tab (DASH-291): the Lead
 * conversation (LeadWorkspace, rail layout) that used to open as a window.
 *
 * Who it's with: what was last asked for (a door's request — Create, Build
 * with AI, Change with AI, a notification's conversation, Add bot's "Let
 * Planner walk me through it", ⌘N), else the shown dashboard's lead (the
 * Dash Lead on a page or a dashboard without one). Another dashboard: it
 * follows to that dashboard's lead, unless a conversation is open — then
 * it stays (the conversation is in Recents either way).
 *
 * Stays mounted while another tab shows or the rail is closed, so a
 * conversation and its build carry on.
 *
 * @param {object|null} request  the newest door's request ({ seq, … })
 * @param {string|null} current  the dashboard shown
 * @param {object[]} leads  every team lead (listLeads)
 * @param {boolean} hidden
 * @param {boolean} expanded  the rail's full view
 * @param {(wants) => void} onWantsFull
 * @param {() => void} onBack  the Lead's own close: back from the full view
 * @param {object} leadProps  LeadWorkspace's door callbacks (onOpenPage, …)
 * @param {{ text, seq }|null} sendRequest  a message from the rail's
 *   composer
 * @param {() => void} onExpand  the rail's full view (an output opened
 *   from the chat shows there)
 * @param {string} [panelLead]  the name in the panel's head (DASH-330):
 *   the chat doesn't say it again when it's with that lead
 * @param {object} [latest]  each lead's newest chat ({ [leadKey]: id }):
 *   the Lead opens straight into it (DASH-308)
 */
const PlannerLeadView = ({
  request = null,
  current = null,
  leads = [],
  hidden = false,
  expanded = false,
  onWantsFull,
  onBack,
  leadProps = {},
  sendRequest = null,
  onExpand,
  latest = null,
  panelLead = null,
}) => {
  const [asked, setAsked] = useState(request);
  const [active, setActive] = useState(false);
  const seq = request ? request.seq : null;
  useEffect(() => {
    if (request) setAsked(request);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);
  const shown = useRef(current);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    if (!activeRef.current) setAsked(null);
  }, [current]);
  // A conversation opened in it (from the launcher, Recents or a
  // starter) stays when another dashboard shows: the request it's on is
  // kept while one is open.
  const lastReq = useRef(null);
  const req =
    asked ||
    (active && lastReq.current) ||
    defaultLeadRequest(leads, current, latest || {});
  lastReq.current = req;
  return (
    <div
      className={hidden ? "hidden" : "flex-1 min-h-0 flex flex-col"}
      data-testid="planner-lead"
    >
      <LeadWorkspace
        key={req.seq}
        {...leadProps}
        layout="rail"
        request={req}
        expanded={expanded}
        onActiveChange={setActive}
        onWantsFull={onWantsFull}
        onExpand={onExpand}
        onClose={onBack}
        sendRequest={sendRequest}
        panelLead={panelLead}
      />
    </div>
  );
};

// Re-drawn only when what it's given changes, not on every stage render.
export const PlannerLead = React.memo(PlannerLeadView);

export default PlannerLead;
