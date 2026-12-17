import React, { useEffect, useState } from "react";
import { Button, SectionLabel } from "@trops/dash-react";
import { getAppPage } from "../Navigation/appPages";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DashboardsPage } from "./DashboardsPage";
import { BotsPage } from "./BotsPage";
import { WidgetsPage } from "./WidgetsPage";
import { ThemesPage } from "./ThemesPage";
import { SkillsPage } from "./SkillsPage";
import { ChecksPage } from "./ChecksPage";
import { ProvidersSection } from "../Settings/sections/ProvidersSection";
import { IssuesPage } from "../Issues/IssuesPage";
import { JobsPage } from "../Jobs/JobsPage";

// New Dashboard, New Widget and New Bot open a new Dash Lead conversation
// about making one (lead-workspace release 6c, frame 41); the other pages
// create in place.
const OPENS_WORKSPACE = {
  dashboards: "dashboard",
  widgets: "widget",
  bots: "bot",
};

// Pages with their own heading row and New button (DASH-297, DASH-298,
// DASH-299, DASH-300, DASH-301, DASH-302, DASH-303, DASH-304: Settings ›
// Bots, Providers, Skills, Widgets, Dashboards, Jobs, Issues and Themes on
// the list + flat detail layout): no Manage band above them.
const OWN_HEADING = new Set([
  "dashboards",
  "bots",
  "providers",
  "skills",
  "widgets",
  "jobs",
  "issues",
  "themes",
  "checks",
]);

const CREATE_LABEL = {
  dashboards: "New Dashboard",
  bots: "New Bot",
  providers: "New Provider",
  skills: "New Skill",
  widgets: "New Widget",
  themes: "New Theme",
};

/**
 * AppPage — a Manage page full-screen in the main area, opened as a tab from
 * the left nav (app-navigation PRD NAV-003). Rendered outside
 * DashboardThemeProvider, so it uses the app theme.
 *
 * Dashboards (slice 2, NAV-005, with its folder column, NAV-017), Bots (slice 3a,
 * NAV-006), Widgets (slice 3b, NAV-008) and Themes (slice 3c, NAV-009) are
 * their own list + detail pages. The other pages still reuse their Settings section components
 * (they don't depend on the modal) until their redesigns land.
 *
 * @param {string} pageKey            dashboards | bots | providers | widgets | themes
 * @param {object} folderLink         Dashboards: open on a folder / with New
 *                                    folder { folder, newFolder, nonce }.
 * @param {object} providerLink       Providers deep link { name, create, type,
 *                                    providerClass, nonce } — a new nonce re-applies it.
 */
