import React, { useState } from "react";
import {
  Caption,
  Card,
  ListRow,
  StatusBadge,
  useDashTokens,
} from "@trops/dash-react";
import { ComponentManager } from "../../../ComponentManager";
import { pickWidgetDisplayName } from "../../../utils/widgetIdentity";

// A widget's name in words ("Notepad"), from its config when it has one.
const widgetNameOf = (component) =>
  pickWidgetDisplayName({ component }, ComponentManager.resolve(component));

/**
 * Every widget package a dashboard uses: each with its widgets (and how
 * many of each) and where they are (a page, the sidebar). Same walk as the
 * publish plan: layout, pages, sidebar and nested grids. On a paged
 * dashboard the top-level layout mirrors a page, so it isn't walked again.
 * A component with no `scope.package.Component` id is "(unknown)": usually
 * a widget that was uninstalled.
 *
 * @returns {Array<{ packageLabel, total, components: Array<{component,
 *   count}>, locations: string[] }>}
 */
export function dashboardDependencies(workspace) {
  const byPackage = new Map();
  const derivePackage = (item) => {
    const scopedId = typeof item?.component === "string" ? item.component : "";
    const parts = scopedId.split(".");
    if (parts.length === 3 && parts[0] && parts[1]) {
      return `@${parts[0]}/${parts[1]}`;
    }
    if (item?.packageId) return String(item.packageId);
    return "(unknown)";
  };
  const walks = [];
  const paged =
    Array.isArray(workspace?.pages) &&
    workspace.pages.some((p) => Array.isArray(p?.layout));
  if (!paged && Array.isArray(workspace?.layout)) {
    walks.push({ location: "root", layout: workspace.layout });
  }
  if (Array.isArray(workspace?.pages)) {
    for (const page of workspace.pages) {
      if (Array.isArray(page?.layout)) {
        walks.push({
          location: `page: ${page.name || page.id || "?"}`,
          layout: page.layout,
        });
      }
    }
  }
  if (Array.isArray(workspace?.sidebarLayout)) {
    walks.push({ location: "sidebar", layout: workspace.sidebarLayout });
  }
  const visited = new WeakSet();
  const collect = (items, location) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (item.component && !visited.has(item)) {
        visited.add(item);
        if (
          item.component !== "Container" &&
          item.component !== "LayoutGridContainer"
        ) {
          const pkg = derivePackage(item);
          if (!byPackage.has(pkg)) {
            byPackage.set(pkg, {
              packageLabel: pkg,
              components: new Map(),
              locations: new Set(),
              total: 0,
            });
          }
          const entry = byPackage.get(pkg);
          entry.total += 1;
          entry.locations.add(location);
          entry.components.set(
            item.component,
            (entry.components.get(item.component) || 0) + 1,
          );
        }
      }
      if (Array.isArray(item.items)) collect(item.items, location);
      if (Array.isArray(item.layout)) collect(item.layout, location);
    }
  };
  for (const w of walks) collect(w.layout, w.location);
  return Array.from(byPackage.values())
    .map((e) => ({
      ...e,
      components: Array.from(e.components.entries()).map(
        ([component, count]) => ({ component, count }),
      ),
      locations: Array.from(e.locations),
    }))
    .sort((a, b) => a.packageLabel.localeCompare(b.packageLabel));
}

/**
 * Dashboard settings › Dependencies (DASH-289; the old Dependencies tab,
 * read-only): one row per package with how many widgets use it; open a row
 * for its widgets and where they are. An "(unknown)" package has a dot.
 */
export function DependenciesPage({ dependencies = [] }) {
  const t = useDashTokens();
  // A few packages open on arrival; a long list starts closed.
  const [open, setOpen] = useState(
    () =>
      new Set(
        dependencies.length <= 3 ? dependencies.map((d) => d.packageLabel) : [],
      ),
  );
  if (dependencies.length === 0) {
    return (
      <span className={`text-sm ${t.muted}`} data-testid="dependencies-empty">
        This dashboard uses no widget packages.
      </span>
    );
  }
  const toggle = (label, next) =>
    setOpen((prev) => {
      const s = new Set(prev);
      if (next) s.add(label);
      else s.delete(label);
      return s;
    });
  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-hidden"
      testId="dependencies-page"
    >
      {dependencies.map((dep, i) => {
        const unknown = dep.packageLabel === "(unknown)";
        return (
          <ListRow
            key={dep.packageLabel}
            testId={`dependency-${dep.packageLabel}`}
            className={`rounded-none px-3.5 ${i ? `border-t ${t.hairline}` : ""}`}
            mono
            title={dep.packageLabel}
            expanded={open.has(dep.packageLabel)}
            onToggle={(next) => toggle(dep.packageLabel, next)}
            expandLabel={`Show where ${dep.packageLabel} is used`}
            control={
              <div className="flex items-center gap-2.5">
                {unknown ? <StatusBadge compact state="warning" /> : null}
                <Caption>
                  {dep.total} widget{dep.total === 1 ? "" : "s"}
                </Caption>
              </div>
            }
            details={
              <div className="flex flex-col gap-1 text-sm">
                {unknown ? (
                  <span className={t.muted}>
                    No package: usually a widget that was uninstalled.
                  </span>
                ) : null}
                <span>
                  <span className={`mr-1 ${t.muted}`}>Widgets:</span>
                  {dep.components
                    .map(
                      (c) =>
                        `${widgetNameOf(c.component)}${c.count > 1 ? ` ×${c.count}` : ""}`,
                    )
                    .join(", ")}
                </span>
                <span>
                  <span className={`mr-1 ${t.muted}`}>Where:</span>
                  {dep.locations.join(", ")}
                </span>
              </div>
            }
          />
        );
      })}
    </Card>
  );
}
