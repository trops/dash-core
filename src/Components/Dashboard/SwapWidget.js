import React, { useContext, useMemo, useState } from "react";
import {
  Button3,
  SearchInput,
  SectionLabel,
  SegmentedControl,
  SelectInput,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { ThemeContext } from "../../Context";
import { AppContext } from "../../Context/App/AppContext";
import { ComponentManager } from "../../ComponentManager";
import { isRegistryAuthError } from "../../hooks/useRegistryAuthGate";
import {
  registryInstallArgs,
  useRegistrySearch,
} from "../../hooks/useRegistrySearch";
import { useWidgetRegistryVersion } from "../../hooks/useWidgetRegistryVersion";
import { cleanIpcError } from "../../utils/errorUtils";
import { connectionFit } from "../../utils/swapConnections";
import { widgetPackageLabel } from "../../utils/widgetIdentity";
import { byFit, swapFit } from "../../utils/widgetSwap";
import { sidebarWidgets } from "../Navigation/WidgetSidebar";
import { widgetTitle } from "../Navigation/WidgetLibraryParts";
import { RegistryAuthModal } from "../Registry/RegistryAuthModal";
import { installedKeyFor } from "./AddFlows/addFlows";
import {
  connectionText,
  fitText,
  groupTitle,
  lostSendText,
  pickLabel,
  replacedText,
  sentence,
  swapIntro,
} from "./swapText";
import { humanizeName } from "./widgetPanelText";

/**
 * SwapWidget — Swap for another widget in the edit panel's Widget tab
 * (layout-builder-hybrid PRD, US-013): the widgets that could take this
 * one's place: those on the same connection, then on one the dashboard uses,
 * then the rest, each by the listeners they'd keep. After a swap, SwapNotice
 * says what was kept, with Undo, and lists what isn't listening.
 * useWidgetSwap does the swapping.
 */

// The list starts with this many; "Show N more" shows the rest.
export const SWAP_PREVIEW = 6;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The widgets here that could replace `component`, with their fit. */
export function installedChoices(map, component, links) {
  return sidebarWidgets(map)
    .filter(({ key }) => key !== component)
    .map(({ key, widget }) => ({
      key,
      name: widgetTitle(key, widget),
      from: `${widgetPackageLabel(key) || "Built into Dash"} · Installed`,
      about: widget.description || "",
      source: "installed",
      providers: widget.providers || [],
      fit: swapFit(links, {
        events: widget.events || [],
        eventHandlers: widget.eventHandlers || [],
      }),
    }));
}

/** The registry's widgets that aren't installed, with their fit. */
export function registryChoices(flatWidgets, map, links) {
  return (flatWidgets || [])
    .filter((w) => !installedKeyFor(map, w, registryInstallArgs(w).scopedId))
    .map((w) => ({
      key: `registry:${registryInstallArgs(w).scopedId}/${w.key}`,
      name: w.name,
      from: `${registryInstallArgs(w).scopedId} · Registry`,
      about: w.description || "",
      source: "registry",
      providers: w.providers || [],
      registry: w,
      fit: swapFit(links, w),
    }));
}

/**
 * Best first (AC10): by connection, then by the listeners it keeps. Not
 * `grouped` (no connection to match, but listeners): the listeners first.
 */
export function rankChoices(choices, connections, appProviders, grouped) {
  const byGroup = (a, b) => a.connection.group - b.connection.group;
  return choices
    .map((c) => {
      const connection = connectionFit(c.providers, connections, appProviders);
      return { ...c, connection, needs: connectionText(connection) };
    })
    .sort((a, b) =>
      grouped
        ? byGroup(a, b) || byFit(a, b)
        : b.fit.kept - a.fit.kept || byGroup(a, b) || byFit(a, b),
    );
}

/** Every word typed is in its name, description, package or connections. */
export function matchesSearch(choice, query) {
  const text = [choice.name, choice.about, choice.from, choice.needs]
    .concat(choice.connection.uses)
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

const Choice = ({ choice, busy, disabled, onPick }) => {
  const t = useDashTokens();
  const status = useStatusTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const line = fitText(choice.fit);
  const { kept, total, known } = choice.fit;
  const tone = !known
    ? t.muted
    : kept === total
      ? status.success.icon
      : status.warning.icon;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPick(choice)}
      data-widget-key={choice.key}
      className={`flex w-full flex-col gap-0.5 rounded-lg border p-3 text-left disabled:cursor-default ${t.surface} ${t.hairline} ${currentTheme["hover-bg-neutral-very-dark"] || ""}`}
    >
      <span className={`text-sm font-medium ${t.text}`}>{choice.name}</span>
      <span className={`text-xs ${t.muted}`}>{choice.from}</span>
      {choice.about ? (
        <span className={`text-xs line-clamp-2 ${t.muted}`}>
          {choice.about}
        </span>
      ) : null}
      {choice.needs ? (
        <span className={`text-xs ${t.muted}`}>{choice.needs}</span>
      ) : null}
      {busy ? (
        <span role="status" className={`mt-1 text-xs ${t.muted}`}>
          Installing...
        </span>
      ) : line ? (
        <span className={`mt-1 text-xs ${tone}`}>{line}</span>
      ) : null}
    </button>
  );
};

