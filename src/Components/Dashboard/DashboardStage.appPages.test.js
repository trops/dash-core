/**
 * DashboardStage — the left nav and the Manage pages (DASH-292): the nav
 * lists every dashboard; the Manage pages open in Settings; no tab bar.
 * Static wiring pins (DashboardStage is too large to mount here; the pieces
 * are unit-tested in shownDashboard / appPages / AppPage / DashSidebar /
 * AppSettingsModal).
 */
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "DashboardStage.js"), "utf8");

describe("DashboardStage — Manage pages", () => {
  it("Settings draws the Manage pages, with their counts", () => {
    expect(src).toMatch(/import \{ AppPage \} from "\.\.\/AppPages\/AppPage"/);
    expect(src).toMatch(
      /<AppSettingsModal[\s\S]*?pageAttention=\{\{\s*bots: pendingApprovals,\s*providers: providersNeedingSetup,\s*issues: issueCounts\.total,\s*jobs: jobCountsNow\.running \+ jobCountsNow\.needsYou,?\s*\}\}[\s\S]*?renderPage=\{\(key\) => \(\s*<AppPage\s+pageKey=\{key\}/,
    );
    expect(src).toMatch(/usePendingApprovalCount\(\)/);
    expect(src).toMatch(
      /const providersNeedingSetup = useProvidersNeedingSetup\(\)/,
    );
  });

  it("a page opens in Settings at its section, with its deep links", () => {
    expect(src).toMatch(
      /function handleOpenPage\(key, opts = \{\}\) \{[\s\S]*?setAppSettingsInitialSection\(key\);\s*setAppSettingsSeq\(\(n\) => n \+ 1\);\s*setIsAppSettingsOpen\(true\);/,
    );
    expect(src).toMatch(/openSeq=\{appSettingsSeq\}/);
  });

  it("workspaceSelected is the shown dashboard's; there are no tabs", () => {
    expect(src).toMatch(
      /const workspaceSelected = shownDashboard\?\.workspace \?\? null;/,
    );
    expect(src).not.toMatch(/<DashTabBar\b/);
    expect(src).not.toMatch(/openTabs|activeTabId|activePageKey/);
  });

  it("the left nav gets the dashboards, the shown one and what needs you on each", () => {
    expect(src).toMatch(
      /<DashSidebar[\s\S]*?activeWorkspaceId=\{shownId\}[\s\S]*?attention=\{attentionByDashboard\}/,
    );
    expect(src).toMatch(/needsByDashboard\(everyNeed\)/);
  });

  it("a page's Open closes Settings; an open from outside leaves it (a form may be half done)", () => {
    expect(src).toMatch(
      /const fromSettings =\s*\(fn\) =>\s*\(\.\.\.args\) => \{\s*setIsAppSettingsOpen\(false\);\s*return fn\(\.\.\.args\);/,
    );
    expect(src).toMatch(
      /<AppPage[\s\S]*?onOpenWorkspace=\{fromSettings\(handleOpenTabGuarded\)\}/,
    );
    const body = src.match(
      /function handleOpenTab\(workspaceItem\) \{([\s\S]*?)\n  \}/,
    );
    expect(body[1]).not.toMatch(/setIsAppSettingsOpen/);
  });

  it("opens from outside (agents, MCP, the palette, onboarding, a build) ask about unsaved edits first", () => {
    expect(src).toMatch(
      /if \(ws\) \{[\s\S]{0,200}handleOpenTabGuarded\(ws\);\s*setPendingOpenWorkspaceId\(null\);/,
    );
    expect(src).toMatch(
      /<DashCommandPalette[\s\S]*?onOpenWorkspace=\{handleOpenTabGuarded\}/,
    );
    expect(src).toMatch(/loadWorkspaces\(\);\s*handleOpenTabGuarded\(ws\);/);
    expect(src).toMatch(
      /async function handleOpenBuiltDashboard[\s\S]{0,600}if \(ws\) handleOpenTabGuarded\(ws\);/,
    );
    expect(src).toMatch(/handleOpenTabGuarded\(copy\);/);
    // A guarded open with unsaved edits asks instead of switching.
    expect(src).toMatch(
      /function handleOpenTabGuarded\(workspaceItem\) \{[\s\S]{0,200}if \(isDirty && switchingAway\) \{\s*setPendingNavigation\(\{\s*kind: "open-workspace",/,
    );
  });

  it("saves and restores the shown dashboard with the session", () => {
    expect(src).toMatch(/restoreShown\(state, workspaceConfig\)/);
  });

  it("doesn't save the (empty) first-render state over the session before it's restored", () => {
    // The save effect used to run on mount with [] and overwrite the saved
    // session before restore read it (after dashboards load) — so nothing
    // ever came back.
    expect(src).toMatch(
      /\/\/ ─── Session save \(continuous\)[\s\S]{0,600}if \(popout \|\| !sessionRestored\.current\) return;/,
    );
    expect(src).toMatch(
      /\/\/ ─── Session save \(continuous\)[\s\S]{0,900}\}, \[shownId, popout, sessionReady\]\);/,
    );
  });

  it("sends Settings sections that moved to their page", () => {
    expect(src).toMatch(
      /function openAppSettings\([\s\S]*?const page = pageForSettingsSection\(section\);[\s\S]*?handleOpenPage\(page\.key/,
    );
  });

  it("the Bots page opens a bot in its team's Bots view", () => {
    expect(src).toMatch(
      /function handleOpenBotInBotsView\(ws, botId\) \{[\s\S]*?focusBot\(ws\.id, botId\);[\s\S]*?handleOpenTabGuarded\(ws\);/,
    );
    expect(src).toMatch(
      /<AppPage[\s\S]*?onOpenBotInBotsView=\{fromSettings\(handleOpenBotInBotsView\)\}/,
    );
  });

  it("the Widgets page opens Settings › Privacy & Security", () => {
    expect(src).toMatch(
      /<AppPage[\s\S]*?onOpenPrivacySettings=\{\(\) =>\s*openAppSettings\("privacy-security"\)\s*\}/,
    );
  });

  it("Edit theme opens the Edit theme window on the theme the Themes page picked", () => {
    expect(src).toMatch(
      /function handleOpenThemeManager\(themeKey = null\) \{[\s\S]*?if \(typeof themeKey === "string"\) \{\s*setEditThemeKey\(themeKey\);\s*return;\s*\}[\s\S]*?setIsThemeManagerOpen\(true\);/,
    );
    expect(src).toMatch(
      /<EditThemeModal\s+open=\{!!editThemeKey\}\s+themeKey=\{editThemeKey\}/,
    );
    expect(src).toMatch(
      /<AppPage[\s\S]*?onOpenThemeEditor=\{\(themeKey\) => \{\s*setIsAppSettingsOpen\(false\);\s*handleOpenThemeManager\(themeKey\);/,
    );
    expect(src).toMatch(
      /<ThemeManagerModal[\s\S]*?initialThemeKey=\{themeEditorKey\}/,
    );
  });

  it("closing by name closes the dashboard shown only if it's that one", () => {
    expect(src).toMatch(
      /function onClose\(e\) \{[\s\S]{0,300}if \(name && \(shown\.name \|\| ""\)\.toLowerCase\(\) !== name\.toLowerCase\(\)\)/,
    );
  });
});

describe("DashboardStage — Dashboards page actions (NAV-005 AC3)", () => {
  it("Bots view opens the dashboard's tab in its Bots view", () => {
    expect(src).toMatch(
      /function handleOpenDashboardBotsView\(ws\) \{[\s\S]{0,300}setStageModeByWorkspace\(\(prev\) => \(\{ \.\.\.prev, \[ws\.id\]: "bots" \}\)\);[\s\S]{0,120}handleOpenTabGuarded\(ws\);/,
    );
  });

  it("Dashboard Config opens the dashboard, enters edit mode, then opens Config", () => {
    expect(src).toMatch(
      /function handleOpenDashboardConfig\(ws, opts = null\) \{[\s\S]{0,300}setPendingConfigFor\(ws\.id\);[\s\S]{0,80}handleOpenTabGuarded\(ws\);/,
    );
    // Once that dashboard is showing: its page and service (DASH-342),
    // edit mode (with the usual snapshot, so Cancel works) and the modal.
    expect(src).toMatch(
      /pendingConfigFor[\s\S]{0,200}workspaceSelected\.id\) !== String\(pendingConfigFor\)\) return;[\s\S]{0,120}if \(configLink\.tab\) setConfigModalTab\(configLink\.tab\);[\s\S]{0,80}if \(previewMode\) handleToggleEditMode\(\);[\s\S]{0,80}setIsConfigModalOpen\(true\);/,
    );
    // The service rides on configLink; the window takes it once.
    expect(src).toMatch(
      /Object\.assign\(configLink, \{ tab: null, providerType: null \}, opts\)/,
    );
  });

  it("the page gets both handlers", () => {
    expect(src).toMatch(
      /<AppPage[\s\S]*?onOpenBotsView=\{fromSettings\(handleOpenDashboardBotsView\)\}[\s\S]*?onOpenDashboardConfig=\{fromSettings\(\s*handleOpenDashboardConfig,?\s*\)\}/,
    );
  });

  it("the command palette can open pages", () => {
    expect(src).toMatch(
      /<DashCommandPalette[\s\S]*?onOpenPage=\{handleOpenPage\}/,
    );
  });
});

describe("DashboardStage — folder links (NAV-017)", () => {
  it("a folder link is used once: a plain Dashboards click opens on All dashboards", () => {
    expect(src).toMatch(/setFolderLink\(opts\.folderLink \|\| null\)/);
  });

  it("no jump to Folders at startup; the command palette's New folder opens the page", () => {
    expect(src).not.toMatch(
      /menuItems\.length === 0\) openAppSettings\("folders"\)/,
    );
    expect(src).toMatch(
      /folderLink: \{ newFolder: true, nonce: Date\.now\(\) \}/,
    );
  });
});
