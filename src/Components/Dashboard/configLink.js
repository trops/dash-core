/**
 * Where an outside link opens Dashboard settings (Settings › Providers'
 * Used by › Open, DASH-342): its page and the service its Providers page
 * shows first. Set it before asking DashboardStage to open the window
 * (onOpenDashboardConfig); the window takes it once, when it opens.
 */
export const configLink = { tab: null, providerType: null };
