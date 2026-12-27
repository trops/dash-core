import React from "react";
import {
  Card,
  Field,
  HelpTip,
  InputText,
  ListRow,
  SelectInput,
  Switch,
} from "@trops/dash-react";
import {
  NOT_IN_A_FOLDER,
  folderOf,
  sameId,
  sortedFolders,
} from "../../../utils/dashboardFolders";

/**
 * Dashboard settings › General (DASH-333, screen map mark 13; dash-react's
 * `Screens/Screen map › Dashboard Settings General`): the dashboard's
 * Name, Folder and Theme, then a Layout card with Scrollable and Pinned
 * sidebar. The same fields the layout editor's Dashboard and Theme tabs
 * set (they stay there too until that ticket moves them). Space between
 * widgets (John, 2026-12-27) is on unless it's turned off. What's changed
 * waits for the window's Save with the other pages' changes.
 */

/**
 * The page's values as saved: { name, menuId, themeKey, scrollable,
 * sidebarEnabled, widgetSpacing }. `scrollable` is the shown page's (the host reads it
 * from the layout being edited); a folder that's gone counts as none.
 */
export function generalValues(
  workspace,
  { scrollable = false, menuItems = [] } = {},
) {
  const ws = workspace || {};
  const folder = folderOf(ws, menuItems);
  return {
    name: ws.name || "",
    menuId: folder ? folder.id : null,
    themeKey: ws.themeKey || null,
    scrollable: !!scrollable,
    sidebarEnabled: !!ws.sidebarEnabled,
    widgetSpacing: ws.widgetSpacing !== false,
  };
}

/**
 * What the staged values change: only the fields that differ from the
 * saved ones. An empty name isn't a change (a dashboard keeps its name).
 */
export function generalChanges(saved = {}, staged = {}) {
  const out = {};
  for (const [key, value] of Object.entries(staged || {})) {
    if (key === "name") {
      const name = String(value || "").trim();
      if (!name || name === saved.name) continue;
      out.name = name;
      continue;
    }
    if (key === "menuId") {
      const same =
        (value == null && saved.menuId == null) || sameId(value, saved.menuId);
      if (!same) out.menuId = value == null ? null : value;
      continue;
    }
    if (key === "themeKey") {
      if ((value || null) !== (saved.themeKey || null))
        out.themeKey = value || null;
      continue;
    }
    if (["scrollable", "sidebarEnabled", "widgetSpacing"].includes(key)) {
      if (!!value !== !!saved[key]) out[key] = !!value;
    }
  }
  return out;
}

function SwitchRow({ label, help = null, checked, onChange }) {
  return (
    <ListRow
      className="rounded-none pr-4"
      title={
        help ? (
          <span className="flex flex-row items-center gap-1.5">
            {label}
            <HelpTip title={label}>{help}</HelpTip>
          </span>
        ) : (
          label
        )
      }
      control={
        <Switch
          size="sm"
          checked={checked}
          onChange={onChange}
          ariaLabel={label}
        />
      }
    />
  );
}

/**
 * @param {object} values  generalValues() with the staged changes applied
 * @param {Array} menuItems  the folders
 * @param {object} themes  the app's themes by key
 * @param {(patch: object) => void} onChange  stages one or more fields
 */
/**
 * The ⓘ notes (John, 2026-12-20): what each setting does. Name has none:
 * its name says it.
 */
export const HELP = {
  folder:
    "Folders group dashboards in the left sidebar. A dashboard is in one folder or none. Folders are made in Settings › Dashboards.",
  theme:
    "The colors this dashboard uses. Themes are made and installed in Settings › Themes.",
  scrollable:
    "On: the page scrolls, and each row is as tall as its number says. Off: the whole page fits the window and its rows share the height.",
  sidebar:
    "Adds a side panel to this dashboard that stays put on every page: its list of pages and any widgets you place in it.",
  spacing:
    "On: each widget is its own card with space around it. Off: widgets fill the dashboard edge to edge, with a thin line between them.",
};

/** "Make a folder": Settings › Dashboards with + New folder open. */
function makeAFolder() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("dash:open-page", {
      detail: { page: "dashboards", newFolder: true },
    }),
  );
}

export function GeneralPage({ values, menuItems = [], themes = {}, onChange }) {
  const folders = [
    { value: NOT_IN_A_FOLDER, label: "Uncategorized" },
    ...sortedFolders(menuItems).map((m) => ({
      value: String(m.id),
      label: m.name,
    })),
  ];
  const themeOptions = Object.entries(themes || {})
    .map(([key, t]) => ({ value: key, label: (t && t.name) || key }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <div
      className="flex flex-col gap-4"
      style={{ maxWidth: 640 }}
      data-testid="general-page"
    >
      <Field label="Name">
        <InputText
          ariaLabel="Name"
          value={values.name}
          onChange={(name) => onChange({ name })}
          placeholder="Dashboard name"
        />
      </Field>
      <Field
        label="Folder"
        help={HELP.folder}
        hintBelow
        hint={
          sortedFolders(menuItems).length ? null : (
            <span data-testid="general-no-folders">
              You have no folders yet.{" "}
              <button
                type="button"
                className="underline underline-offset-2"
                onClick={makeAFolder}
              >
                Make a folder
              </button>
            </span>
          )
        }
      >
        <SelectInput
          ariaLabel="Folder"
          value={
            values.menuId == null ? NOT_IN_A_FOLDER : String(values.menuId)
          }
          onChange={(v) => {
            const folder =
              v === NOT_IN_A_FOLDER
                ? null
                : menuItems.find((m) => sameId(m.id, v)) || null;
            onChange({ menuId: folder ? folder.id : null });
          }}
          options={folders}
        />
      </Field>
      <Field label="Theme" help={HELP.theme}>
        <SelectInput
          ariaLabel="Theme"
          value={values.themeKey || ""}
          onChange={(themeKey) => onChange({ themeKey: themeKey || null })}
          options={themeOptions}
          placeholder={themeOptions.length ? "Theme" : "No themes yet"}
        />
      </Field>
      <Card variant="outline" title="Layout" padding="px-4 py-3">
        <SwitchRow
          label="Scrollable"
          help={HELP.scrollable}
          checked={values.scrollable}
          onChange={(scrollable) => onChange({ scrollable })}
        />
        <SwitchRow
          label="Pinned sidebar"
          help={HELP.sidebar}
          checked={values.sidebarEnabled}
          onChange={(sidebarEnabled) => onChange({ sidebarEnabled })}
        />
        <SwitchRow
          label="Space between widgets"
          help={HELP.spacing}
          checked={values.widgetSpacing}
          onChange={(widgetSpacing) => onChange({ widgetSpacing })}
        />
      </Card>
    </div>
  );
}

export default GeneralPage;
