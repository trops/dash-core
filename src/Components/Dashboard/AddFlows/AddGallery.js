import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  ChatAvatar,
  Modal,
  SearchInput,
  SettingsModal,
  StatusBadge,
  Tag3,
  TextArea,
  ThemeContext,
  useDashTokens,
} from "@trops/dash-react";
import { AppContext } from "../../../Context/App/AppContext";
import { ComponentManager } from "../../../ComponentManager";
import { useWidgetRegistryVersion } from "../../../hooks/useWidgetRegistryVersion";
import { useRegistrySearch } from "../../../hooks/useRegistrySearch";
import { BOT_WIDGET_CONFIGS } from "../../../Widgets/Bots";
import {
  GALLERY_CATEGORIES,
  SEARCH_PLACEHOLDER,
  addableWidgets,
  keysOnDashboard,
  matchWidgets,
  providerStatus,
  searchWords,
  widgetsIn,
} from "./addFlows";
import { XL_HEIGHT, XL_WIDTH } from "../../../utils/windowSize";

const DASH_IDS = new Set(BOT_WIDGET_CONFIGS.map((c) => c.id));
// The boards' window (the Bot settings and Dashboard settings size).
export const ADD_WINDOW_WIDTH = XL_WIDTH;
export const ADD_WINDOW_HEIGHT = XL_HEIGHT;

/**
 * What a card says its widget does: its description, else where it's from.
 * The Builder's "AI-generated widget: <name>" says nothing, so it isn't one.
 */
export function aboutWidget(widget) {
  const w = widget || {};
  const text = String(w.description || w.packageDescription || "").trim();
  if (text && !/^AI-generated widget\b/i.test(text)) return text;
  const from = w._sourcePackage || w.packageId || w.package || "";
  return from ? `No description yet · ${from}` : "No description yet";
}

/** The chip beside a card's name: its provider set up, or what it needs. */
const ProviderChip = ({ status }) =>
  status.missing ? (
    <StatusBadge
      dot={false}
      size="sm"
      state="warning"
      label={`Needs ${status.missing.label}`}
    />
  ) : status.needs.length ? (
    <StatusBadge
      dot={false}
      size="sm"
      state="success"
      label={`${status.needs[0].label} ✓`}
    />
  ) : null;

/** One widget: its name and chip, what it does, Add. */
export const WidgetCard = ({
  row,
  appProviders,
  onAdd,
  onConnect,
  onInstall,
}) => {
  const t = useDashTokens();
  const status = row.registry
    ? { needs: [], missing: null, ready: true }
    : providerStatus(row.widget, appProviders);
  return (
    <Card
      variant="outline"
      padding="p-0"
      rounded="rounded-xl"
      className="overflow-hidden flex flex-col"
      testId="add-gallery-card"
    >
      <div className="flex flex-col gap-1.5 p-3 flex-1">
        <div className="flex flex-row items-center justify-between gap-2">
          <strong className={`text-sm truncate ${t.text}`}>{row.title}</strong>
          {row.registry ? (
            <Tag3 text="Registry" />
          ) : (
            <ProviderChip status={status} />
          )}
        </div>
        <p className={`text-sm ${t.muted}`}>{aboutWidget(row.widget)}</p>
        <div className="mt-auto pt-2">
          {row.registry ? (
            <Button2
              size="sm"
              title="Install and try"
              onClick={() => onInstall(row)}
            />
          ) : status.missing ? (
            <Button2
              size="sm"
              title="Connect, then add"
              onClick={() => onConnect(status.missing.type)}
            />
          ) : (
            <Button
              size="sm"
              title="Add"
              ariaLabel={`Add ${row.title}`}
              onClick={() => onAdd(row.key)}
            />
          )}
        </div>
      </div>
    </Card>
  );
};

const Cards = ({ children }) => (
  <div className="grid grid-cols-3 gap-3.5">{children}</div>
);

/** Describe it and the Builder makes it (the board's "Build it"). */
const BuildIt = ({ text, setText, onBuild }) => {
  const t = useDashTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  return (
    <div
      className={`flex flex-col gap-2.5 rounded-2xl border-2 p-4 ${
        currentTheme["border-primary-dark"] || ""
      } ${t.accentSoft}`}
      data-testid="add-gallery-build"
    >
      <div className="flex flex-row items-center gap-2">
        <ChatAvatar variant="soft">WB</ChatAvatar>
        <strong className={`text-sm ${t.text}`}>Build it</strong>
      </div>
      <TextArea
        label="What it should show"
        value={text}
        onChange={(v) => setText(v && v.target ? v.target.value : v)}
      />
      <div>
        <Button
          title="Start building"
          disabled={!String(text || "").trim()}
          onClick={() => onBuild(String(text || "").trim())}
        />
      </div>
    </div>
  );
};

/**
 * AddGallery — "Add to <dashboard>" (DASH-315): ← back to the dashboard, one
 * search ("Search, or describe what you want to see") with Clear in it, the
 * categories on the left and the widgets as cards — Add opens Try with your
 * data; a widget whose provider isn't set up says what it needs and
 * Connect, then add; a Registry one Install and try. A search lists its
 * matches with Describe and build; none: Build it (the Builder, through
 * the dashboard's lead). Widgets only: a bot joins a team from the team, not
 * from a cell (John, 2026-12-22).
 *
 * @param {object} dashboard
 * @param {{ query?, cell? }} request  what opened it
 * @param {(key, cell) => void} onAdd       Try with your data
 * @param {(registryWidget, cell) => void} onInstall
 * @param {(providerType) => void} onConnect
 * @param {(text, cell) => void} onBuild    the Builder, with the words
 * @param {() => void} onClose
 */
