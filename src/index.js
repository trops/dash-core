/**
 * @trops/dash-core
 *
 * Core framework for Dash dashboard applications.
 * Platform-agnostic renderer layer — no Electron dependencies.
 */

// --- Core ---
export { DashboardPublisher } from "./DashboardPublisher";
export { ComponentManager } from "./ComponentManager";
export { default as ErrorBoundary } from "./ErrorBoundary";

// --- Context ---
export * from "./Context";

// --- Models ---
export * from "./Models";

// --- Hooks ---
export * from "./hooks";

// --- API Layer ---
export * from "./Api";

// --- Widget ---
export * from "./Widget";

// --- Components ---
export * from "./Components/Dashboard";
export * from "./Components/Layout";
export * from "./Components/Navigation";
export * from "./Components/Settings";
export * from "./Components/Theme";
export * from "./Components/Provider";
export * from "./Components/Menu";
export * from "./Components/Workspace";
export * from "./Components/AiAssistant";
export * from "./Components/MarkdownForm";
export * from "./Components/Bots";
// The jobs quick panel for the app's right rail (DASH-175).
// TODO(DASH-291): remove once dash-electron takes the Planner rail
// (its dock was the only user).
export { JobsRailPanel } from "./Components/Jobs/JobsRailPanel";
export * from "./Components/LeadWorkspace";
// The Planner rail: Lead, Inbox, Running, History; launcher; job sheet (DASH-291).
export * from "./Components/PlannerRail";

// --- Utils ---
export * from "./utils";

// --- Re-exports from @trops/dash-react ---
// `export * from "@trops/dash-react"` works in the rollup-built dist,
// but with peer-dep wildcards + symlinked local builds webpack's
// static analyzer sometimes can't enumerate the re-exported names.
// List the few that downstream apps (dash-electron) import directly
// from `@trops/dash-core` as a backstop.
export { FontAwesomeIcon } from "@trops/dash-react";

// --- Auto-register container types ---
// When dash-core is imported, register Layout components with ComponentManager
// so consumers don't need to wire this themselves.
import { ComponentManager } from "./ComponentManager";
import { LayoutContainer } from "./Components/Layout";
import { LayoutGridContainer } from "./Components/Layout";
ComponentManager.registerContainerTypes(LayoutContainer, LayoutGridContainer);

// --- Built-in bot widgets (bot-teams TEAM-012) ---
import { registerBotWidgets } from "./Widgets/Bots";
registerBotWidgets(ComponentManager);
export { BOT_WIDGET_CONFIGS } from "./Widgets/Bots";