const NO_CONNECTIONS = { same: [], dashboard: [] };

export const SwapWidget = ({
  name,
  component,
  links,
  connections = NO_CONNECTIONS,
  onSwap,
  onKeep,
}) => {
  const t = useDashTokens();
  const status = useStatusTokens();
  const version = useWidgetRegistryVersion();
  const registry = useRegistrySearch();
  const appProviders = (useContext(AppContext) || {}).providers;
  const [query, setQuery] = useState("");
  const [show, setShow] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const [installing, setInstalling] = useState(null);
  const [error, setError] = useState("");
  const [needsAuth, setNeedsAuth] = useState(null);

  const grouped = connections.same.length > 0 || !links.total;

  const choices = useMemo(() => {
    const map = ComponentManager.map();
    const all = [
      ...(show === "registry" ? [] : installedChoices(map, component, links)),
      ...(show === "installed"
        ? []
        : registryChoices(registry.flatWidgets, map, links)),
    ];
    return rankChoices(all, connections, appProviders, grouped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    show,
    component,
    links,
    connections,
    grouped,
    appProviders,
    registry.flatWidgets,
    version,
  ]);
  const found = choices.filter((c) => matchesSearch(c, query.trim()));
  const shown = showAll ? found : found.slice(0, SWAP_PREVIEW);
  const more = found.length - shown.length;
  const groups = grouped
    ? [...new Set(shown.map((c) => c.connection.group))]
    : [null];

  // A registry widget is installed first; its component is registered a
  // moment after.
  const install = async (choice) => {
    const { scopedId, resolvedUrl } = registryInstallArgs(choice.registry);
    setError("");
    setInstalling(choice.key);
    try {
      await window.mainApi.widgets.install(scopedId, resolvedUrl);
      for (let i = 0; i < 20; i++) {
        const key = installedKeyFor(
          ComponentManager.map(),
          choice.registry,
          scopedId,
        );
        if (key) {
          onSwap(key);
          return;
        }
        // eslint-disable-next-line no-await-in-loop
        await wait(250);
      }
      setError(`Installed ${choice.name}, but it didn't load. Try again.`);
    } catch (err) {
      const reason = cleanIpcError((err && err.message) || "");
      if (isRegistryAuthError(reason)) setNeedsAuth(choice);
      else setError(`Couldn't install ${choice.name}. ${reason}`.trim());
    } finally {
      setInstalling(null);
    }
  };
  const pick = (choice) =>
    choice.source === "registry" ? install(choice) : onSwap(choice.key);

  return (
    <div
      className="flex flex-1 min-h-0 flex-col gap-3 overflow-y-auto p-4"
      data-testid="swap-widget"
    >
      <div className="flex flex-col gap-0.5">
        <span className="text-base font-semibold">Swap {name}</span>
        <span className={`text-xs ${t.muted}`}>
          {swapIntro(name, links, ComponentManager.config(component))}
        </span>
      </div>
      <SegmentedControl
        block
        size="sm"
        ariaLabel="Widgets from"
        value={show}
        onChange={(v) => {
          setShow(v);
          setShowAll(false);
        }}
        options={[
          { value: "all", label: "All" },
          { value: "installed", label: "Installed" },
          { value: "registry", label: "Registry" },
        ]}
      />
      <SearchInput
        value={query}
        onChange={(v) => {
          setQuery(v);
          setShowAll(false);
        }}
        placeholder="Search widgets..."
        ariaLabel="Search widgets"
      />
      {error ? (
        <span role="alert" className={`text-xs ${status.error.icon}`}>
          {error}
        </span>
      ) : null}
      {groups.map((group) => {
        const title = group && groupTitle(group, connections.same);
        return (
          <section
            key={group || "all"}
            aria-label={title || "Widgets"}
            className="flex flex-col gap-2"
          >
            {title ? (
              <span className={`pt-1 text-xs font-medium ${t.muted}`}>
                {title}
              </span>
            ) : null}
            {shown
              .filter((c) => !group || c.connection.group === group)
              .map((c) => (
                <Choice
                  key={c.key}
                  choice={c}
                  busy={installing === c.key}
                  disabled={installing !== null}
                  onPick={pick}
                />
              ))}
          </section>
        );
      })}
      {show !== "installed" && registry.isLoading ? (
        <span role="status" className={`text-xs ${t.muted}`}>
          Loading registry...
        </span>
      ) : null}
      {show !== "installed" && registry.error ? (
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs ${status.error.icon}`}>
            {registry.error}
          </span>
          <Button3 size="sm" title="Retry" onClick={registry.retry} />
        </div>
      ) : null}
      {!found.length && !(show !== "installed" && registry.isLoading) ? (
        <span className={`text-sm ${t.muted}`}>
          {query.trim() ? "No widgets match." : "No other widgets here."}
        </span>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {more > 0 ? (
          <Button3
            size="sm"
            title={`Show ${more} more`}
            onClick={() => setShowAll(true)}
          />
        ) : null}
        <Button3
          size="sm"
          title={`Keep ${name}`}
          disabled={installing !== null}
          onClick={onKeep}
        />
      </div>
      <RegistryAuthModal
        isOpen={!!needsAuth}
        setIsOpen={(open) => {
          if (!open) setNeedsAuth(null);
        }}
        onAuthenticated={() => {
          const choice = needsAuth;
          setNeedsAuth(null);
          if (choice) install(choice);
        }}
        onCancel={() => setNeedsAuth(null)}
        message="Sign in to install this widget from the Dash Registry."
      />
    </div>
  );
};

/** One listener that didn't carry over, with what can stand in for it. */
const LostRow = ({ title, about, options, value, onChange }) => {
  const t = useDashTokens();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-col gap-0.5">
        <span className={`text-sm font-medium ${t.text}`}>{title}</span>
        <span className={`text-xs ${t.muted}`}>{about}</span>
      </div>
      {options.length ? (
        <SelectInput
          ariaLabel={title}
          value={value}
          onChange={(v) => onChange(v && v.target ? v.target.value : v)}
          options={[{ value: "off", label: "Leave off" }, ...options]}
        />
      ) : null}
    </div>
  );
};

/**
 * After a swap: what it replaced, how much was kept, Undo, and what isn't
 * listening. `swap` is useWidgetSwap's `made`; nothing without one.
 */
export const SwapNotice = ({ swap, name }) => {
  const t = useDashTokens();
  if (!swap) return null;
  const { record, was, nameOf, options, onUndo, onPick } = swap;
  const chosen = record.chosen || {};
  const rows = [
    ...record.lost.sends.map((s) => ({
      key: `send:${s.event}`,
      title: sentence(humanizeName(s.event)),
      about: lostSendText({
        widgets: s.to.map((to) => nameOf(to)),
        bots: s.bots.map((b) => b.name),
        was,
        now: name,
      }),
      lost: { send: s },
    })),
    ...record.lost.hears.map((h) => ({
      key: `hear:${h.handler}|${h.event}`,
      title: sentence(humanizeName(h.event)),
      about: `${name} doesn't listen for this.`,
      lost: { hear: h },
    })),
  ];
  return (
    <div className="flex flex-col gap-4" data-testid="swap-notice">
      <div
        role="status"
        className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-sm ${t.surface} ${t.hairline}`}
      >
        <span>{replacedText(was, record)}</span>
        <Button3 size="sm" title="Undo" onClick={onUndo} />
      </div>
      {rows.length ? (
        <section aria-label="Not listening" className="flex flex-col gap-3">
          <SectionLabel>Not listening</SectionLabel>
          {rows.map((r) => {
            const opts = options(r.lost);
            return (
              <LostRow
                key={r.key}
                title={r.title}
                about={r.about}
                value={chosen[r.key] || "off"}
                options={opts.map((o) => ({
                  value: o.value,
                  label: pickLabel(o, nameOf),
                }))}
                onChange={(v) =>
                  onPick(r.key, opts.find((o) => o.value === v) || null)
                }
              />
            );
          })}
        </section>
      ) : null}
    </div>
  );
};
