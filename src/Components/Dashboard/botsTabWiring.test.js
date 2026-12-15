/**
 * Static wiring pins for bot teams (bot-teams PRD TEAM-001):
 *  - Dashboard settings has a Team page rendering this dashboard's team
 *  - DashboardStage passes the dashboards list to Dashboard Config, and the
 *    current dashboard (+ list) to the assistant dock via WorkspaceContext,
 *    so the Bot Activity panel can create bots on the dashboard you're on.
 */
const fs = require("fs");
const path = require("path");

const modalSrc = fs.readFileSync(
  path.join(__dirname, "DashboardConfigModal.js"),
  "utf8",
);
const stageSrc = fs.readFileSync(
  path.join(__dirname, "DashboardStage.js"),
  "utf8",
);

describe("Dashboard settings — Team page", () => {
  it("imports and renders TeamPage for this dashboard", () => {
    // DASH-334 (screen map mark 16): the Bots page is Team.
    expect(modalSrc).toMatch(
      /import \{ TeamPage \} from "\.\/SettingsPages\/TeamPage"/,
    );
    expect(modalSrc).toMatch(
      /<TeamPage\s+workspace=\{workspace\}\s+workspaces=\{workspaces\}\s+onOpenBotsView=\{onOpenBotsView\}\s+saveRef=\{teamSave\}\s+onChangeCount=\{setTeamChanges\}\s*\/>/,
    );
    // Every dashboard, for the bot window's "Used in" (DASH-323).
    expect(stageSrc).toMatch(
      /<DashboardConfigModal[\s\S]*?workspaces=\{workspaceConfig\}[\s\S]*?onOpenBotsView=\{\(\) => \{/,
    );
  });
});

describe("DashboardStage — Bots view wiring (TEAM-011)", () => {
  it("loads the team once and feeds the team strip (its badge) and the Bots view", () => {
    expect(stageSrc).toMatch(
      /useTeamBots\(workspaceSelected\?\.id \?\? null\)/,
    );
    // DASH-290: the attention badge moved from the header to the strip.
    expect(stageSrc).toMatch(
      /<TeamStrip\s+workspace=\{workspaceSelected\}\s+team=\{team\}/,
    );
    expect(stageSrc).toMatch(
      /stageMode === "bots" \? \([\s\S]{0,200}<WorkflowView/,
    );
  });

  it("offers the Bots view in preview and in popouts (B3), never in edit mode", () => {
    expect(stageSrc).toMatch(
      /onStageModeChange=\{\s*popout \|\| previewMode\s*\?[\s\S]{0,200}setStageMode\(mode\)[\s\S]{0,120}:\s*null\s*\}/,
    );
    expect(stageSrc).toMatch(
      /\(popout \|\| previewMode\) && workspaceSelected/,
    );
    // Team data loads in popouts too; the lead is still only ensured in the
    // main window.
    expect(stageSrc).toMatch(
      /useTeamBots\(workspaceSelected\?\.id \?\? null\)/,
    );
    expect(stageSrc).toMatch(
      /if \(popout \|\| !workspaceSelected \|\| !workspaceSelectedIsSaved\) return/,
    );
  });

  it("entering edit mode returns to the dashboard", () => {
    expect(stageSrc).toMatch(
      /setPreviewMode\(false\);\s*setStageMode\("dashboard"\);/,
    );
  });

  it("Dashboard settings' Open workflow opens the Workflow screen with no bot window (DASH-323)", () => {
    // An earlier focus (the Bot monitor's) is dropped, so the Workflow
    // screen mounts without reopening that bot's window.
    expect(stageSrc).toMatch(
      /onOpenBotsView=\{\(\) => \{[\s\S]*?setIsConfigModalOpen\(false\);[\s\S]*?setBotsFocus\(null\);[\s\S]*?\[workspaceSelected\.id\]: "bots",/,
    );
    // The Bot monitor's Open in Bots view still focuses its bot.
    expect(stageSrc).toMatch(/focusBot\(workspaceSelected\.id, botId, tab\);/);
  });

  it("Dashboard Config's Open in Bots view leaves edit mode through its guard", () => {
    expect(stageSrc).toMatch(
      /onOpenBotsView=\{\(\) => \{[\s\S]*?setIsConfigModalOpen\(false\);[\s\S]*?handleToggleEditMode\(\);/,
    );
  });
});

describe("DashboardStage — bot teams wiring", () => {
  it("makes sure an opened dashboard has its idle team lead (TEAM-002)", () => {
    expect(stageSrc).toMatch(
      /bots\.ensureLead\(\s*workspaceSelected\.id,\s*workspaceSelectedSavedName \|\| workspaceSelected\.name/,
    );
    // Checked again when the saved name changes: the lead renames with it.
    expect(stageSrc).toMatch(
      /workspaceSelectedIsSaved,\s*workspaceSelectedSavedName,\s*\]\);/,
    );
    // Never from a popped-out widget window.
    expect(stageSrc).toMatch(
      /if \(popout \|\| !workspaceSelected \|\| !workspaceSelectedIsSaved\) return/,
    );
  });

  it("wraps the assistant dock in WorkspaceContext (current dashboard + list)", () => {
    expect(stageSrc).toMatch(
      /<WorkspaceContext\.Provider\s+value=\{dockWorkspaceContext\}\s*>[\s\S]{0,400}<PlannerRail/,
    );
    expect(stageSrc).toMatch(/workspaceData: workspaceSelected/);
    expect(stageSrc).toMatch(/workspaces: workspaceConfig/);
  });
});

describe("DashboardStage — Bot monitor hand-off (TEAM-011 B3)", () => {
  it("gives the dock openBotsView and openBotSettings", () => {
    expect(stageSrc).toMatch(
      /workspaceData: workspaceSelected,\s*workspaces: workspaceConfig,\s*openBotsView,\s*openBotSettings,/,
    );
  });

  it("switches in place for the dashboard you're viewing, else pops it out", () => {
    expect(stageSrc).toMatch(
      /String\(workspaceId\) === String\(workspaceSelected\.id\) &&\s*previewMode/,
    );
    expect(stageSrc).toMatch(
      /window\.mainApi\.popout\.open\(workspaceId, \{\s*view: "bots",\s*botId,\s*tab,\s*\}\)/,
    );
  });

  it("a popout can start in Bots mode on a bot, and be re-focused", () => {
    expect(stageSrc).toMatch(/popoutView = null,/);
    expect(stageSrc).toMatch(/popoutBotId = null,/);
    expect(stageSrc).toMatch(/popout\.onShowBots\(/);
    expect(stageSrc).toMatch(/focus=\{botsFocus\}/);
  });

  // Settings › Bots no longer exists — the old hand-off opened nothing.
  it("a bot opens in the bot page modal; bot settings opens it on Settings (NAV-016 AC5)", () => {
    expect(stageSrc).toMatch(
      /window\.addEventListener\("dash:open-bot", handler\)/,
    );
    expect(stageSrc).toMatch(
      // Its Activity unless asked otherwise (no conversation, release 6b).
      // A section of its settings to show too (DASH-115).
      /setBotPageRequest\(\{\s*botId: d\.botId,\s*tab: d\.tab \|\| "activity",/,
    );
    expect(stageSrc).toMatch(
      /openBotSettings = useCallback\(\(botId\) => \{\s*if \(botId\) setBotPageRequest\(\{ botId, tab: "settings" \}\);/,
    );
    expect(stageSrc).toMatch(
      /<BotPageModal\s+request=\{botPageRequest\}\s+onClose=\{\(\) => setBotPageRequest\(null\)\}/,
    );
    expect(stageSrc).not.toMatch(/openAppSettings\("bots"\)/);
  });
});

describe("DashboardStage — leaving the Bots view with unsaved edits (TEAM-011 gaps)", () => {
  it("tracks the Bots view's unsaved edits and hands it Settings", () => {
    expect(stageSrc).toMatch(/const botsDirtyRef = useRef\(false\)/);
    expect(stageSrc).toMatch(
      /onDirtyChange=\{\(d\) => \{\s*botsDirtyRef\.current = d;\s*\}\}/,
    );
    expect(stageSrc).toMatch(
      /onOpenSettings=\{\(section\) => openAppSettings\(section\)\}/,
    );
  });

  it("the header's Dashboard switch and edit button ask first", () => {
    expect(stageSrc).toMatch(
      /const leaveBotsGuarded = \(action\) => \{\s*if \(stageMode === "bots" && botsDirtyRef\.current\) \{\s*setPendingLeaveBots\(\(\) => action\);/,
    );
    expect(stageSrc).toMatch(
      /onStageModeChange=\{\s*popout \|\| previewMode\s*\?\s*\(mode\) =>\s*mode === "bots"\s*\?\s*setStageMode\(mode\)\s*:\s*leaveBotsGuarded\(\(\) => setStageMode\(mode\)\)/,
    );
    expect(stageSrc).toMatch(/leaveBotsGuarded\(handleToggleEditMode\)/);
    expect(stageSrc).toMatch(/title="Discard unsaved changes\?"/);
  });
});

describe("DashboardStage — another dashboard respects unsaved bot edits (TEAM-011)", () => {
  it("the left nav opens dashboards through the guard (DASH-292)", () => {
    expect(stageSrc).toMatch(
      /<DashSidebar[\s\S]*?onOpenWorkspace=\{handleOpenTabGuarded\}/,
    );
  });

  it("opening another dashboard checks layout edits, then bot edits", () => {
    expect(stageSrc).toMatch(
      /function handleOpenTabGuarded\(workspaceItem\) \{[\s\S]{0,500}setPendingNavigation\([\s\S]{0,400}if \(switchingAway\) \{\s*leaveBotsGuarded\(\(\) => handleOpenTab\(workspaceItem\)\);\s*return;\s*\}\s*handleOpenTab\(workspaceItem\);/,
    );
  });

  it("the Assistant's open command asks first too: no tab keeps the edits (DASH-292)", () => {
    expect(stageSrc).toMatch(
      /if \(ws && handleOpenTabGuardedRef\.current\)\s*handleOpenTabGuardedRef\.current\(ws\);/,
    );
  });

  it("the prompt reads neutrally (tabs too)", () => {
    expect(stageSrc).toMatch(
      /This bot's settings have changes that haven't been saved\. Discard them and continue\?/,
    );
  });
});

// Release 6b: a Dash team role's conversation (an older question to the
// Planner, from a notification) goes on with the Dash Lead.
describe("DashboardStage — role conversations open as the Dash Lead's", () => {
  it("maps any role:* key to role:dashlead", () => {
    expect(stageSrc).toMatch(
      /d\.key\.startsWith\("role:"\)\s*\?\s*"role:dashlead"/,
    );
  });
});
