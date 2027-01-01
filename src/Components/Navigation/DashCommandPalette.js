import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { APP_PAGES } from "./appPages";
import { useJobs } from "../../hooks/useJobs";
import { jobNumberText, jobTitleText, openJob } from "../Jobs/jobText";
import { usePauseAll } from "../PlannerRail/usePlannerOpen";
import { runTeam, testTeam } from "../Bots/teamRun";
import { SCHEDULE_ONLY, byHandOn } from "../../utils/dashboardWorkflow";

/**
 * DashCommandPalette — the command bar, ⌘K (the approved CommandBar board,
 * DASH-311): one field, then what matches it in two groups — "Do it"
 * (actions: run the dashboard's team now, its self-test, pause all bots,
 * its Listeners, add a bot, then Dash's own: Create…, New Dashboard, …)
 * and "Open" (recent jobs, the other dashboards, Settings' pages, …).
 * ↑↓ move, ↵ runs the one picked, Escape (or a click outside) closes.
 *
 * Built here, not on dash-react's CommandPalette: it has no keyboard
 * moves, picked row or footer. Not on Panel either: a Panel draws a raw
 * field as a well, and the board's field is bare.
 *
 * What a command does goes out as it always did (the stage's callbacks);
 * every team's Run now and self-test go to its strip when it's on screen
 * ("dash:team-command"), else run through teamRun with a toast.
 */

/** Does every word typed start a word of the command (or its keywords)? */
export function matches(query, text) {
  const q = String(query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!q.length) return true;
  const words = String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9#]+/)
    .filter(Boolean);
  return q.every((w) => words.some((x) => x.startsWith(w)));
}

/** "Job #12 · DASH-251 · formatCount" */
export function jobLabel(job) {
  const n = jobNumberText(job);
  const title = jobTitleText(job);
  return [n ? `Job ${n}` : "Job", title].filter(Boolean).join(" · ");
}

// The board shows the latest job.
export const RECENT_JOBS = 1;

/**
 * The commands, in the board's order: [{ group, key, label, keywords?,
 * hint?, disabled?, run }]. `on` holds what each does; a command whose callback
 * isn't there isn't listed.
 */