export const AddGallery = ({
  dashboard,
  request = {},
  onAdd,
  onInstall,
  onConnect,
  onBuild,
  onClose,
}) => {
  const t = useDashTokens();
  const app = useContext(AppContext) || {};
  const appProviders = app.providers || {};
  const name = (dashboard && dashboard.name) || "this dashboard";
  const cell = request.cell || null;
  const [query, setQueryRaw] = useState(request.query || "");
  const [category, setCategory] = useState("all");
  const [building, setBuilding] = useState(null);
  const version = useWidgetRegistryVersion();
  const registry = useRegistrySearch();
  const { setSearchQuery } = registry;
  const setQuery = (q) => {
    setQueryRaw(q);
    setBuilding(null);
  };
  useEffect(() => {
    setSearchQuery(category === "registry" && !query ? "" : query);
  }, [query, category, setSearchQuery]);
  const rows = useMemo(
    () => addableWidgets(ComponentManager.map(), DASH_IDS),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );
  const ctx = {
    dashIds: DASH_IDS,
    username: app.registryProfile ? app.registryProfile.username : "",
    onDashboard: keysOnDashboard(dashboard),
    appProviders,
  };
  const installedNames = new Set(rows.map((r) => r.title.toLowerCase()));
  const registryRows = (registry.flatWidgets || [])
    .filter((w) => w && !installedNames.has(String(w.name).toLowerCase()))
    .map((w) => ({ key: w.key, title: w.name, widget: w, registry: true }));
  const searching = searchWords(query).length > 0;
  const found = searching
    ? [...matchWidgets(rows, query), ...registryRows.slice(0, 6)]
    : [];
  const shown =
    category === "registry" ? registryRows : widgetsIn(category, rows, ctx);
  const card = (r) => (
    <WidgetCard
      key={`${r.registry ? "r" : "i"}:${r.key}`}
      row={r}
      appProviders={appProviders}
      onAdd={(key) => onAdd(key, cell)}
      onInstall={(row) => onInstall(row.widget, cell)}
      onConnect={onConnect}
    />
  );
  const buildText = building != null ? building : query;
  const showBuild = searching && (building != null || !found.length);

  return (
    <Modal
      isOpen
      setIsOpen={(open) => {
        if (!open) onClose();
      }}
      width={ADD_WINDOW_WIDTH}
      height={ADD_WINDOW_HEIGHT}
    >
      <div
        className="flex flex-col h-full w-full min-h-0"
        role="dialog"
        aria-label={`Add to ${name}`}
        data-testid="add-gallery"
      >
        <SettingsModal inline>
          <div
            className={`flex flex-col gap-3 px-5 py-4 border-b ${t.hairline}`}
          >
            <div className="flex flex-row items-center justify-between gap-3">
              <div className="flex flex-row items-center gap-3.5 min-w-0">
                <Button3 title={`← ${name}`} onClick={onClose} />
                <h2 className={`dr-heading text-lg font-semibold ${t.text}`}>
                  {`Add to ${name}`}
                </h2>
              </div>
            </div>
            {/* Clear sits in the field, at its right (John, 2026-12-22). */}
            <div className="relative">
              <SearchInput
                value={query}
                onChange={(v) => {
                  setQuery(v && v.target ? v.target.value : v);
                }}
                placeholder={SEARCH_PLACEHOLDER}
                ariaLabel="Search or describe"
                inputClassName="dash-own-clear text-base py-3 !pr-20"
              />
              <div className="absolute inset-y-0 right-2 flex items-center">
                <Button3
                  size="sm"
                  title="Clear"
                  disabled={!query}
                  onClick={() => setQuery("")}
                />
              </div>
            </div>
          </div>
          <div className="flex flex-row flex-1 min-h-0">
            <nav
              className={`w-56 flex-shrink-0 box-border flex flex-col gap-0.5 p-3 border-r overflow-y-auto ${t.hairline} ${t.surface}`}
              aria-label="Categories"
            >
              {GALLERY_CATEGORIES.map((c) => {
                const on = !searching && c.key === category;
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-current={on ? "true" : undefined}
                    className={`text-left rounded-lg px-2.5 py-2 text-sm cursor-pointer ${
                      on ? `${t.accentSoft} ${t.text}` : t.muted
                    }`}
                    onClick={() => {
                      setCategory(c.key);
                      setQuery("");
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </nav>
            <section className="flex-1 min-w-0 box-border flex flex-col gap-3.5 px-5 py-4 overflow-y-auto">
              {searching ? (
                <>
                  <span className={`text-sm ${t.muted}`}>
                    {found.length
                      ? `${found.length} ${found.length === 1 ? "match" : "matches"} for "${query.trim()}"`
                      : `No matches for "${query.trim()}"`}
                  </span>
                  {found.length ? <Cards>{found.map(card)}</Cards> : null}
                  {showBuild ? (
                    <BuildIt
                      text={buildText}
                      setText={setBuilding}
                      onBuild={(text) => onBuild(text, cell)}
                    />
                  ) : (
                    <div
                      className={`rounded-2xl border-2 px-4 py-3 ${t.hairline} ${t.accentSoft}`}
                    >
                      <Button2
                        size="sm"
                        title="Describe and build"
                        onClick={() => setBuilding(query)}
                      />
                    </div>
                  )}
                </>
              ) : shown.length ? (
                <Cards>{shown.map(card)}</Cards>
              ) : (
                <span className={`text-sm ${t.muted}`}>
                  {category === "registry" && registry.isLoading
                    ? "Loading the Registry…"
                    : "Nothing here yet."}
                </span>
              )}
            </section>
          </div>
        </SettingsModal>
      </div>
    </Modal>
  );
};

export default AddGallery;
