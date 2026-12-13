/**
 * widgetsBoard — what Settings › Widgets lists (DASH-345, John's decision
 * 50): every widget in Dash once, A–Z, each with its package id as its
 * subtitle ("@dash/bots" for Dash's own, none for a draft), its providers
 * and where it's used ("Jira · on Code Factory, Probe"), its Fix / Update /
 * Draft tag, and the entry the shared widget filters read
 * (Navigation/widgetFilters.js, the dashboard Add panel's filters). Pure.
 */
import { providerLabel } from "../Create/planChecklist";
import { getUserConfigurableProviders } from "../../utils/providerUtils";
import { widgetPackageLabel } from "../../utils/widgetIdentity";
import { packageLabel, widgetTitle } from "./widgetSummary";

/** "Jira", "GitHub, Slack" — the providers a widget reads. */
function providersOf(widget) {
  const types = [];
  for (const p of getUserConfigurableProviders(widget.providers || [])) {
    if (p && p.type && !types.includes(p.type)) types.push(p.type);
  }
  return types.map(providerLabel).join(", ");
}

/**
 * A widget's package as its row's subtitle: the package id ("@trops/slack");
 * for one of Dash's own, its "@dash/bots"-style id; none for a draft.
 */
export function packageSubtitle(pkg, widget) {
  if (pkg.isDraft) return null;
  if (pkg.isBuiltIn)
    return widgetPackageLabel(widget && widget.name) || packageLabel(pkg);
  return pkg.id;
}

/**
 * Every widget in Dash as a row, by name: { key, title, packageId,
 * subtitle, meta, usedOn, update, fix, draft, entry }. `meta` is
 * "Jira · on Code Factory, Probe" (or "not on a dashboard"); `entry` is
 * `{ key, widget }` for the shared widget filters, with the subtitle as
 * its package (so Packages lists package ids; a draft is "Other").
 * `componentMap` (optional) gives registered names and events/handlers.
 */
export function widgetRows(
  orgs = [],
  { componentMap = {}, failedChecks = () => false } = {},
) {
  const rows = [];
  for (const org of orgs || []) {
    for (const pkg of org.packages || []) {
      const fix = !!failedChecks(pkg);
      for (const w of pkg.widgets || []) {
        const config = (componentMap || {})[w.name] || {};
        const usedOn = ((pkg.widgetUsage || {})[w.name] || []).map(
          (u) => u.workspaceName,
        );
        const where = usedOn.length
          ? `on ${usedOn.join(", ")}`
          : "not on a dashboard";
        const providers = providersOf(w);
        const title = config.displayName || widgetTitle(w);
        const subtitle = packageSubtitle(pkg, w);
        rows.push({
          key: w.name,
          title,
          packageId: pkg.id,
          subtitle,
          meta: providers ? `${providers} · ${where}` : where,
          usedOn,
          update: !!pkg.update,
          fix,
          draft: !!pkg.isDraft,
          entry: {
            key: w.name,
            widget: {
              name: title,
              description: w.description || config.description || null,
              package: subtitle,
              author: null,
              providers: w.providers || config.providers || [],
              events: config.events || w.events || [],
              eventHandlers: config.eventHandlers || w.eventHandlers || [],
            },
          },
        });
      }
    }
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title));
}