export function commandList({
  workspaces = [],
  currentWorkspaceId = null,
  teams = [],
  jobs = [],
  pausedAll = false,
  canPauseAll = false,
  providers = {},
  themes = {},
  currentThemeKey = null,
  themeVariant = "dark",
  debugMode = false,
  on = {},
} = {}) {
  const ws =
    (workspaces || []).find(
      (w) => currentWorkspaceId != null && w.id === currentWorkspaceId,
    ) || null;
  const name = ws ? ws.name || "this dashboard" : null;
  const doIt = [];
  const open = [];
  // Every dashboard with a team (DASH-311): its Run now, then its
  // self-test, the shown dashboard's first. "run algolia" narrows them.
  if (on.teamCommand) {
    const withTeam = new Set((teams || []).map(String));
    const teamWs = (workspaces || []).filter(
      (w) => w && withTeam.has(String(w.id)),
    );
    teamWs.sort((a, b) =>
      ws && a.id === ws.id ? -1 : ws && b.id === ws.id ? 1 : 0,
    );
    const nameOf = (w) => w.name || "Untitled";
    // Only its schedule starts it (DASH-321): shown, disabled, saying so.
    const only = (w) =>
      byHandOn(w) ? {} : { disabled: true, hint: SCHEDULE_ONLY };
    for (const w of teamWs) {
      doIt.push({
        key: `team-run-${w.id}`,
        label: `Run ${nameOf(w)} team now`,
        keywords: "start go",
        run: () => on.teamCommand(w, "run"),
        ...only(w),
      });
    }
    for (const w of teamWs) {
      doIt.push({
        key: `team-test-${w.id}`,
        label: `Test the ${nameOf(w)} team`,
        keywords: "self-test check first job",
        run: () => on.teamCommand(w, "test"),
        ...only(w),
      });
    }
  }
  if (canPauseAll && on.togglePauseAll) {
    doIt.push({
      key: "pause-all",
      label: pausedAll ? "Resume all bots" : "Pause all bots",
      keywords: pausedAll ? "turn on unpause" : "stop hold",
      run: on.togglePauseAll,
    });
  }
  if (ws && on.openDashboardSettings) {
    doIt.push({
      key: "listeners",
      label: "Dashboard settings › Wiring",
      keywords: "events listeners wire",
      run: () => on.openDashboardSettings("listeners"),
    });
  }
  if (ws && on.addBot) {
    doIt.push({
      key: "add-bot",
      label: `Add a bot to ${name}`,
      keywords: "new create",
      run: () => on.addBot(ws.id),
    });
  }
  // Dash's own actions (kept; the board has no place for them).
  if (on.create)
    doIt.push({
      key: "create",
      label: "Create…",
      keywords: "new",
      hint: "⌘N",
      run: on.create,
    });
  if (on.newDashboard)
    doIt.push({
      key: "new-dashboard",
      label: "New Dashboard",
      run: on.newDashboard,
    });
  if (on.loadDashboard)
    doIt.push({
      key: "load-dashboard",
      label: "Load Dashboard…",
      keywords: "import",
      run: on.loadDashboard,
    });
  if (on.newFolder)
    doIt.push({ key: "new-folder", label: "New Folder", run: on.newFolder });
  if (on.newProvider)
    doIt.push({
      key: "new-provider",
      label: "Create New Connection",
      keywords: "connect",
      run: on.newProvider,
    });
  if (on.toggleVariant)
    doIt.push({
      key: "toggle-variant",
      label: `Toggle ${themeVariant === "dark" ? "Light" : "Dark"} Mode`,
      keywords: "theme",
      run: on.toggleVariant,
    });
  if (on.themeEditor)
    doIt.push({
      key: "theme-editor",
      label: "Open Theme Editor…",
      keywords: "theme",
      run: on.themeEditor,
    });
  if (on.changeTheme) {
    for (const [key, theme] of Object.entries(themes || {})) {
      doIt.push({
        key: `theme-${key}`,
        label: `Use theme ${(theme && theme.name) || key}`,
        hint: key === currentThemeKey ? "active" : null,
        run: () => on.changeTheme(key),
      });
    }
  }
  if (on.toggleDebug)
    doIt.push({
      key: "debug",
      label: `Toggle Debug Mode ${debugMode ? "(On)" : "(Off)"}`,
      run: on.toggleDebug,
    });

  // Open: recent jobs, the other dashboards, Settings' pages.
  for (const j of (jobs || []).slice(0, RECENT_JOBS)) {
    if (!j || j.id == null) continue;
    open.push({
      key: `job-${j.id}`,
      label: jobLabel(j),
      keywords: "job",
      run: () => (on.openJob ? on.openJob(j.id) : openJob(j.id)),
    });
  }
  if (on.openWorkspace) {
    for (const w of workspaces || []) {
      if (!w || (ws && w.id === ws.id)) continue;
      open.push({
        key: `ws-${w.id}`,
        label: w.name || "Untitled",
        keywords: "dashboard",
        run: () => on.openWorkspace(w),
      });
    }
  }
  if (on.openPage) {
    for (const p of APP_PAGES) {
      open.push({
        key: `page-${p.key}`,
        label: `Settings › ${p.label}`,
        keywords: "go to",
        run: () => on.openPage(p.key),
      });
    }
  }
  if (on.openProvider) {
    for (const [pname, provider] of Object.entries(providers || {})) {
      open.push({
        key: `prov-${pname}`,
        label: `Settings › Connections › ${pname}`,
        keywords: (provider && provider.type) || "",
        run: () => on.openProvider(pname),
      });
    }
  }
  if (on.discover)
    open.push({
      key: "discover-widgets",
      label: "Discover Widgets",
      keywords: "install",
      run: on.discover,
    });
  if (on.settings)
    open.push({
      key: "settings",
      label: "Application Settings",
      hint: "⌘,",
      run: on.settings,
    });
  return [
    ...doIt.map((c) => ({ ...c, group: "Do it" })),
    ...open.map((c) => ({ ...c, group: "Open" })),
  ];
}

const notify = (detail) =>
  window.dispatchEvent(new CustomEvent("dash:notify", { detail }));

/**
 * A team's Run now or self-test from the bar (DASH-311), for any
 * dashboard: its strip takes it when it's on screen (and says what
 * happened there); otherwise teamRun does exactly what the strip does and
 * a toast says how it went — when it can't start, why, with a way to open
 * that dashboard.
 * @param {{ id, name }} workspace
 * @param {"run"|"test"} action
 */
