// Main application stage component (renamed from Dashboard to DashboardStage)
export { DashboardStage } from "./DashboardStage";
// Backward compatibility: re-export DashboardStage as Dashboard
export { DashboardStage as Dashboard } from "./DashboardStage";

export * from "./DashboardFooter";
export * from "./DashboardHeader";
export * from "./DashboardMonitor";
export * from "./PinnedSidebar";
export * from "./WidgetPopoutStage";
// A job popped out into its own window (DASH-308).
export { JobWindow, JobWindowStage } from "../Jobs/JobWindow";
// Re-export from canonical location for backward compatibility
export { DashboardPublisher } from "../../DashboardPublisher";
