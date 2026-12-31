import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Button,
  Button2,
  Card,
  ListRow,
  SearchInput,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { AppContext } from "../../Context/App/AppContext";
import {
  useRegistryAuthGate,
  isRegistryAuthError,
} from "../../hooks/useRegistryAuthGate";
import { registryInstallArgs } from "../../hooks/useRegistrySearch";
import { cleanIpcError } from "../../utils/errorUtils";
import { ComponentManager } from "../../ComponentManager";
import { useModelList } from "../Settings/useModelList";
import { effectiveJobModel } from "../Settings/sections/aiSettingsText";
import { resolveModel } from "../Settings/modelChoices";
import { readChoice } from "../Settings/aiProviders/ownModels";
import { CreateDetail, RowSwatches } from "./CreateDetail";
import { CreateScreen } from "./CreateScreens";
import {
  botPackageSections,
  dashboardPackageSections,
  packageId,
  packageLine,
  registryPageUrl,
  themePackageSections,
  themeSwatches,
  widgetPackageSections,
} from "./createModel";

const api = () => (typeof window !== "undefined" && window.mainApi) || {};

/** What each kind's registry is: its title, search and rows. */
const TITLES = {
  dashboard: "A dashboard from the registry",
  bot: "A bot from the registry",
  widget: "A widget from the registry",
  theme: "A theme from the registry",
};

/** Search one kind's registry: [{ key, name, desc, pkg }]. */
async function searchRegistry(kind, query) {
  const m = api();
  const q = String(query || "").trim();
  if (kind === "dashboard") {
    if (!m.registry || !m.registry.searchDashboards) return null;
    const r = await m.registry.searchDashboards(q, {});
    return ((r && r.packages) || []).map((p) => ({
      key: `${p.scope || ""}/${p.name}`,
      name: p.displayName || p.name,
      desc: p.description || "",
      pkg: p,
    }));
  }
  if (kind === "theme") {
    if (!m.registry || !m.registry.searchThemes) return null;
    const r = await m.registry.searchThemes(q, {});
    return ((r && r.packages) || []).map((p) => ({
      key: `${p.scope || ""}/${p.name}`,
      name: p.displayName || p.name,
      desc: p.description || "",
      pkg: p,
    }));
  }
  if (kind === "widget") {
    if (!m.registry || !m.registry.search) return null;
    const r = await m.registry.search(q, { type: "widget" });
    return ((r && r.packages) || [])
      .filter((p) => p && p.widgets && p.widgets.length)
      .map((p) => ({
        key: `${p.scope || ""}/${p.name}`,
        name: p.displayName || p.name,
        desc: p.description || "",
        pkg: p,
      }));
  }
  if (kind === "bot") {
    if (!m.bots || !m.bots.searchRegistry) return null;
    const list = await m.bots.searchRegistry({ query: q, type: null });
    return (Array.isArray(list) ? list : []).map((p) => ({
      key: p.ref,
      name: p.displayName || p.name || p.ref,
      desc: p.description || "",
      pkg: p,
    }));
  }
  return null;
}

/**
 * A dashboard preview's widget statuses, with widgets the app has built in
 * counted as installed (as today's registry page does: the main process
 * doesn't know them).
 */
function withBuiltIns(preview) {
  const c = preview && preview.compatibility;
  if (!c || !c.widgets) return preview;
  const map = ComponentManager.componentMap() || {};
  const keys = Object.keys(map);
  const widgets = { ...c.widgets };
  for (const [key, status] of Object.entries(widgets)) {
    if (status !== "unavailable" && status !== "unknown") continue;
    const bare = key.includes(".") ? key.split(".").pop() : key;
    if (
      key in map ||
      bare in map ||
      keys.some((k) => k.endsWith(`.${bare}`)) ||
      Object.values(map).some((x) => x && (x.name === key || x.name === bare))
    )
      widgets[key] = "installed";
  }
  return { ...preview, compatibility: { ...c, widgets } };
}

/** A widget package as the install takes it (useRegistrySearch's entry). */
const widgetEntry = (p) => ({
  isRegistry: true,
  packageName: p.name,
  packageScope: p.scope || null,
  packageVersion: p.version,
  downloadUrl: p.downloadUrl || "",
});

