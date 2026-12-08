import React, { useContext, useEffect, useRef, useState } from "react";
import {
  AlertBanner,
  Button,
  Button3,
  ConfirmationModal,
  DropdownPanel,
  ListRow,
  MenuItem2,
  SearchInput,
  SegmentedControl,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { NewThemeModal } from "../Theme/NewTheme/NewThemeModal";
import { DiscoverThemesDetail } from "../Settings/details/DiscoverThemesDetail";
import { themeOrigin } from "../../utils/themeStanding";
import { useRegistryUsername } from "../../hooks/useRegistryUsername";
import {
  canPublishTheme,
  duplicateTheme,
  filterThemes,
  groupThemes,
  themeKind,
  themeRows,
} from "./themeSummary";
import { ManageLayout } from "./ManageLayout";
import { ThemeDetail, ThemeSwatch } from "./ThemeDetail";
import { useSettingsDirty } from "../Settings/settingsLeaveGuard";

/**
 * Change with AI (theme change round, frame 48): a Dash Lead conversation
 * "Changing: <theme>" — a theme downloaded from the registry says whose,
 * since the change becomes a remix that credits them.
 */
function changeWithAi(row, rawTheme, username) {
  const origin = themeOrigin(rawTheme || row.theme, { username });
  window.dispatchEvent(
    new CustomEvent("dash:open-workspace", {
      detail: {
        key: "role:dashlead",
        making: {
          kind: "themechange",
          theme: row.name,
          by: origin ? origin.author || origin.package : null,
        },
      },
    }),
  );
}

const FILTERS = [
  { value: "all", label: "All" },
  { value: "yours", label: "Yours" },
  { value: "marketplace", label: "Marketplace" },
];

// "+ New theme ▾": the ways in — the creation wizard on one of its starts,
// or the marketplace.
const NEW_THEME_WAYS = [
  { value: "preset", label: "From a preset" },
  { value: "color", label: "From a colour" },
  { value: "random", label: "Surprise me" },
  { value: "website", label: "From a website" },
  { value: "marketplace", label: "Browse marketplace" },
];

/** "+ New theme ▾". */
const NewThemeMenu = ({ onPick }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" data-testid="new-theme-menu">
      <Button
        title="+ New theme ▾"
        size="sm"
        onClick={() => setOpen((v) => !v)}
      />
      <DropdownPanel
        isOpen={open}
        onClose={() => setOpen(false)}
        position="absolute right-0 top-full mt-1"
        align="right"
        width="w-56"
      >
        {NEW_THEME_WAYS.map((item) => (
          <MenuItem2
            key={item.value}
            onClick={() => {
              setOpen(false);
              onPick(item.value);
            }}
          >
            {item.label}
          </MenuItem2>
        ))}
      </DropdownPanel>
    </div>
  );
};

/**
 * ThemesPage — Settings › Themes (DASH-304, the mockup; before it
 * app-navigation NAV-009): a narrow list column — "Themes" and "+ New
 * theme ▾" (the wizard on a preset, a colour, Surprise me or a website, or
 * Browse marketplace), search, All / Yours / Marketplace, then the themes
 * under In use and Not used, each with its swatch and an "App" tag on the
 * app theme.
 *
 * Beside it a flat detail (ThemeDetail): rename in place, Use as app
 * theme, ··· (Change with AI, Duplicate, Publish…, Delete theme…), then
 * Preview, Palette, Strength and Used by. Its edits are saved by the
 * Settings window's one Save / Discard; leaving them asks first.
 */