export async function runTeamCommand(
  workspace,
  action,
  { onOpenWorkspace = null } = {},
) {
  const detail = { workspaceId: workspace.id, action, handled: false };
  window.dispatchEvent(new CustomEvent("dash:team-command", { detail }));
  if (detail.handled) return null;
  const name = workspace.name || "This dashboard";
  const open = onOpenWorkspace
    ? { label: `Open ${name}`, run: () => onOpenWorkspace(workspace) }
    : null;
  const r =
    action === "test"
      ? await testTeam(workspace.id)
      : await runTeam(workspace.id, {
          onStart: () =>
            notify({ type: "info", message: `Running the ${name} team…` }),
        });
  if (r.ok) {
    notify({ type: "success", title: name, message: r.text });
    if (r.jobId) openJob(r.jobId);
  } else {
    notify({
      type: "warning",
      title: name,
      message: r.text,
      duration: 8000,
      ...(r.fix && open ? { action: open } : {}),
    });
  }
  return r;
}

/** The dashboards whose team has a bot besides its lead (ids as strings). */
export function teamsOf(bots = []) {
  const out = new Set();
  for (const b of bots || []) {
    if (!b || b.workspaceId == null) continue;
    if (b.role === "lead" || b.system === "dash-team") continue;
    out.add(String(b.workspaceId));
  }
  return [...out];
}

/** Every team, read while the bar is open. */
function useTeams(isOpen) {
  const [teams, setTeams] = useState([]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const api =
      typeof window !== "undefined" && window.mainApi
        ? window.mainApi.bots
        : null;
    if (!api || !api.list) return undefined;
    let alive = true;
    Promise.resolve(api.list())
      .then((l) => alive && setTeams(teamsOf(Array.isArray(l) ? l : [])))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isOpen]);
  return teams;
}

const KBD = {
  fontFamily: "var(--mono)",
  fontSize: 11,
  border: "1px solid var(--hairline-strong)",
  borderRadius: 4,
  padding: "1px 5px",
  color: "var(--text-3)",
};

