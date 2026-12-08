/**
 * themeSummary — the Themes page's view of the installed themes
 * (app-navigation PRD NAV-009): rows with the app theme first and which
 * dashboards use each theme, search / filters / groups, Duplicate's copy, and theme
 * colours as inline values for previews. Pure.
 */
import {
  isOwnPackage,
  themeOrigin,
  themePublished,
} from "../../utils/themeStanding";
import { remixSourceOf } from "../../utils/remixSource";

const nameOf = (key, theme) => (theme && theme.name) || key;

/**
 * @returns {Array<{ key, name, theme, isApp, usedBy: Array<{ workspaceId,
 *   workspaceName }> }>} — the app theme first, then A-Z by name.
 */
export function themeRows(
  themes,
  { appThemeKey = null, workspaces = [] } = {},
) {
  const rows = Object.entries(themes || {}).map(([key, theme]) => ({
    key,
    name: nameOf(key, theme),
    theme,
    isApp: key === appThemeKey,
    usedBy: (workspaces || [])
      .filter((ws) => ws && ws.themeKey === key)
      .map((ws) => ({
        workspaceId: ws.id,
        workspaceName: ws.name || String(ws.id),
      })),
  }));
  return rows.sort(
    (a, b) => Number(b.isApp) - Number(a.isApp) || a.name.localeCompare(b.name),
  );
}

const inUse = (row) => row.isApp || row.usedBy.length > 0;

/**
 * Where a theme came from (Settings › Themes, DASH-304): "marketplace" —
 * downloaded from the registry — or "yours" (made here, a copy, or
 * published from here).
 */
export function themeSource(raw, { username = null } = {}) {
  return themeOrigin(raw, { username }) ? "marketplace" : "yours";
}

/** The detail's kicker and the row's second line: "yours · published". */
export function themeKind(raw, { username = null } = {}) {
  if (themeSource(raw, { username }) === "marketplace") return "marketplace";
  return themePublished(raw, { username }) ? "yours · published" : "yours";
}

/**
 * Search by name, then All / Yours / Marketplace (`source`; the raw themes
 * by key say where each came from).
 */
export function filterThemes(
  rows,
  { query = "", source = "all", rawThemes = {}, username = null } = {},
) {
  const q = query.trim().toLowerCase();
  return (rows || []).filter(
    (row) =>
      (source === "all" ||
        themeSource((rawThemes && rawThemes[row.key]) || row.theme, {
          username,
        }) === source) &&
      (!q || row.name.toLowerCase().includes(q)),
  );
}

/** The list's groups: In use, then Not used; an empty group is left out. */
export function groupThemes(rows) {
  const list = rows || [];
  return [
    { key: "inUse", label: "In use", items: list.filter(inUse) },
    {
      key: "notUsed",
      label: "Not used",
      items: list.filter((r) => !inUse(r)),
    },
  ].filter((g) => g.items.length);
}

/**
 * Whether Publish is offered for a theme: one the user made, or one they
 * published before (a new version) — not one installed from someone else
 * (Duplicate makes it theirs).
 */
export function canPublishTheme(theme, raw, username = null) {
  for (const t of [theme, raw]) {
    if (!t) continue;
    const meta = t._registryMeta;
    const publishedHere =
      (t.registryRef && t.registryRef.origin === "published") ||
      (meta && meta.lastPublishedVersion) ||
      // Installed from the user's own scope (theme change leftovers).
      (t.registryRef &&
        t.registryRef.origin === "installed" &&
        isOwnPackage(t.registryRef.package, username));
    if (meta && !publishedHere) return false;
  }
  return true;
}

/**
 * A copy of a raw (stored) theme for Duplicate: a new `theme-<time>` key (as
 * the creation wizard makes), "<name> (Copy)", and no registry metadata — the
 * copy can be published. A copy of someone else's theme stays credited to it
 * (`remixedFrom`): publishing it is a remix, which its author may not allow.
 */
export function duplicateTheme(raw, key, now = Date.now()) {
  const newKey = `theme-${now}`;
  const copy = JSON.parse(JSON.stringify(raw || {}));
  const source = remixSourceOf(raw);
  delete copy._registryMeta;
  delete copy.registryRef;
  if (source) copy.remixedFrom = source;
  else delete copy.remixedFrom;
  return {
    key: newKey,
    theme: { ...copy, id: newKey, name: `${nameOf(key, raw)} (Copy)` },
  };
}

/**
 * A theme token's colour (hex) for an inline style. ThemeModel resolves
 * `cssValue` for every theme, so non-active themes preview correctly.
 */
export function paint(variant, token) {
  return (variant && variant.cssValue && variant.cssValue[token]) || undefined;
}
