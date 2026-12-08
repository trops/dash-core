import React, { useEffect, useRef, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  SectionLabel,
  SettingsModal,
  StatusBadge,
  Table,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { triggerSummary } from "../Bots/teamUtils";
import { TeamJobSettings } from "../Bots/TeamJobSettings";
import { TeamSetupChecklist } from "../Bots/TeamSetupChecklist";
import { TeamSettingsPanel } from "../Bots/TeamSettingsForm";
import { TeamSkills } from "../Bots/TeamSkills";
import { TeamSetupBadge, TeamSetupBanner } from "../Bots/TeamSetupBanner";
import { TeamNeedsYouCards } from "../Jobs/NeedsYouCards";
import { DetailSection } from "./ManageLayout";
import { TeamIcon } from "./TeamIcon";

const howItRuns = (bot) =>
  bot && bot.system === "dash-team" ? bot.summary || "" : triggerSummary(bot);

/**
 * The top of a team's settings (DASH-297, the mockup): the team's square
 * icon, "Team settings", its name (with its setup badge), and its buttons.
 */
export const TeamSettingsHeader = ({ name, badge = null, actions = null }) => {
  return (
    <div
      className="flex flex-row items-center gap-3 pb-4 min-w-0"
      data-testid="team-settings-header"
    >
      <TeamIcon large />
      <div className="flex-1 min-w-0 flex flex-col">
        <SectionLabel text="Team settings" />
        <span className="flex flex-row items-center gap-2 min-w-0">
          <h1 className="text-xl font-semibold truncate">{name}</h1>
          {badge}
        </span>
      </div>
      {actions ? (
        <div className="flex flex-row flex-wrap items-center gap-2 flex-shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
};

/** "Nothing waiting on you." — a Needs you section with nothing in it. */
export const NothingWaiting = () => {
  const { muted } = useConfigTokens();
  return (
    <span className={`text-sm ${muted}`} data-testid="nothing-waiting">
      Nothing waiting on you.
    </span>
  );
};

/**
 * TeamOverview — a team's settings on Settings › Bots (DASH-297; before it,
 * lead-workspace release 5 frames 23 and 26, DASH-120): flat sections
 * separated by thin lines, never a box in a box.
 *
 *   Header      the team, Open conversation (its lead), Open dashboard
 *   Needs you   what the team waits on you for, answered here (DASH-124)
 *   Set up      the checklist (its bots' required settings, Check setup,
 *               repo checks, a self-test), only while a step is left;
 *               all done, "Check setup and self-test" under How jobs run
 *               brings it back
 *   Work        the team's shared settings (DASH-57)
 *   How jobs run  one job at a time, the standard handoff, MCP (DASH-81,
 *               DASH-101, DASH-244)
 *   Team skills (DASH-275)
 *   Bots        each bot's how it runs, status and this month; a row
 *               opens its settings window
 *
 * Lone bots and "Dashboards with no bots" have no team settings: their
 * Needs you (or setup banner) and the table.
 *
 * @param {object} team  a botsTree() team
 * @param {(id) => string} statusOf
 * @param {(id) => string} spentOf   this month, e.g. "$1.20"
 * @param {object[]} [approvals]  pending tool approvals (else read live)
 * @param {(botId, tab?) => void} onPickBot  opens the bot's window
 * @param {(teamKey) => void} [onPickTeam]  a dashboard with no bots
 * @param {() => void} onOpenConversation
 * @param {(workspace) => void} [onOpenDashboard]
 * @param {object|null} [setup]  the team's setup status when it isn't ready
 *   (teamSetupStatus, DASH-119): a badge by its name
 * @param {*} [setupFocus]  a new value shows and scrolls to the team's Set
 *   up checklist (Team setup from the Bots view, a fresh install; DASH-118)
 * @param {(botId) => void} [onOpenBotSettings]  a bot's Settings
 * @param {() => void} [onBotsChanged]  a bot's settings were saved here
 * @param {(dirty: boolean) => void} [onDirtyChange]  unsaved settings here
 * @param {(section) => void} [onOpenSettings]  "mcp-server" (DASH-244)
 */
export const TeamOverview = ({
  team,
  statusOf = () => "Idle",
  spentOf = () => "",
  approvals = null,
  onPickBot = () => {},
  onPickTeam = null,
  onOpenConversation = () => {},
  onOpenDashboard = null,
  setup = null,
  onOpenBotSettings = null,
  setupFocus = null,
  onBotsChanged = null,
  onDirtyChange = null,
  onOpenSettings = null,
  // { saveAll(), discardAll() } for the host (DASH-297).
  controlRef = null,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  // Its unsaved settings: the checklist's bot cards and Work, apart.
  const [setupDirty, setSetupDirty] = useState(false);
  const [workDirty, setWorkDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const setupSave = useRef(null);
  const workSave = useRef(null);
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  useEffect(() => {
    if (dirtyRef.current) dirtyRef.current(setupDirty || workDirty);
  }, [setupDirty, workDirty]);
  // Every setup step done: the checklist hides until it's asked for.
  const [setupDone, setSetupDone] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const workspaceKey = team && team.workspace ? String(team.workspace.id) : "";
  useEffect(() => {
    setShowSetup(false);
  }, [workspaceKey]);
  // Team setup (DASH-118): its checklist shown and in view.
  const setupRef = useRef(null);
  useEffect(() => {
    if (setupFocus == null) return;
    setShowSetup(true);
    const el = setupRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "start" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupFocus]);
  if (!team) return null;
  const isEmpty = team.kind === "empty";
  const lead = team.lead;
  const hasSetup = team.kind === "team" && !!team.workspace;
  const title = isEmpty ? "Dashboards with no bots" : team.name;

  const nameCell = (label, onClick) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`text-left text-sm font-medium ${strong}`}
    >
      {label}
    </button>
  );
  const columns = isEmpty
    ? [
        {
          key: "name",
          label: "Dashboard",
          render: onPickTeam
            ? (v, row) => nameCell(v, () => onPickTeam(row.key))
            : undefined,
        },
        { key: "runs", label: "Bots" },
        { key: "status", label: "Status" },
        { key: "cost", label: "This month" },
      ]
    : [
        {
          key: "name",
          label: "Bot",
          render: (v, row) => nameCell(v, () => onPickBot(row.id)),
        },
        { key: "runs", label: "How it runs" },
        { key: "status", label: "Status" },
        { key: "cost", label: "This month" },
      ];
  const data = isEmpty
    ? team.dashboards.map((d) => ({
        id: d.id,
        key: `team:${d.id}`,
        name: d.name,
        runs: "No bots yet",
        status: d.lead ? "Lead idle" : "No lead",
        cost: "$0",
      }))
    : (team.allMembers || []).map((b) => ({
        id: b.id,
        name: b.name || "Untitled bot",
        runs: howItRuns(b),
        status: statusOf(b.id),
        cost: spentOf(b.id),
      }));
  const tableHelp = isEmpty
    ? "Each has a lead, ready when you add a bot. Pick one for its team settings."
    : team.kind === "lone"
      ? "You talk to each of these directly. Pick one for its settings window."
      : `Talk to this team through ${lead ? lead.name : "its lead"}. Pick a bot for its settings window.`;

  const dirty = setupDirty || workDirty;
  // One Save / Discard for the whole team page (DASH-297, the mockup's
  // footer): the setup checklist's bot cards and Work together.
  const saveAll = async () => {
    setSaving(true);
    try {
      if (setupSave.current) await setupSave.current.save();
      if (workSave.current) await workSave.current.save();
    } finally {
      setSaving(false);
    }
  };
  const discardAll = () => {
    if (setupSave.current) setupSave.current.discard();
    if (workSave.current) workSave.current.discard();
  };
  // The host's handle (BotsPage's "Discard unsaved changes?").
  if (controlRef) controlRef.current = { saveAll, discardAll };

  return (
    <div
      className={`flex flex-col flex-1 min-h-0 ${strong}`}
      data-testid="team-overview"
    >
      <div
        className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2"
        data-testid="team-overview-scroll"
      >
        <TeamSettingsHeader
          name={title}
          badge={<TeamSetupBadge status={setup} />}
          actions={
            <>
              {lead ? (
                <Button2
                  title="Open conversation"
                  onClick={onOpenConversation}
                />
              ) : null}
              {team.workspace && onOpenDashboard ? (
                <Button2
                  title="Open dashboard"
                  onClick={() => onOpenDashboard(team.workspace)}
                />
              ) : null}
            </>
          }
        />
        {isEmpty ? null : (
          <DetailSection title="Needs you" testId="team-needs-section">
            {/* Cards with their buttons, answered here (DASH-124). */}
            <TeamNeedsYouCards
              workspaceId={team.workspace ? team.workspace.id : null}
              bots={[...(lead ? [lead] : []), ...(team.allMembers || [])]}
              approvals={approvals}
              testId="team-needs"
              empty={<NothingWaiting />}
            />
          </DetailSection>
        )}
        {hasSetup ? (
          // Set up this team (DASH-120), while a step is left; Team setup
          // lands here (DASH-118).
          <div ref={setupRef} data-testid="team-setup">
            <TeamSetupChecklist
              key={String(team.workspace.id)}
              workspaceId={team.workspace.id}
              bots={team.allMembers || []}
              onOpenBotSettings={onOpenBotSettings}
              onBotsChanged={onBotsChanged}
              onDirtyChange={setSetupDirty}
              flat
              teamSettingsApart
              open={showSetup}
              onHide={() => setShowSetup(false)}
              onDoneChange={setSetupDone}
              saveRef={setupSave}
            />
          </div>
        ) : (
          // Not set up yet (DASH-119): what each bot needs, and the first
          // one's Settings. Nothing (no line either) once it is.
          <div className={`empty:hidden border-t py-4 ${hairline}`}>
            <TeamSetupBanner
              status={setup}
              onFinish={
                onOpenBotSettings
                  ? (first) => onOpenBotSettings(first.botId)
                  : null
              }
            />
          </div>
        )}
        {hasSetup ? (
          // The team's shared settings (DASH-57), when it declares some.
          <TeamSettingsPanel
            key={`work-${team.workspace.id}`}
            workspaceId={team.workspace.id}
            onDirtyChange={setWorkDirty}
            flat
            hideSave
            ref={workSave}
          />
        ) : null}
        {hasSetup ? (
          <TeamJobSettings
            workspaceId={team.workspace.id}
            onOpenMcpSettings={
              onOpenSettings ? () => onOpenSettings("mcp-server") : null
            }
            flat
          >
            {setupDone && !showSetup ? (
              <div
                className="flex flex-row flex-wrap items-center gap-3 py-2"
                data-testid="setup-done-row"
              >
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="text-sm font-semibold">Setup</span>
                  <span className={`text-xs ${muted}`}>
                    Every setup step is done.
                  </span>
                </span>
                <Button3
                  title="Check setup and self-test"
                  size="sm"
                  onClick={() => setShowSetup(true)}
                />
              </div>
            ) : null}
          </TeamJobSettings>
        ) : null}
        {hasSetup ? <TeamSkills workspaceId={team.workspace.id} flat /> : null}
        <DetailSection
          title={isEmpty ? "Dashboards" : "Bots on this team"}
          help={tableHelp}
          testId="team-bots-section"
        >
          <Table
            columns={columns}
            data={data}
            sortable={false}
            compact
            onRowClick={
              isEmpty
                ? onPickTeam
                  ? (row) => onPickTeam(row.key)
                  : null
                : (row) => onPickBot(row.id)
            }
          />
        </DetailSection>
      </div>
      {hasSetup ? (
        // One Save / Discard for the whole page (the mockup's footer).
        <div data-testid="team-save-bar">
          <SettingsModal.Footer
            padding="px-7 py-3"
            note="Click a team for its settings. Click a bot to open its own settings window."
          >
            <span
              className={`text-sm ${dirty ? strong : muted}`}
              data-testid="team-changes"
              role="status"
            >
              {dirty ? "Unsaved changes" : "No unsaved changes"}
            </span>
            <Button2
              title="Discard"
              disabled={!dirty || saving}
              onClick={discardAll}
            />
            <Button
              title={saving ? "Saving…" : "Save"}
              disabled={!dirty || saving}
              onClick={saveAll}
            />
          </SettingsModal.Footer>
        </div>
      ) : null}
    </div>
  );
};

/** The Lead tag on a lead's row. */
export const LeadTag = () => (
  <StatusBadge
    state="info"
    variant="outline"
    label="Lead"
    size="xs"
    dot={false}
  />
);

export default TeamOverview;