export const DashCommandPalette = ({
  isOpen,
  setIsOpen,
  workspaces = [],
  // The dashboard shown: its team's commands and Listeners.
  currentWorkspaceId = null,
  providers = {},
  themes = {},
  currentThemeKey = null,
  themeVariant = "dark",
  onOpenWorkspace = null,
  onCreateNewWorkspace = null,
  onCreateNewFolder = null,
  onLoadDashboard = null,
  // Starts a Dash Lead conversation (lead-workspace release 3c).
  onCreate = null,
  onChangeTheme = null,
  onOpenThemeManager = null,
  onToggleThemeVariant = null,
  onCreateNewProvider = null,
  // Opens a provider on the Providers page (app-navigation NAV-007 AC2).
  onOpenProviderDetail = null,
  onOpenSettings = null,
  onToggleDebugMode = null,
  debugMode = false,
  onOpenDiscover = null,
  // Settings' pages (app-navigation NAV-004 AC3).
  onOpenPage = null,
  // The shown dashboard's settings window, on a page ("listeners").
  onOpenDashboardSettings = null,
}) => {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const pauseAll = usePauseAll();
  const { jobs } = useJobs(null, {
    limit: RECENT_JOBS,
    work: true,
    skip: !isOpen,
  });
  const teams = useTeams(isOpen);

  // ⌘K / Ctrl+K opens and closes it, anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setIsOpen]);
  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setAt(0);
    } else if (inputRef.current) inputRef.current.focus();
  }, [isOpen]);

  const all = useMemo(
    () =>
      commandList({
        workspaces,
        currentWorkspaceId,
        teams,
        jobs,
        pausedAll: pauseAll.paused,
        canPauseAll: pauseAll.can,
        providers,
        themes,
        currentThemeKey,
        themeVariant,
        debugMode,
        on: {
          teamCommand: (w, action) =>
            runTeamCommand(w, action, { onOpenWorkspace }),
          togglePauseAll: async () => {
            const was = pauseAll.paused;
            await pauseAll.toggle();
            window.dispatchEvent(
              new CustomEvent("dash:notify", {
                detail: {
                  type: "success",
                  message: was ? "All bots are back on." : "All bots paused.",
                },
              }),
            );
          },
          openDashboardSettings: onOpenDashboardSettings,
          addBot: (workspaceId) =>
            window.dispatchEvent(
              new CustomEvent("dash:new-bot", { detail: { workspaceId } }),
            ),
          create: onCreate,
          newDashboard: onCreateNewWorkspace,
          loadDashboard: onLoadDashboard,
          newFolder: onCreateNewFolder,
          newProvider: onCreateNewProvider,
          toggleVariant: onToggleThemeVariant,
          themeEditor: onOpenThemeManager,
          changeTheme: onChangeTheme,
          toggleDebug: onToggleDebugMode,
          openWorkspace: onOpenWorkspace,
          openPage: onOpenPage,
          openProvider: onOpenProviderDetail,
          discover: onOpenDiscover,
          settings: onOpenSettings,
        },
      }),
    // The callbacks are the stage's; their identity changing doesn't
    // change the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      workspaces,
      currentWorkspaceId,
      teams,
      jobs,
      pauseAll.paused,
      pauseAll.can,
      providers,
      themes,
      currentThemeKey,
      themeVariant,
      debugMode,
      isOpen,
    ],
  );
  const shown = all.filter((c) =>
    matches(query, `${c.label} ${c.keywords || ""}`),
  );
  const pick = Math.min(at, Math.max(0, shown.length - 1));

  const close = useCallback(() => setIsOpen(false), [setIsOpen]);
  const runIt = (c) => {
    if (!c || c.disabled) return;
    close();
    if (c.run) c.run();
  };
  const onKeyDown = (e) => {
    const n = shown.length;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (n) setAt((pick + 1) % n);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (n) setAt((pick - 1 + n) % n);
    } else if (e.key === "Enter") {
      e.preventDefault();
      runIt(shown[pick]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  useEffect(() => {
    const el =
      listRef.current &&
      listRef.current.querySelector(`[data-command-index="${pick}"]`);
    if (el && typeof el.scrollIntoView === "function")
      el.scrollIntoView({ block: "nearest" });
  }, [pick]);

  if (!isOpen) return null;
  let lastGroup = null;
  return (
    <div className="fixed inset-0 z-50" data-testid="command-bar">
      <div
        className="absolute inset-0"
        style={{ background: "rgba(5, 6, 10, 0.55)" }}
        aria-hidden="true"
        onMouseDown={close}
      />
      <div
        role="dialog"
        aria-label="Command bar"
        className="relative mx-auto overflow-hidden"
        style={{
          marginTop: 120,
          width: "min(680px, calc(100% - 32px))",
          borderRadius: 14,
          border: "1px solid var(--hairline-strong)",
          boxShadow: "0 32px 64px rgba(0, 0, 0, 0.6)",
          background: "var(--solid)",
        }}
        onKeyDown={onKeyDown}
      >
        <div className="flex flex-col">
          <div
            className="flex flex-row items-center gap-2.5"
            style={{
              padding: "14px 16px",
              borderBottom: "1px solid var(--hairline)",
            }}
          >
            <input
              ref={inputRef}
              type="text"
              aria-label="Command"
              value={query}
              placeholder="Type a command or search"
              onChange={(e) => {
                setQuery(e.target.value);
                setAt(0);
              }}
              className="flex-1 min-w-0 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 p-0"
              style={{ fontSize: 16, color: "var(--text)" }}
            />
            <span style={KBD}>esc</span>
          </div>
          <div
            ref={listRef}
            className="overflow-y-auto"
            style={{ maxHeight: "min(60vh, 480px)" }}
          >
            {shown.length ? null : (
              <div
                className="dr-role-faint"
                style={{ padding: "12px 16px", fontSize: 13 }}
              >
                Nothing matches.
              </div>
            )}
            {shown.map((c, i) => {
              const head = c.group !== lastGroup ? c.group : null;
              lastGroup = c.group;
              const on = i === pick;
              return (
                <React.Fragment key={c.key}>
                  {head ? (
                    <div
                      className="uppercase"
                      style={{
                        fontSize: 11,
                        letterSpacing: ".08em",
                        color: "var(--text-label)",
                        padding: "12px 16px 4px",
                      }}
                    >
                      {head}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    data-command-index={i}
                    data-group={c.group}
                    className={`flex flex-row items-center justify-between gap-3 w-full text-left ${
                      on ? "dr-list-row-selected" : ""
                    }`}
                    style={{
                      padding: "10px 16px",
                      fontSize: 14,
                      color: "var(--text)",
                    }}
                    onMouseMove={on ? undefined : () => setAt(i)}
                    onClick={() => runIt(c)}
                    aria-disabled={c.disabled ? true : undefined}
                  >
                    <span
                      className={`truncate ${c.disabled ? "dr-role-faint" : ""}`}
                    >
                      {c.label}
                    </span>
                    {on && !c.disabled ? (
                      <span style={KBD}>↵</span>
                    ) : c.hint ? (
                      <span className="dr-role-faint" style={{ fontSize: 12 }}>
                        {c.hint}
                      </span>
                    ) : null}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
          <div
            className="flex flex-row flex-wrap gap-4"
            style={{
              padding: "10px 16px",
              borderTop: "1px solid var(--hairline)",
              fontSize: 12,
              color: "var(--text-3)",
            }}
          >
            <span>↑↓ move</span>
            <span>↵ run</span>
          </div>
        </div>
      </div>
    </div>
  );
};
