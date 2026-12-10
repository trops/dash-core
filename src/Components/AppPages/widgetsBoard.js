/**
 * widgetsBoard — what Settings › Widgets shows as the Library board draws
 * it (DASH-317): the widget just built (with "Add to <dashboard>"), the
 * Dash widgets ("Built into Dash") and every installed widget as a row
 * ("Open tickets · Jira · on Code Factory, Probe"). Pure.
 */
import { DASH_ORDER } from "../Dashboard/AddFlows/dashOrder";
import { providerLabel } from "../Create/planChecklist";
import { getUserConfigurableProviders } from "../../utils/providerUtils";
import { widgetTitle } from "./widgetSummary";

// How long a widget Dash built counts as "just built".
export const JUST_BUILT_MS = 24 * 60 * 60 * 1000;

/**
 * The widgets built into Dash ("Built into Dash"): the Dash widgets first,
 * in the boards' order, then any other built-in, by name.
 * `componentMap` (optional) gives their registered names ("Job run").
 * { key, title, packageId }
 */
export function builtInRows(orgs = [], componentMap = {}) {
  const rows = [];
  for (const org of orgs || []) {
    for (const pkg of org.packages || []) {
      if (!pkg.isBuiltIn) continue;
      for (const w of pkg.widgets || []) {
        const config = (componentMap || {})[w.name];
        rows.push({
          key: w.name,
          title: (config && config.displayName) || widgetTitle(w),
          packageId: pkg.id,
        });
      }
    }
  }
  const rank = (k) => {
    const i = DASH_ORDER.indexOf(k);
    return i === -1 ? DASH_ORDER.length : i;
  };
  return rows.sort(
    (a, b) => rank(a.key) - rank(b.key) || a.title.localeCompare(b.title),
  );
}

/** "Jira", "GitHub, Slack" — the providers a widget reads. */
function providersOf(widget) {
  const types = [];
  for (const p of getUserConfigurableProviders(widget.providers || [])) {
    if (p && p.type && !types.includes(p.type)) types.push(p.type);
  }
  return types.map(providerLabel).join(", ");
}

/**
 * Every installed widget as a row, by name: { key, title, packageId, meta,
 * usedOn, update, fix, draft }. `meta` is "Jira · on Code Factory, Probe"
 * (or "not on a dashboard").
 */
export function installedRows(orgs = [], { failedChecks = () => false } = {}) {
  const rows = [];
  for (const org of orgs || []) {
    for (const pkg of org.packages || []) {
      if (pkg.isBuiltIn) continue;
      for (const w of pkg.widgets || []) {
        const usedOn = ((pkg.widgetUsage || {})[w.name] || []).map(
          (u) => u.workspaceName,
        );
        const where = usedOn.length
          ? `on ${usedOn.join(", ")}`
          : "not on a dashboard";
        const providers = providersOf(w);
        rows.push({
          key: w.name,
          title: widgetTitle(w),
          packageId: pkg.id,
          meta: providers ? `${providers} · ${where}` : where,
          usedOn,
          update: !!pkg.update,
          fix: !!failedChecks(pkg),
          draft: !!pkg.isDraft,
        });
      }
    }
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title));
}

const timeOf = (v) => {
  if (v == null) return NaN;
  if (typeof v === "number") return v;
  return Date.parse(v);
};

/**
 * The widget Dash built most recently, in the last day, that isn't on the
 * dashboard in front yet (`workspaceId`): { key, title, packageId } or null.
 */
export function justBuilt(
  orgs = [],
  { now = Date.now(), workspaceId = null } = {},
) {
  let best = null;
  for (const org of orgs || []) {
    for (const pkg of org.packages || []) {
      if (pkg.isBuiltIn || pkg.isDraft) continue;
      const at = timeOf(pkg.builtAt);
      if (!Number.isFinite(at) || now - at > JUST_BUILT_MS || at > now + 6e4)
        continue;
      for (const w of pkg.widgets || []) {
        const usage = (pkg.widgetUsage || {})[w.name] || [];
        if (
          workspaceId != null &&
          usage.some((u) => String(u.workspaceId) === String(workspaceId))
        )
          continue;
        if (!best || at > best.at) {
          best = { key: w.name, title: widgetTitle(w), packageId: pkg.id, at };
        }
      }
    }
  }
  if (!best) return null;
  const { at, ...row } = best; // eslint-disable-line no-unused-vars
  return row;
}