export const AppPage = ({
  pageKey,
  folderLink = null,
  providerLink = null,
  // Widgets install deep link { action, nonce } — a new nonce re-applies it.
  widgetLink = null,
  // Issues deep link { issueId, nonce } (a widget's problems chip).
  issueLink = null,
  // Jobs deep link { jobId, nonce } (a lead's strip, DASH-31).
  jobLink = null,
  // The dashboard in front: Jobs' This dashboard (DASH-302).
  currentWorkspaceId = null,
  // Bots deep link { workspaceId, setup, nonce } (a team's setup, DASH-118).
  botsLink = null,
  // Settings' menu: a view of the page to open ({ view, nonce }), and what
  // to tell it when the page moves to another view (DASH-343).
  viewLink = null,
  onPageView = null,
  workspaces = [],
  menuItems = [],
  dashApi = null,
  credentials = null,
  onReloadWorkspaces = null,
  onReloadMenuItems = null,
  onOpenWorkspace = null,
  onOpenThemeEditor = null,
  // Dashboards page: open a dashboard's tab in its Bots view / with Config.
  // Config takes (workspace, { tab, providerType }) — Providers' Used by
  // opens it at a service (DASH-342).
  onOpenBotsView = null,
  onOpenDashboardConfig = null,
  // Bots page: open a bot in its team's Bots view (workspace, botId).
  onOpenBotInBotsView = null,
  // Bots page: an error's next step ("Open Settings › Providers").
  onOpenAppSettings = null,
  // Widgets page: Settings › Privacy & Security (widget permissions).
  onOpenPrivacySettings = null,
}) => {
  const page = getAppPage(pageKey);
  const { muted, strong, hairline } = useConfigTokens();
  const [createRequested, setCreateRequested] = useState(false);

  // A new page never inherits a create request.
  useEffect(() => {
    setCreateRequested(false);
  }, [pageKey]);

  if (!page) return null;

  const section = pageKey;
  const createProps = {
    createRequested,
    onCreateAcknowledged: () => setCreateRequested(false),
  };
  // The page's New button: a Dash Lead conversation about making one, or
  // the page's own create.
  const startCreate = () =>
    OPENS_WORKSPACE[section]
      ? window.dispatchEvent(
          new CustomEvent("dash:open-workspace", {
            detail: {
              key: "role:dashlead",
              making: {
                kind: OPENS_WORKSPACE[section],
                from: section,
              },
            },
          }),
        )
      : setCreateRequested(true);

  let body = null;
  if (section === "dashboards") {
    body = (
      <DashboardsPage
        workspaces={workspaces}
        menuItems={menuItems}
        dashApi={dashApi}
        credentials={credentials}
        onReloadWorkspaces={onReloadWorkspaces}
        onReloadMenuItems={onReloadMenuItems}
        folderLink={folderLink}
        onOpenWorkspace={onOpenWorkspace}
        onOpenBotsView={onOpenBotsView}
        onOpenDashboardConfig={onOpenDashboardConfig}
        onNewDashboard={startCreate}
        {...createProps}
      />
    );
  } else if (section === "bots") {
    body = (
      <BotsPage
        workspaces={workspaces}
        dashApi={dashApi}
        teamLink={botsLink}
        viewLink={viewLink}
        onViewChange={onPageView}
        onOpenBotInBotsView={onOpenBotInBotsView}
        onOpenAppSettings={onOpenAppSettings}
        // A team's Open dashboard (lead-workspace release 5).
        onOpenWorkspace={onOpenWorkspace}
        onNewBot={startCreate}
        // "+ New team" (the Library board): a team is a dashboard's bots,
        // so it starts a new dashboard (its lead comes with it).
        onNewTeam={() =>
          window.dispatchEvent(
            new CustomEvent("dash:open-workspace", {
              detail: {
                key: "role:dashlead",
                making: { kind: "dashboard", from: "bots" },
              },
            }),
          )
        }
        {...createProps}
      />
    );
  } else if (section === "skills") {
    body = (
      <SkillsPage
        workspaces={workspaces}
        // Used by: a bot that has it from its team.
        onOpenBotInBotsView={onOpenBotInBotsView}
      />
    );
  } else if (section === "providers") {
    const link = providerLink || {};
    body = (
      <ProvidersSection
        // A new deep link remounts so the section re-reads its initial props.
        key={link.nonce || 0}
        dashApi={dashApi}
        credentials={credentials}
        initialProviderName={link.name || null}
        initialCreateRequested={!!link.create}
        initialProviderType={link.type || null}
        initialProviderClass={link.providerClass || null}
        workspaces={workspaces}
        // Used by's Open on a dashboard: its settings at this service.
        onOpenDashboardConfig={onOpenDashboardConfig}
        {...createProps}
      />
    );
  } else if (section === "widgets") {
    body = (
      <WidgetsPage
        installRequest={widgetLink}
        workspaces={workspaces}
        credentials={credentials}
        onOpenWorkspace={onOpenWorkspace}
        onOpenPrivacySettings={onOpenPrivacySettings}
        // A needed provider's Open: Settings › Providers on it.
        onOpenAppSettings={onOpenAppSettings}
        {...createProps}
      />
    );
  } else if (section === "jobs") {
    body = (
      <JobsPage
        workspaces={workspaces}
        jobLink={jobLink}
        currentWorkspaceId={currentWorkspaceId}
      />
    );
  } else if (section === "issues") {
    body = (
      <IssuesPage
        workspaces={workspaces}
        dashApi={dashApi}
        onOpenWorkspace={onOpenWorkspace}
        issueLink={issueLink}
      />
    );
  } else if (section === "checks") {
    // Settings › Workflow checks (DASH-350); + New check opens Create.
    body = (
      <ChecksPage workspaces={workspaces} onOpenBotsView={onOpenBotsView} />
    );
  } else if (section === "themes") {
    body = (
      <ThemesPage
        workspaces={workspaces}
        dashApi={dashApi}
        credentials={credentials}
        onOpenWorkspace={onOpenWorkspace}
        onOpenThemeEditor={onOpenThemeEditor}
        {...createProps}
      />
    );
  }

  if (OWN_HEADING.has(section)) {
    return <div className="flex flex-col flex-1 min-h-0 min-w-0">{body}</div>;
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 min-w-0">
      <div
        className={`flex-shrink-0 flex flex-row items-end justify-between gap-4 px-6 pt-5 pb-3 border-b ${hairline}`}
      >
        <div className="flex flex-col gap-1 min-w-0">
          <SectionLabel text="Manage" />
          <h2 className={`text-xl font-semibold truncate ${strong}`}>
            {page.label}
          </h2>
          <span className={`text-sm ${muted}`}>{page.description}</span>
        </div>
        <div className="flex flex-row items-center gap-3 flex-shrink-0">
          {CREATE_LABEL[section] ? (
            <Button
              title={CREATE_LABEL[section]}
              size="sm"
              onClick={startCreate}
            />
          ) : null}
        </div>
      </div>
      <div className="flex flex-col flex-1 min-h-0">{body}</div>
    </div>
  );
};

export default AppPage;