/**
 * A registry way in Create (mark 71): search, a list with Install on every
 * row, a row's detail (by, version, package, tags, today's sections,
 * swatches, View in registry) with Install in the footer. Installs through
 * today's APIs. A bot or team goes on to today's review (`onBotReview`:
 * its tools and values), so nothing installs unseen.
 *
 * @param {"dashboard"|"bot"|"widget"|"theme"} kind
 * @param {(made: { name, installed: true, workspace? }) => void} onInstalled
 * @param {(ref: string, name: string) => void} onBotReview  a bot package
 *   picked to install
 */
export const CreateRegistry = ({
  kind,
  onBack,
  onAskAi,
  goesOn = null,
  onInstalled,
  onBotReview = null,
  error: outerError = null,
}) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const { credentials } = useContext(AppContext) || {};
  const { changeThemesForApplication } = useContext(ThemeContext) || {};
  const appId = credentials && credentials.appId;
  const { ensureAuthed, authGate } = useRegistryAuthGate();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState(null);
  const [searchError, setSearchError] = useState(null);
  const [open, setOpen] = useState(null); // a row's key
  const [preview, setPreview] = useState(null);
  const [installing, setInstalling] = useState(null); // a row's key
  const [error, setError] = useState(null);
  const seq = useRef(0);
  // A bot package carries no model (DASH-348): it runs on the user's
  // default for new bots (Settings › AI), named here.
  const { models } = useModelList();
  const [ai, setAi] = useState(null);
  useEffect(() => {
    const b = api().bots;
    if (kind !== "bot" || !b || !b.getSettings) return undefined;
    let gone = false;
    Promise.resolve(b.getSettings())
      .then((x) => {
        if (!gone) setAi((x && x.aiResolved) || null);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [kind]);
  const defaultId =
    kind === "bot" ? effectiveJobModel("bots", ai, models) : null;
  const defaultModel = defaultId
    ? (resolveModel(models, defaultId) || {}).label ||
      readChoice(defaultId).model
    : "";

  useEffect(() => {
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const list = await searchRegistry(kind, query);
        if (mine !== seq.current) return;
        setSearchError(
          list === null ? "The registry isn't available here." : null,
        );
        setRows(list || []);
      } catch (e) {
        if (mine !== seq.current) return;
        setSearchError(
          `Couldn't search the registry: ${cleanIpcError((e && e.message) || String(e))}`,
        );
        setRows([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [kind, query]);

  const row = open && rows ? rows.find((r) => r.key === open) : null;
  // A dashboard's detail asks what installing brings (Installed / Will
  // install), as today's registry page does.
  useEffect(() => {
    setPreview(null);
    if (!row || kind !== "dashboard") return undefined;
    const dc = api().dashboardConfig;
    if (!dc || !dc.getDashboardPreview) return undefined;
    let gone = false;
    dc.getDashboardPreview(row.pkg.name)
      .then((p) => {
        if (!gone) setPreview(p || {});
      })
      .catch(() => {
        if (!gone) setPreview({});
      });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind]);

  const install = async (r) => {
    if (!r || installing) return;
    setError(null);
    if (kind === "bot") {
      if (onBotReview) onBotReview(r.key, r.name);
      return;
    }
    const m = api();
    setInstalling(r.key);
    const once = async () => {
      if (kind === "dashboard") {
        return m.dashboardConfig.installDashboardFromRegistry(
          appId,
          r.pkg.name,
          {},
        );
      }
      if (kind === "theme") {
        const name = r.pkg.scope
          ? `${String(r.pkg.scope).replace(/^@/, "")}/${r.pkg.name}`
          : r.pkg.name;
        return m.themes.installThemeFromRegistry(appId, name);
      }
      const { scopedId, resolvedUrl } = registryInstallArgs(widgetEntry(r.pkg));
      await m.widgets.install(scopedId, resolvedUrl);
      return { success: true };
    };
    try {
      let res;
      try {
        res = await once();
      } catch (e) {
        if (!isRegistryAuthError((e && e.message) || e)) throw e;
        res = { authRequired: true };
      }
      if (res && res.authRequired) {
        const ok = await ensureAuthed({
          message: `Sign in to the Dash registry to install ${r.name}.`,
        });
        if (!ok) return;
        res = await once();
      }
      if (!res || !res.success) {
        setError(
          `${r.name} wasn't installed: ${(res && res.error) || "no reason given"}.`,
        );
        return;
      }
      if (kind === "theme" && res.themes && changeThemesForApplication)
        changeThemesForApplication(res.themes);
      onInstalled({
        name:
          kind === "dashboard"
            ? (res.workspace && res.workspace.name) || r.name
            : r.name,
        installed: true,
        workspace: res.workspace || null,
      });
    } catch (e) {
      setError(
        `${r.name} wasn't installed: ${cleanIpcError((e && e.message) || String(e))}.`,
      );
    } finally {
      setInstalling(null);
    }
  };

  const errorLine =
    error || outerError ? (
      <span className={`text-sm ${status.error.text}`} role="alert">
        {error || outerError}
      </span>
    ) : null;

  if (row) {
    const p = row.pkg;
    const sections =
      kind === "dashboard"
        ? dashboardPackageSections(p, withBuiltIns(preview))
        : kind === "widget"
          ? widgetPackageSections(p)
          : kind === "theme"
            ? themePackageSections(p)
            : botPackageSections(p, { defaultModel });
    return (
      <>
        <CreateScreen
          title={row.name}
          onBack={() => {
            setOpen(null);
            setError(null);
          }}
          onAskAi={onAskAi}
          goesOn={goesOn}
          testId="create-registry-detail"
          footer={
            <Button
              size="sm"
              title={installing === row.key ? "Installing…" : "Install"}
              ariaLabel={`Install ${row.name}`}
              disabled={!!installing}
              onClick={() => install(row)}
            />
          }
        >
          {errorLine}
          <CreateDetail
            loading={kind === "dashboard" && preview === null}
            detail={{
              line: packageLine(
                kind === "bot"
                  ? { ...p, name: p.ref || p.name, scope: null }
                  : p,
              ),
              desc: row.desc,
              tags: p.tags || [],
              swatches: kind === "theme" ? themeSwatches(p) : null,
              sections,
              url: registryPageUrl(p),
            }}
          />
        </CreateScreen>
        {authGate}
      </>
    );
  }

  return (
    <>
      <CreateScreen
        title={TITLES[kind]}
        onBack={onBack}
        onAskAi={onAskAi}
        goesOn={goesOn}
        testId={`create-registry-${kind}`}
      >
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search the registry"
          ariaLabel="Search the registry"
        />
        {errorLine}
        {searchError ? (
          <span className={`text-sm ${muted}`} role="status">
            {searchError}
          </span>
        ) : null}
        {rows === null ? (
          <span className={`text-sm ${muted}`} role="status">
            Searching the registry…
          </span>
        ) : rows.length ? (
          <Card variant="outline" padding="p-2">
            {rows.map((r) => (
              <ListRow
                key={r.key}
                testId="create-registry-row"
                title={r.name}
                meta={[r.desc, kind === "bot" ? r.key : packageId(r.pkg)]
                  .filter(Boolean)
                  .join(" · ")}
                icon={
                  kind === "theme" ? (
                    <RowSwatches swatches={themeSwatches(r.pkg)} />
                  ) : undefined
                }
                // The row opens what it is (mark 71).
                onClick={() => {
                  setError(null);
                  setOpen(r.key);
                }}
                control={
                  <Button2
                    size="sm"
                    title={installing === r.key ? "Installing…" : "Install"}
                    ariaLabel={`Install ${r.name}`}
                    disabled={!!installing}
                    onClick={(e) => {
                      if (e && e.stopPropagation) e.stopPropagation();
                      install(r);
                    }}
                  />
                }
              />
            ))}
          </Card>
        ) : searchError ? null : (
          <span className={`text-sm ${muted}`}>
            {query.trim()
              ? "Nothing in the registry matches that."
              : "Nothing in the registry yet."}
          </span>
        )}
      </CreateScreen>
      {authGate}
    </>
  );
};

export default CreateRegistry;
