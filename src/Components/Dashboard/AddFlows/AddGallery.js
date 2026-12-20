import React, { useContext, useEffect, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Card,
  ChatAvatar,
  Modal,
  SearchInput,
  SegmentedControl,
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
import { BOT_TEMPLATES } from "../../Bots/botTemplates";
import { initialsOf } from "../../AppPages/botSummary";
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

// The searches you made here last, as the chips under the box.
const RECENT_KEY = "dash.addGallery.recent";
export function readRecent() {
  try {
    const v = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch (_e) {
    return [];
  }
}
export function keepRecent(query, list = readRecent()) {
  const q = String(query || "").trim();
  if (!q) return list;
  const next = [q, ...list.filter((x) => x !== q)].slice(0, 2);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch (_e) {
    // Private mode: the chips just don't stay.
  }
  return next;
}

// A card's preview: grey lines of a few lengths (the board's drawing).
const LINE_SETS = [
  [80, 60, 70],
  [90, 75, 85, 50],
  [85, 85, 85],
  [60, 30],
];
const linesFor = (key) =>
  LINE_SETS[
    String(key || "")
      .split("")
      .reduce((n, ch) => n + ch.charCodeAt(0), 0) % LINE_SETS.length
  ];

const Lines = ({ widths }) => {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  return widths.map((w, i) => (
    <span
      key={i}
      className={`block h-2 rounded ${currentTheme["bg-neutral-dark"] || ""}`}
      style={{ width: `${w}%` }}
    />
  ));
};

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

/** One widget: its preview lines, its name and chip, Add. */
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
      <div
        className={`h-28 box-border flex flex-col gap-1.5 px-3 py-2.5 border-b ${t.hairline} ${t.surface}`}
        aria-hidden="true"
      >
        <Lines widths={linesFor(row.key)} />
      </div>
      <div className="flex flex-col gap-1.5 p-3 flex-1">
        <div className="flex flex-row items-center justify-between gap-2">
          <strong className={`text-sm truncate ${t.text}`}>{row.title}</strong>
          {row.registry ? (
            <Tag3 text="Registry" />
          ) : (
            <ProviderChip status={status} />
          )}
        </div>
        <div className="mt-auto">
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

/** Bots: yours without a team, then new ones from a template. */
const BotsTab = ({ workspaceId, appProviders, onConnect, onDescribe }) => {
  const t = useDashTokens();
  const [bots, setBots] = useState([]);
  const [added, setAdded] = useState([]);
  useEffect(() => {
    let live = true;
    const api = window.mainApi && window.mainApi.bots;
    if (!api || !api.list) return undefined;
    Promise.resolve(api.list())
      .then((r) => {
        if (!live) return;
        const all = Array.isArray(r) ? r : (r && r.bots) || [];
        setBots(all.filter((b) => b && b.role !== "lead" && !b.workspaceId));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const move = async (bot, to) => {
    const api = window.mainApi && window.mainApi.bots;
    if (!api || !api.save) return;
    await api.save({ ...bot, workspaceId: to });
    setAdded((cur) =>
      to ? [...cur, bot.id] : cur.filter((id) => id !== bot.id),
    );
  };
  const servicesHave = (tpl) =>
    (tpl.services || []).map((word) => {
      const hit = Object.entries(appProviders || {}).some(([name, p]) =>
        `${name} ${(p && p.type) || ""}`.toLowerCase().includes(word),
      );
      return {
        word,
        label: word === "github" ? "GitHub" : word === "jira" ? "Jira" : word,
        have: hit,
      };
    });
  const heading = (text) => (
    <h3 className={`dr-heading text-base font-semibold ${t.text}`}>{text}</h3>
  );
  return (
    <>
      {heading("Your bots")}
      {bots.length ? (
        <Cards>
          {bots.map((b) => (
            <Card
              key={b.id}
              variant="outline"
              padding="p-3"
              rounded="rounded-xl"
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-row items-center gap-2">
                  <ChatAvatar variant="soft">{initialsOf(b.name)}</ChatAvatar>
                  <strong className={`text-sm ${t.text}`}>{b.name}</strong>
                </div>
                {added.includes(b.id) ? (
                  <div className="flex flex-row items-center gap-2">
                    <StatusBadge
                      dot={false}
                      size="sm"
                      state="success"
                      label="Added"
                    />
                    <Button3
                      size="sm"
                      title="Undo"
                      onClick={() => move(b, null)}
                    />
                    <Button2
                      size="sm"
                      title="Settings"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent("dash:open-bot", {
                            detail: { botId: b.id },
                          }),
                        )
                      }
                    />
                  </div>
                ) : (
                  <div>
                    <Button
                      size="sm"
                      title="Add"
                      ariaLabel={`Add ${b.name}`}
                      onClick={() => move(b, String(workspaceId))}
                    />
                  </div>
                )}
              </div>
            </Card>
          ))}
        </Cards>
      ) : (
        <span className={`text-sm ${t.muted}`}>
          Each of your bots is on a dashboard's team already.
        </span>
      )}
      {heading("New from a template")}
      <Cards>
        {BOT_TEMPLATES.map((tpl) => {
          const services = servicesHave(tpl);
          const missing = services.find((s) => !s.have) || null;
          return (
            <Card
              key={tpl.key}
              variant="outline"
              padding="p-3"
              rounded="rounded-xl"
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-row items-center gap-2">
                  <ChatAvatar variant="soft">{initialsOf(tpl.name)}</ChatAvatar>
                  <strong className={`text-sm ${t.text}`}>{tpl.label}</strong>
                </div>
                <span className="flex flex-row gap-1.5">
                  {missing ? (
                    <StatusBadge
                      dot={false}
                      size="sm"
                      state="warning"
                      label={`Needs ${missing.label}`}
                    />
                  ) : (
                    services.map((s) => (
                      <StatusBadge
                        key={s.word}
                        dot={false}
                        size="sm"
                        state="success"
                        label={`${s.label} ✓`}
                      />
                    ))
                  )}
                </span>
                <div>
                  {missing ? (
                    <Button2
                      size="sm"
                      title="Connect, then add"
                      onClick={() => onConnect(missing.word)}
                    />
                  ) : (
                    <Button
                      size="sm"
                      title="Add"
                      ariaLabel={`Add ${tpl.label}`}
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent("dash:new-bot", {
                            detail: {
                              workspaceId,
                              initial: {
                                name: tpl.name,
                                instructions: tpl.soul,
                              },
                              note: `From the "${tpl.label}" template: change anything, then create it.`,
                            },
                          }),
                        )
                      }
                    />
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </Cards>
      <div
        className={`rounded-2xl border-2 px-4 py-3 ${t.hairline} ${t.accentSoft}`}
      >
        <Button2 size="sm" title="Describe a bot" onClick={onDescribe} />
      </div>
    </>
  );
};

/**
 * AddGallery — "Add to <dashboard>" (DASH-315, the AddGallery board): ←
 * back to the dashboard, Widgets | Bots, one search ("Search, or describe
 * what you want to see") with your last searches under it and Clear, the
 * categories on the left and the widgets as cards — Add opens Try with your
 * data; a widget whose provider isn't set up says what it needs and
 * Connect, then add; a Registry one Install and try. A search lists its
 * matches with Describe and build; none: Build it (the Builder, through
 * the dashboard's lead).
 *
 * @param {object} dashboard
 * @param {{ query?, tab?, cell? }} request  what opened it
 * @param {(key, cell) => void} onAdd       Try with your data
 * @param {(registryWidget, cell) => void} onInstall
 * @param {(providerType) => void} onConnect
 * @param {(text, cell) => void} onBuild    the Builder, with the words
 * @param {() => void} onDescribeBot
 * @param {() => void} onClose
 */
export const AddGallery = ({
  dashboard,
  request = {},
  onAdd,
  onInstall,
  onConnect,
  onBuild,
  onDescribeBot,
  onClose,
}) => {
  const t = useDashTokens();
  const app = useContext(AppContext) || {};
  const appProviders = app.providers || {};
  const name = (dashboard && dashboard.name) || "this dashboard";
  const cell = request.cell || null;
  const [tab, setTab] = useState(request.tab === "bots" ? "bots" : "widgets");
  const [query, setQueryRaw] = useState(request.query || "");
  const [category, setCategory] = useState("suggested");
  const [recent, setRecent] = useState(() => readRecent());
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
  // A search is kept for the chips once you've stopped typing.
  useEffect(() => {
    if (!searchWords(query).length) return undefined;
    const id = setTimeout(() => setRecent(keepRecent(query)), 1200);
    return () => clearTimeout(id);
  }, [query]);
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
  const showBuild =
    tab === "widgets" && searching && (building != null || !found.length);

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
              <SegmentedControl
                ariaLabel="Add widgets or bots"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "widgets", label: "Widgets" },
                  { value: "bots", label: "Bots" },
                ]}
              />
            </div>
            <SearchInput
              value={query}
              onChange={(v) => {
                setQuery(v && v.target ? v.target.value : v);
                setTab("widgets");
              }}
              placeholder={SEARCH_PLACEHOLDER}
              ariaLabel="Search or describe"
              inputClassName="text-base py-3"
            />
            {/* Your last searches, and Clear (the board keeps the row). */}
            <div className="flex flex-row flex-wrap items-center gap-2">
              {recent.map((r) => (
                <Button2
                  key={r}
                  size="sm"
                  title={r}
                  onClick={() => {
                    setQuery(r);
                    setTab("widgets");
                  }}
                />
              ))}
              <Button2 size="sm" title="Clear" onClick={() => setQuery("")} />
            </div>
          </div>
          <div className="flex flex-row flex-1 min-h-0">
            <nav
              className={`w-56 flex-shrink-0 box-border flex flex-col gap-0.5 p-3 border-r overflow-y-auto ${t.hairline} ${t.surface}`}
              aria-label="Categories"
            >
              {GALLERY_CATEGORIES.map((c) => {
                const on =
                  tab === "widgets" && !searching && c.key === category;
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
                      setTab("widgets");
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </nav>
            <section className="flex-1 min-w-0 box-border flex flex-col gap-3.5 px-5 py-4 overflow-y-auto">
              {tab === "bots" ? (
                <BotsTab
                  workspaceId={dashboard && dashboard.id}
                  appProviders={appProviders}
                  onConnect={onConnect}
                  onDescribe={onDescribeBot}
                />
              ) : searching ? (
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
                  {!found.length ? (
                    <span
                      className={`flex flex-row items-center gap-2 text-sm ${t.muted}`}
                    >
                      Or use a bot:
                      <Button2
                        size="sm"
                        title="See bots"
                        onClick={() => setTab("bots")}
                      />
                    </span>
                  ) : null}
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
