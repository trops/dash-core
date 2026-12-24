/**
 * appPages — the Manage pages (app-navigation PRD NAV-001), in Settings
 * since DASH-292 (the left nav is the dashboards list; there are no tabs).
 *
 * One list shared by Settings' menu, the page host (AppPage), the command
 * palette's Go to, and `openAppSettings` (which sends the old Settings
 * section keys to their page).
 *
 * Pure: no React.
 */

export const APP_PAGES = [
  {
    key: "dashboards",
    label: "Dashboards",
    icon: "table-cells-large",
    description: "All your dashboards and folders.",
    settingsSections: ["dashboards", "folders"],
  },
  {
    key: "bots",
    label: "Bots",
    icon: "robot",
    description:
      "Your teams and their bots. Open a team to see its lead and bots.",
    settingsSections: ["bots"],
  },
  {
    key: "providers",
    label: "Connections",
    icon: "plug",
    description: "Connections your widgets and bots use.",
    settingsSections: ["providers"],
  },
  {
    key: "skills",
    label: "Skills",
    icon: "wand-magic-sparkles",
    description:
      "Instructions for one kind of work that bots load only when they need it.",
    settingsSections: [],
  },
  {
    key: "widgets",
    label: "Widgets",
    icon: "puzzle-piece",
    description: "Installed widget packages and the widgets in them.",
    settingsSections: ["widgets"],
  },
  {
    key: "jobs",
    label: "Jobs",
    icon: "list-check",
    description:
      "Everything your bots are doing and have done, on every dashboard.",
    settingsSections: [],
  },
  {
    key: "issues",
    label: "Issues",
    icon: "triangle-exclamation",
    description:
      "What went wrong in your widgets, bots and connections — newest first.",
    settingsSections: [],
  },
  {
    key: "themes",
    label: "Themes",
    icon: "palette",
    description: "The app theme and the themes your dashboards use.",
    settingsSections: ["themes"],
  },
  {
    // The checks library (DASH-350): Settings › Workflow checks.
    key: "checks",
    label: "Workflow checks",
    icon: "circle-check",
    description:
      "Checks that make sure a step's work is right before the job goes on.",
    settingsSections: [],
  },
];

export const getAppPage = (key) => APP_PAGES.find((p) => p.key === key) || null;

/** The page a (moved) Settings section now lives on, or null. */
export const pageForSettingsSection = (section) =>
  APP_PAGES.find((p) => p.settingsSections.includes(section)) || null;