export const ThemesPage = ({
  workspaces = [],
  dashApi = null,
  credentials = null,
  onOpenWorkspace = null,
  onOpenThemeEditor = null,
  createRequested = false,
  onCreateAcknowledged = null,
}) => {
  const { muted } = useConfigTokens();
  const statusTokens = useStatusTokens();
  const {
    themes,
    rawThemes,
    themeKey: appThemeKey,
    themeVariant,
    changeCurrentTheme,
    changeThemesForApplication,
  } = useContext(ThemeContext) || {};
  const appId = credentials?.appId;
  const username = useRegistryUsername();

  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [selectedKey, setSelectedKey] = useState(null);
  // null | "marketplace"
  const [mode, setMode] = useState(null);
  // The wizard's start while it's open; null = closed.
  const [wizardStart, setWizardStart] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [status, setStatus] = useState(null);
  // Just made in New theme: { key, name, usedForApp, previousAppKey }.
  const [made, setMade] = useState(null);

  // Unsaved edits in the detail: leaving them asks first, and so does
  // closing Settings or another section.
  const [dirty, setDirty] = useState(false);
  const [pendingLeave, setPendingLeave] = useState(null);
  const detailControl = useRef(null);
  useSettingsDirty(dirty);
  const guard = (leave) => {
    if (dirty) setPendingLeave(() => leave);
    else leave();
  };
  const discardAndLeave = () => {
    const leave = pendingLeave;
    setPendingLeave(null);
    if (detailControl.current) detailControl.current.discard();
    setDirty(false);
    if (leave) leave();
  };

  const openWizard = (start = "preset") => {
    setMode(null);
    setWizardStart(start);
  };
  const pickNewWay = (way) =>
    guard(() => (way === "marketplace" ? setMode(way) : openWizard(way)));

  // A New Theme from elsewhere (AppPage's create request) opens the wizard.
  const prevCreate = useRef(false);
  useEffect(() => {
    if (createRequested && !prevCreate.current) guard(() => openWizard());
    prevCreate.current = createRequested;
    if (createRequested && onCreateAcknowledged) onCreateAcknowledged();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createRequested]);

  const rows = themeRows(themes, { appThemeKey, workspaces });
  const shown = filterThemes(rows, {
    query,
    source,
    rawThemes: rawThemes || {},
    username,
  });
  const groups = groupThemes(shown);
  const ordered = groups.flatMap((g) => g.items);
  const selected =
    ordered.find((r) => r.key === selectedKey) || ordered[0] || null;
  const filtering = !!query.trim() || source !== "all";

  const flash = (text) => {
    setStatus(text);
    setTimeout(() => setStatus(null), 3000);
  };

  const applyThemes = (message) => {
    if (message && message.themes && changeThemesForApplication) {
      changeThemesForApplication(message.themes);
    }
  };

  const duplicate = (key) => {
    if (!dashApi || !appId) return;
    const raw = (rawThemes && rawThemes[key]) || {};
    const copy = duplicateTheme(raw, key);
    dashApi.saveTheme(
      appId,
      copy.key,
      copy.theme,
      (e, message) => {
        applyThemes(message);
        setMode(null);
        setSelectedKey(copy.key);
        flash(`Saved "${copy.theme.name}".`);
      },
      (e, err) => {
        console.error("Error duplicating theme:", err);
        flash("Couldn't duplicate the theme.");
      },
    );
  };

  // The footer's Save: the name, colours and strength; the app and its
  // dashboards update at once.
  const saveTheme = (key, theme) =>
    new Promise((resolve, reject) => {
      if (!dashApi || !appId) return reject(new Error("Not ready"));
      dashApi.saveTheme(
        appId,
        key,
        theme,
        (e, message) => {
          applyThemes(message);
          setDirty(false);
          resolve();
        },
        (e, err) => {
          console.error("Error saving theme:", err);
          flash("Couldn't save the theme.");
          reject(err || e);
        },
      );
    });

  // Undo a theme just made: the new theme goes; if it is the app theme
  // now, the one before it comes back first.
  const undoMade = () => {
    const m = made;
    setMade(null);
    if (!m || !dashApi || !appId) return;
    const wasApp = appThemeKey === m.key;
    if (wasApp && !m.previousAppKey) return;
    if (wasApp && changeCurrentTheme) changeCurrentTheme(m.previousAppKey);
    dashApi.deleteTheme(
      appId,
      m.key,
      (e, message) => {
        applyThemes(message);
        setSelectedKey(m.previousAppKey || null);
      },
      (e, err) => {
        console.error("Error undoing the new theme:", err);
        flash(
          wasApp
            ? `Your app theme is back, but "${m.name}" couldn't be removed.`
            : `"${m.name}" couldn't be removed.`,
        );
      },
    );
  };
  // Undo is only for right after making it: any other choice ends it.
  useEffect(() => {
    if (made && selectedKey !== made.key) setMade(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, mode]);

  const confirmDelete = () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target || !dashApi || !appId || target.isApp) return;
    dashApi.deleteTheme(
      appId,
      target.key,
      (e, message) => {
        setDirty(false);
        applyThemes(message);
        if (selectedKey === target.key) setSelectedKey(null);
      },
      (e, err) => {
        console.error("Error deleting theme:", err);
        flash("Couldn't delete the theme.");
      },
    );
  };

  const deleteMessage = (row) => {
    if (!row) return "";
    if (!row.usedBy.length) return "This can't be undone.";
    const names = row.usedBy.map((u) => u.workspaceName).join(", ");
    return `${names} ${
      row.usedBy.length === 1 ? "uses" : "use"
    } it and will switch to the app theme. This can't be undone.`;
  };

  // The app theme also dresses every dashboard without one of its own.
  const appDashboards = (workspaces || []).filter(
    (ws) => ws && (!ws.themeKey || !(themes && themes[ws.themeKey])),
  ).length;

  // ─── List ────────────────────────────────────────────────────────
  // The first edit pins what's shown (it may only be the list's first
  // item): a list that reorders can't swap it, or its edits, away.
  const onDetailDirty = (d) => {
    setDirty(d);
    if (d && selected && selectedKey !== selected.key) {
      setSelectedKey(selected.key);
    }
  };

  const list = (
    <>
      {groups.map((g) => (
        <div
          key={g.key}
          className="flex flex-col gap-px mb-2"
          data-testid="theme-group-items"
        >
          <div
            className={`flex flex-row items-center gap-2 px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider ${muted}`}
          >
            <span data-testid="theme-group" className="flex-1 truncate">
              {g.label}
            </span>
            <span className="font-medium tracking-normal">
              {g.items.length}
            </span>
          </div>
          {g.items.map((row) => (
            <ListRow
              key={row.key}
              icon={<ThemeSwatch theme={row.theme} />}
              title={<span data-name>{row.name}</span>}
              meta={themeKind((rawThemes && rawThemes[row.key]) || row.theme, {
                username,
              })}
              ariaLabel={row.isApp ? `${row.name}: app theme` : row.name}
              selected={!mode && !!selected && row.key === selected.key}
              onClick={() =>
                guard(() => {
                  setMode(null);
                  setSelectedKey(row.key);
                })
              }
              control={
                row.isApp ? (
                  <span
                    data-testid="theme-app-tag"
                    className={`text-xs whitespace-nowrap pr-2 ${statusTokens.success.text}`}
                  >
                    App
                  </span>
                ) : null
              }
            />
          ))}
        </div>
      ))}
      {!shown.length ? (
        <span className={`text-sm px-2 ${muted}`} data-testid="list-empty">
          {filtering ? "No themes match." : "No themes yet."}
        </span>
      ) : null}
    </>
  );

  // ─── Detail ──────────────────────────────────────────────────────
  let detail;
  if (mode === "marketplace") {
    detail = (
      <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
        <DiscoverThemesDetail
          onBack={() => setMode(null)}
          appId={appId}
          onInstallComplete={() => {
            if (dashApi && appId) {
              dashApi.listThemes(appId, (e, message) => applyThemes(message));
            }
          }}
        />
      </div>
    );
  } else if (selected) {
    const raw = rawThemes ? rawThemes[selected.key] : null;
    const madeNow = made && made.key === selected.key ? made : null;
    detail = (
      <ThemeDetail
        key={selected.key}
        row={selected}
        rawTheme={raw}
        kind={themeKind(raw || selected.theme, { username })}
        appVariant={themeVariant}
        appDashboards={appDashboards}
        workspaces={workspaces}
        appId={appId}
        canPublish={canPublishTheme(selected.theme, raw, username)}
        status={status}
        banner={
          madeNow ? (
            <AlertBanner
              variant="success"
              size="compact"
              message={
                madeNow.usedForApp
                  ? `${madeNow.name} is made and is now your app theme.`
                  : `${madeNow.name} is made and saved.`
              }
              onClose={() => setMade(null)}
            >
              <Button3 title="Undo" size="sm" onClick={undoMade} />
            </AlertBanner>
          ) : null
        }
        onSave={(theme) => saveTheme(selected.key, theme)}
        // Unsaved edits ask first: the app would take the saved theme.
        onUseAsApp={(key) =>
          guard(() => changeCurrentTheme && changeCurrentTheme(key))
        }
        onChangeWithAi={(row) => guard(() => changeWithAi(row, raw, username))}
        onDuplicate={(key) => guard(() => duplicate(key))}
        onRequestDelete={setDeleteTarget}
        onEdit={
          onOpenThemeEditor
            ? (key) => guard(() => onOpenThemeEditor(key))
            : null
        }
        onOpenWorkspace={
          onOpenWorkspace ? (ws) => guard(() => onOpenWorkspace(ws)) : null
        }
        onDirtyChange={onDetailDirty}
        controlRef={detailControl}
      />
    );
  } else {
    detail = (
      <span className={`block px-7 pt-5 text-sm ${muted}`}>
        {rows.length ? "No themes match." : "No themes yet."}
      </span>
    );
  }

  return (
    <ManageLayout
      layout="columns"
      testId="themes-page"
      heading="Themes"
      headingAction={<NewThemeMenu onPick={pickNewWay} />}
      toolbar={
        <>
          <SearchInput
            value={query}
            onChange={(v) => guard(() => setQuery(v))}
            placeholder="Search themes"
          />
          <SegmentedControl
            ariaLabel="Show"
            options={FILTERS}
            value={source}
            onChange={(v) => guard(() => setSource(v))}
            size="xs"
          />
        </>
      }
      listLabel="Themes"
      detailLabel={mode === "marketplace" ? "Marketplace" : "Theme"}
      detailTestId="theme-detail"
      // The detail scrolls inside itself, above the window's footer.
      detailFlush
      list={list}
      detail={detail}
    >
      <ConfirmationModal
        isOpen={!!deleteTarget}
        setIsOpen={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget ? deleteTarget.name : ""}"?`}
        message={deleteMessage(deleteTarget)}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <NewThemeModal
        open={!!wizardStart}
        start={wizardStart || "preset"}
        onClose={() => setWizardStart(null)}
        onCreated={(m) => {
          setMode(null);
          setQuery("");
          setSource("all");
          setSelectedKey(m.key);
          setMade(m);
        }}
      />
      {pendingLeave ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setPendingLeave(null)}
          title="Discard unsaved changes?"
          message="Your changes here haven't been saved."
          confirmLabel="Discard"
          variant="danger"
          onConfirm={discardAndLeave}
          onCancel={() => setPendingLeave(null)}
        />
      ) : null}
    </ManageLayout>
  );
};

export default ThemesPage;
