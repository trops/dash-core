import React, { useState, useEffect, useMemo, useContext, useRef } from "react";
import { keepLatest } from "./botFormMerge";
import ProgramPicker from "../../Bots/ProgramPicker";
import { BotStepsSection } from "../../Bots/BotStepsSection";
import { stepTextsOf, readStepTexts, stepFields } from "../../Bots/stepsView";
import { PROGRAM_SOURCE, PROGRAM_SOURCE_OPTION } from "../../Bots/programView";
import {
  AlertBanner,
  Button,
  Button3,
  InputText,
  TextArea,
  SelectInput,
  Checkbox,
  EmptyState,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  Switch,
  ThemeContext,
} from "@trops/dash-react";
import {
  KIND_ALL,
  FILTER_MIN_PROVIDERS,
  filterBotProviders,
  kindOptions,
  filterSummary,
  hiddenPickedNote,
} from "./botProviderFilter";
import {
  FREQUENCIES,
  DAYS_OF_WEEK,
  DAYS_OF_MONTH,
  TIME_OPTIONS,
  DEFAULT_SCHEDULE,
  buildCron,
  parseCron,
} from "./cronBuilder";
import {
  buildWidgetEventCatalog,
  describeSubscription,
  buildBotEventCatalog,
  buildTriggerOptions,
} from "./eventCatalog";
import { dashboardOptions, offTeamSubscriptions } from "../../Bots/teamUtils";
import { actionText, isHandOnSub } from "../../Bots/triggerActionView";
import { resultNameFor } from "./resultNames";
import { BotBudgetSection } from "../../Bots/BotBudgetSection";
import {
  JOB_ROWS,
  STYLE_LABELS,
  STYLE_OPTIONS,
  effectiveJobModel,
} from "../sections/aiSettingsText";
import { ModelPicker } from "../ModelPicker";
import { choiceLabel, choiceNow, isLatest } from "../modelChoices";
import { cleanIpcError } from "../../../utils/errorUtils";
import { BuiltinInstructions } from "./BuiltinInstructions";
import { AlwaysAllowedList } from "../../Bots/AlwaysAllowedList";
import { useBotTest } from "../../Bots/useBotTest";
import { TestResult } from "../../Bots/TestResult";
import { BotOwnSettings, missingRequired } from "../../Bots/BotSettings";
import { SendsWorkTo } from "../../Bots/SendsWorkTo";
import {
  SETTINGS_SECTIONS,
  SettingsSection,
  startOpen,
  toggleOpen,
} from "./SettingsSection";
import { useBotSkills } from "./BotSkillsField";

/**
 * BotDetail — create/edit form for a Bot Factory bot (Settings → Bots).
 *
 * Built for a non-technical user: Providers (the user's Dash MCP providers —
 * what the bot can use), the AI model, and the schedule are all
 * pick-from-a-list, never free text. "Provider" always means a Dash provider;
 * the LLM choice is labelled "Model source". The raw cron lives behind an "Advanced"
 * toggle for power users. All inputs are @trops/dash-react primitives.
 */

// Friendly, Title-case provider labels for the dropdown.
// The Instructions box's floor (about three lines): an auto-growing box
// measured while its Settings section was closed would otherwise collapse
// to a sliver (DASH-127 follow-up).
export const INSTRUCTIONS_MIN_HEIGHT = { minHeight: "4.5rem" };

const PROVIDER_LABELS = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  xai: "xAI",
};
const AI_PROVIDER_TYPES = Object.keys(PROVIDER_LABELS);

function presentProviderTypes(providers) {
  const present = [];
  for (const p of Object.values(providers || {})) {
    if (p && AI_PROVIDER_TYPES.includes(p.type) && !present.includes(p.type)) {
      present.push(p.type);
    }
  }
  return present;
}

// Model source of a bot with no AI model of its own (provider: null): it
// runs on what Settings › AI says — Claude Code (CLI) or the Anthropic API
// key (electron/bots/runProvider.js).
const USE_DEFAULT_PROVIDER = "default";

const backendProviderOf = (ai) =>
  ai && ai.backend === "api" ? "anthropic" : "claude-code";

function defaultProviderOption(ai) {
  return {
    value: USE_DEFAULT_PROVIDER,
    label: `Default — ${
      backendProviderOf(ai) === "anthropic"
        ? "Anthropic API key"
        : "Claude Code (CLI)"
    } (from Settings › AI)`,
  };
}

// The job whose defaults a bot follows (electron/bots/aiDefaults.js jobOf).
function jobOfBot(bot) {
  if (bot && bot.system === "dash-team") {
    return bot.role === "dashlead" ? "dashLead" : bot.role;
  }
  return bot && bot.role === "lead" ? "leads" : "bots";
}

// A run limit field's text → its saved value (empty = the default).
const limitValue = (text, decimal) => {
  const t = String(text || "")
    .trim()
    .replace(/^\$/, "");
  if (!t) return undefined;
  const n = Number(t);
  return n > 0 && (decimal || Number.isInteger(n)) ? n : undefined;
};

function providerOptionsFrom(providers) {
  return [
    ...presentProviderTypes(providers).map((t) => ({
      value: t,
      label: PROVIDER_LABELS[t] || t,
    })),
    // Auth via the logged-in Claude Code CLI — no API key needed. Runs on the
    // Claude Agent engine (native tools).
    { value: "claude-code", label: "Claude Code (CLI) — no API key" },
  ];
}

// The settings section a refusal's fix names (DASH-115), by its test id.
const FOCUS_IDS = {
  commands: "bot-commands",
  folders: "bot-work-folders",
  tools: "bot-builtin-tools",
  providers: "bot-providers",
};

/**
 * The model source to pre-select for a new bot: the default (Settings › AI).
 * An API key of its own is used only when the user picks it for the bot.
 */
function defaultProviderId() {
  return USE_DEFAULT_PROVIDER;
}

const APPROVAL_HINTS = {
  ask: "Read-only tools run without asking; anything that sends, changes or deletes asks first, unless you chose Always allow.",
  "ask-every":
    "Asks before every tool, reads included, unless you chose Always allow.",
  allow:
    "Runs every tool without asking. When its team lead asks it, these still ask first: tools that delete or send (unless you chose Always allow), and file changes, shell commands and web fetches.",
  unattended:
    "Never asks, on any run, its lead's included: inside its folders it reads, writes, deletes and runs commands; anything outside them is refused. Its checks still hold its work. Needs at least one folder.",
};

// What a bot may do on the computer itself (DASH-27).
const BUILTIN_OPTIONS = [
  { value: "none", label: "None" },
  { value: "read-only", label: "Read files" },
  { value: "all", label: "All" },
];
const BUILTIN_HINTS = {
  none: "Uses only its providers' tools: no files, no shell commands, no web fetches.",
  "read-only":
    "Can read and search files (Read, Glob, Grep). It can't write files or run shell commands.",
  all: "Can read, write and edit files, run shell commands and fetch web pages, as its approval policy allows.",
};

const APPROVAL_OPTIONS = [
  { value: "ask", label: "Ask before external actions" },
  { value: "ask-every", label: "Ask before every tool" },
  { value: "allow", label: "Allow without prompting" },
  { value: "unattended", label: "Unattended (never asks; only its folders)" },
];

// Events that arrive while the bot is paused or over budget (US-011 AC8).
const WHILE_PAUSED_OPTIONS = [
  { value: "queue", label: "Run them when it's resumed" },
  { value: "drop", label: "Skip them" },
];

// "" → derive the engine from the provider (tool-loop). The Claude Agent engine
// gives the bot native file/shell/code tools.
const ENGINE_OPTIONS = [
  { value: "", label: "Standard (default)" },
  { value: "claude-agent", label: "Claude Agent (native tools)" },
];

// Server ids are lower-case; show a friendlier label without changing the value
// the runner resolves against.
const SERVER_LABELS = {
  github: "GitHub",
  gitlab: "GitLab",
  openai: "OpenAI",
  gmail: "Gmail",
  slack: "Slack",
  notion: "Notion",
  linear: "Linear",
};
function prettyServer(name) {
  if (SERVER_LABELS[name]) return SERVER_LABELS[name];
  return String(name || "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// "search_emails" / "list-calendars" → "Search emails" / "List calendars".
function prettyTool(name) {
  const words = String(name || "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Stable default so the event-catalog memo doesn't recompute every render.
const EMPTY_LIST = [];

function getMainApi() {
  return typeof window !== "undefined" ? window.mainApi : null;
}

// A copied bot's settings the form doesn't show, saved as they came.
const CARRIED = ["modelSelection", "allowedTools"];
const carried = (initial) =>
  Object.fromEntries(
    CARRIED.filter((k) => initial[k] !== undefined).map((k) => [k, initial[k]]),
  );

export const BotDetail = ({
  bot = null,
  isCreating = false,
  providers = {},
  // Dashboards + widget-config lookup → the "Run on events" picker.
  workspaces = EMPTY_LIST,
  getWidgetConfig = null,
  // All bots → "Another bot" events (completed / failed / tool.*).
  bots = EMPTY_LIST,
  // A new bot created from a dashboard joins that dashboard's team.
  defaultWorkspaceId = null,
  onSave,
  onCancel,
  onDelete,
  // (dirty: boolean) — unsaved-changes signal for hosts that guard leaving
  // the form (the Bots view's inline Settings tab).
  onDirtyChange = null,
  // Optional "Discard changes" (the Bots view's inline Settings tab): the
  // host resets the form; enabled only with unsaved changes.
  onDiscard = null,
  // In a dashboard's Bots view: a new bot can show its results on that
  // dashboard (TEAM-012). Passed to onSave as { showOnDashboard }.
  canShowOnDashboard = false,
  // Optional content at the top of the form's scroll area — scrolls with
  // the form instead of staying pinned above it.
  header = null,
  // The edit panel's bot tabs (create-entry PRD CRE-006 AC5): show only
  // "instructions" (name, instructions, team, model, schedule, events,
  // results) or "access" (providers + tools, approval policy). null = all.
  section = null,
  // The edit panel: no Save/Discard/Delete — each valid change goes to
  // onChange(definition, opened) right away and waits for the dashboard's
  // Save, which merges it over the latest copy (keepLatest).
  stageChanges = false,
  onChange = null,
  // The bot page shows the budget on its Spending tab instead (NAV-016).
  showBudget = true,
  // A new bot filled in from a copy of another (botCopy's `initial`): the
  // form starts from it; nothing is saved until Create.
  initial = null,
  // (definition) — a new bot's form closed before it was created
  // (bot-test-run TST-003): what was typed, to keep in Recent.
  onLeave = null,
  // A section to scroll to on open (DASH-115: a Blocked card's fix):
  // "commands", "folders", "tools" or "providers".
  focus = null,
}) => {
  const from = bot || initial;
  useEffect(() => {
    if (!focus || typeof document === "undefined") return;
    const id = FOCUS_IDS[focus];
    const el = id ? document.querySelector(`[data-testid="${id}"]`) : null;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const showInstructions = !section || section === "instructions";
  const showAccess = !section || section === "access";
  // A Dash team role (CRE-011) is never on a dashboard and only runs when
  // Dash hands it work — no Team, Schedule, events or Results.
  const isTeamRole = !!bot && bot.system === "dash-team";
  // Leads and Dash team roles have built-in instructions (TEAM-017): the
  // user's own are optional.
  const hasBuiltin = isTeamRole || (!!bot && bot.role === "lead");
  const [showOnDashboard, setShowOnDashboard] = useState(true);
  const [name, setName] = useState(from?.name || "");
  const [instructions, setInstructions] = useState(from?.instructions || "");
  // A bot without its own AI model shows (and keeps) the default, Settings ›
  // AI's; a new bot starts on it too.
  const [provider, setProvider] = useState(
    from?.step
      ? PROGRAM_SOURCE
      : from?.provider || defaultProviderId(providers),
  );
  // A bot that runs a program instead of an AI (DASH-221).
  const [step, setStep] = useState(from?.step || null);
  // Its setup, teardown and always (DASH-221), as JSON text.
  const [stepTexts, setStepTexts] = useState(() => stepTextsOf(from));
  const stepLists = useMemo(() => readStepTexts(stepTexts), [stepTexts]);
  const program = provider === PROGRAM_SOURCE;
  // Settings › AI: the backend, each job's default model and style, limits.
  const [ai, setAi] = useState(null);
  useEffect(() => {
    let alive = true;
    const api = getMainApi();
    if (!api?.bots?.getSettings) return undefined;
    Promise.resolve(api.bots.getSettings())
      .then((s) => {
        if (alive) setAi((s && s.aiResolved) || null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const usesDefault = provider === USE_DEFAULT_PROVIDER;
  const effectiveProvider = usesDefault ? backendProviderOf(ai) : provider;
  const [model, setModel] = useState(from?.model || "");
  const [style, setStyle] = useState(from?.style || "");
  const ownLimits = from?.runLimits || {};
  const limitText = (v) => (v === undefined || v === null ? "" : String(v));
  const [stepsLimit, setStepsLimit] = useState(limitText(ownLimits.steps));
  const [costLimit, setCostLimit] = useState(limitText(ownLimits.costPerRun));
  const [minutesLimit, setMinutesLimit] = useState(
    limitText(ownLimits.minutes),
  );
  const [engine, setEngine] = useState(from?.engine || "");
  const [approvalPolicy, setApprovalPolicy] = useState(
    from?.approvalPolicy || "ask",
  );
  const approvalHint = APPROVAL_HINTS[approvalPolicy] || null;
  // Left out on a bot → all of them (DASH-27).
  const [builtinTools, setBuiltinTools] = useState(
    from?.builtinTools === "none" || from?.builtinTools === "read-only"
      ? from.builtinTools
      : "all",
  );
  // Strict (DASH-116): only what's listed. Left out → its team's default
  // (on with the standard handoff), read below.
  const [strict, setStrict] = useState(
    from?.strict === true ? true : from?.strict === false ? false : null,
  );
  const [teamStrict, setTeamStrict] = useState(false);
  const strictTeam = from?.workspaceId ?? null;
  useEffect(() => {
    const api = typeof window !== "undefined" && window.mainApi;
    const get = api && api.bots && api.bots.getTeamSettings;
    if (typeof get !== "function" || strictTeam == null) return undefined;
    let live = true;
    Promise.resolve(get(strictTeam))
      .then((t) => {
        if (live) setTeamStrict(!!(t && t.usesHandoffs === true));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [strictTeam]);
  // Folders it works in, and its shell commands (flows PRD, phase 5).
  const [projects, setProjects] = useState(
    Array.isArray(from?.projects) ? from.projects : [],
  );
  const [allowedCommands, setAllowedCommands] = useState(
    ((from?.commands && from.commands.allowed) || []).join("\n"),
  );
  const [blockedCommands, setBlockedCommands] = useState(
    ((from?.commands && from.commands.blocked) || []).join("\n"),
  );
  // Events that arrive while it's paused or over budget (US-011 AC8).
  const [whilePaused, setWhilePaused] = useState(
    from?.whilePaused === "drop" ? "drop" : "queue",
  );

  // --- Providers: the user's Dash MCP providers (Settings → Providers) ---
  const [selectedServers, setSelectedServers] = useState(
    from?.mcpServers || [],
  );
  // Per-provider narrowing within the provider's declared tools:
  // { [providerName]: string[] }. No entry → every tool the provider allows.
  const [toolSelections, setToolSelections] = useState(
    from?.toolSelections || {},
  );
  const [toolSources, setToolSources] = useState([]);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);
  // The list's filters — what shows, never what's picked.
  const [providerQuery, setProviderQuery] = useState("");
  const [providerKind, setProviderKind] = useState(KIND_ALL);
  const [pickedOnly, setPickedOnly] = useState(false);
  const [pickedOnlyNames, setPickedOnlyNames] = useState(null);
  // --- Model options (fetched per provider) ---
  const [modelOptions, setModelOptions] = useState([]);

  // --- Schedule (friendly dropdowns; raw cron behind Advanced) ---
  const initialCron = from?.schedules?.[0]?.cron || "";
  const parsed = parseCron(initialCron);
  const [frequency, setFrequency] = useState(
    parsed.frequency === "custom" ? "off" : parsed.frequency,
  );
  const [time, setTime] = useState(parsed.time || DEFAULT_SCHEDULE.time);
  const [dayOfWeek, setDayOfWeek] = useState(
    parsed.dayOfWeek || DEFAULT_SCHEDULE.dayOfWeek,
  );
  const [dayOfMonth, setDayOfMonth] = useState(
    parsed.dayOfMonth || DEFAULT_SCHEDULE.dayOfMonth,
  );
  const [advanced, setAdvanced] = useState(parsed.frequency === "custom");
  const [advancedCron, setAdvancedCron] = useState(initialCron);
  const [schedulePrompt, setSchedulePrompt] = useState(
    from?.schedules?.[0]?.prompt || "",
  );

  // --- Run-on-events (subscriptions) ---
  // Picked, never typed: Dashboard › Widget › Event from the widgets' declared
  // events. Each saved subscription keeps its runtime eventType plus a
  // structured source (see eventCatalog.js).
  const [subscriptions, setSubscriptions] = useState(
    (from?.subscriptions || []).filter((s) => s && s.eventType),
  );
  const eventCatalog = useMemo(
    () => buildWidgetEventCatalog(workspaces, getWidgetConfig),
    [workspaces, getWidgetConfig],
  );
  // Team = the dashboard this bot belongs to ("" = Unassigned). A bot on a
  // team only hears its own dashboard's events (bot-teams TEAM-001).
  const [team, setTeam] = useState(() => {
    const id = bot ? bot.workspaceId : defaultWorkspaceId;
    return id === undefined || id === null || id === "" ? "" : String(id);
  });
  const { skillsDef, skillsField } = useBotSkills(from, team); // DASH-269
  const teamOptions = useMemo(
    () => [{ value: "", label: "Unassigned" }, ...dashboardOptions(workspaces)],
    [workspaces],
  );
  const offTeam = offTeamSubscriptions(subscriptions, team);
  // "Runs when…" (TEAM-012): one picker of everything that can trigger the
  // bot; a just-added trigger reminds the user to Save.
  // --- Results the bot reports to its dashboard (team-dashboards TD-001) ---
  const [publishes, setPublishes] = useState(() =>
    (from?.publishes || []).filter((p) => p && p.name),
  );
  // --- Its own settings (DASH-136): declared and kept on the bot ---
  const [ownSettings, setOwnSettings] = useState(() =>
    Array.isArray(from?.settings) ? from.settings : [],
  );
  const [settingValues, setSettingValues] = useState(() =>
    from?.settingValues && typeof from.settingValues === "object"
      ? from.settingValues
      : {},
  );
  const [newResultLabel, setNewResultLabel] = useState("");
  const [newResultDescription, setNewResultDescription] = useState("");

  function addResult() {
    const label = newResultLabel.trim();
    if (!label) return;
    const description = newResultDescription.trim();
    setPublishes((list) => [
      ...list,
      {
        name: resultNameFor(
          label,
          list.map((p) => p.name),
        ),
        label,
        ...(description ? { description } : {}),
      },
    ]);
    setNewResultLabel("");
    setNewResultDescription("");
  }

  function relabelResult(name, label) {
    setPublishes((list) =>
      list.map((p) => (p.name === name ? { ...p, label } : p)),
    );
  }

  function removeResult(name) {
    setPublishes((list) => list.filter((p) => p.name !== name));
  }

  const [pickTrigger, setPickTrigger] = useState("");
  const [triggerAdded, setTriggerAdded] = useState(false);

  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const hairline = `${currentTheme["border-neutral-dark"] || "border-gray-700"} dr-role-hairline`;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // "Saved" shows after a successful save until the next edit.
  const [justSaved, setJustSaved] = useState(false);

  // Unsaved changes: the editable fields now vs. when the form opened (or
  // last saved).
  const snapshot = JSON.stringify({
    name,
    instructions,
    provider,
    step,
    model,
    engine,
    style,
    stepsLimit,
    costLimit,
    minutesLimit,
    approvalPolicy,
    builtinTools,
    skillsDef,
    strict,
    whilePaused,
    selectedServers,
    toolSelections,
    projects,
    allowedCommands,
    blockedCommands,
    frequency,
    time,
    dayOfWeek,
    dayOfMonth,
    advanced,
    advancedCron,
    schedulePrompt,
    subscriptions,
    publishes,
    team,
    ownSettings,
    settingValues,
  });
  const [baseline, setBaseline] = useState(snapshot);
  const dirty = snapshot !== baseline;
  useEffect(() => {
    if (dirty) setJustSaved(false);
  }, [dirty]);
  useEffect(() => {
    if (typeof onDirtyChange === "function") onDirtyChange(dirty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);

  // Reload the provider list when one is added (a draft's gap installed
  // from here, or any provider saved) — the form keeps its edits.
  const [sourcesNonce, setSourcesNonce] = useState(0);
  useEffect(() => {
    const reload = () => setSourcesNonce((n) => n + 1);
    window.addEventListener("dash:provider-installed", reload);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener("dash:provider-installed", reload);
      window.removeEventListener("focus", reload);
    };
  }, []);

  // Discover the user's configured MCP providers — running or not. The bot
  // starts any that aren't running when it runs.
  useEffect(() => {
    let alive = true;
    const api = getMainApi();
    if (!api?.bots?.listToolSources) {
      setSourcesLoaded(true);
      return undefined;
    }
    Promise.resolve(api.bots.listToolSources(bot?.workspaceId || null))
      .then((sources) => {
        if (alive && Array.isArray(sources)) setToolSources(sources);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setSourcesLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [bot?.workspaceId, sourcesNonce]);

  // Fetch the model list for the chosen provider.
  useEffect(() => {
    let alive = true;
    const api = getMainApi();
    if (!api?.llm?.listModels) {
      setModelOptions([]);
      return undefined;
    }
    if (!effectiveProvider) {
      setModelOptions([]);
      return undefined;
    }
    api.llm
      .listModels(effectiveProvider)
      .then((res) => {
        if (alive) setModelOptions((res && res.models) || []);
      })
      .catch(() => {
        if (alive) setModelOptions([]);
      });
    return () => {
      alive = false;
    };
  }, [effectiveProvider]);

  // Configured providers + any the bot already has (so a provider that was
  // since removed still shows, checked, and isn't silently dropped on save).
  const availableServers = [
    ...toolSources.map((s) => ({ ...s, missing: false })),
    ...(selectedServers || [])
      .filter((name) => !toolSources.some((s) => s.name === name))
      .map((name) => ({
        name,
        running: false,
        toolCount: null,
        missing: true,
      })),
  ].map((s) => ({
    serverName: s.name,
    // A Claude connector by its own name; its status says what it is.
    label:
      s.connector && s.server
        ? String(s.server).replace(/^claude\.ai\s+/i, "")
        : prettyServer(s.name),
    // The provider's declared tools (or live tools if undeclared + running);
    // null → every tool, list not known yet.
    tools: Array.isArray(s.tools) ? s.tools : null,
    connector: !!s.connector,
    // No longer set up: its kind isn't known, so no tag.
    missing: !!s.missing,
    // The kind tag by the name says Claude connector; the status doesn't.
    status: s.missing
      ? "No longer set up on the Providers page"
      : s.connector
        ? s.status === "connected"
          ? `Connected · ${s.toolCount ?? 0} tools`
          : s.status === "needs-auth"
            ? "Sign in on claude.ai"
            : s.status === "disabled"
              ? "Turned off in Claude Code"
              : s.status
                ? "Not connected right now"
                : ""
        : s.running
          ? `Running · ${s.toolCount ?? 0} tools`
          : "Starts when the bot runs",
  }));
  const showProviderFilters = availableServers.length >= FILTER_MIN_PROVIDERS;
  const providerKinds = kindOptions(availableServers);
  const providerFilter = filterBotProviders(
    availableServers,
    showProviderFilters
      ? {
          query: providerQuery,
          kind: providerKinds ? providerKind : KIND_ALL,
          pickedOnly,
          pickedOnlyNames,
          picked: selectedServers,
        }
      : { picked: selectedServers },
  );
  // Picked only lists what was picked when it was turned on, so unticking
  // one there leaves it in place to tick again.
  const togglePickedOnly = (checked) => {
    setPickedOnly(checked);
    setPickedOnlyNames(checked ? [...selectedServers] : null);
  };
  const clearProviderFilters = () => {
    setProviderQuery("");
    setProviderKind(KIND_ALL);
    togglePickedOnly(false);
  };
  // Claude connectors only work on the Claude subscription (Claude Code CLI).
  const onSubscription = effectiveProvider === "claude-code";
  const pickedConnectors = availableServers.filter(
    (s) => s.connector && selectedServers.includes(s.serverName),
  );
  const connectorWarning =
    pickedConnectors.length && !onSubscription
      ? `${pickedConnectors.map((s) => s.label).join(", ")} ${
          pickedConnectors.length === 1
            ? "is a Claude connector. It only works"
            : "are Claude connectors. They only work"
        } when this bot runs on your Claude subscription, and this bot runs on ${
          effectiveProvider === "anthropic"
            ? "your API key"
            : "another AI provider"
        }.`
      : null;

  // The model and style it gets from Settings › AI, for the "Default" options.
  const job = jobOfBot(bot);
  const jobModel = ai ? effectiveJobModel(job, ai, modelOptions) : null;
  const jobStyle = ai && ai.defaults[job] ? ai.defaults[job].style : null;
  const runDefaults = ai
    ? {
        steps: ["planner", "builder", "checker", "scout"].includes(job)
          ? ai.limits.createSteps
          : ai.limits.steps,
        cost: ai.limits.costPerRun,
        minutes: ai.limits.minutes,
      }
    : null;
  const defaultHint = (v, unit = "") =>
    v ? `Default · ${unit === "$" ? "$" + v : v + unit}` : "Default · no limit";
  // First in the list: its job's default ("Bots default · Latest Haiku ·
  // now Haiku 5.5"); then Latest of a family; then one exact version.
  const jobName = (JOB_ROWS.find((r) => r.job === job) || {}).name || "Its";
  const defaultChoice = {
    value: "",
    label: `${jobName} default`,
    description: jobModel
      ? isLatest(jobModel)
        ? `${choiceLabel(modelOptions, jobModel)} · ${choiceNow(modelOptions, jobModel)}`
        : choiceLabel(modelOptions, jobModel)
      : "from Settings › AI",
  };

  const toggleServer = (serverName) => {
    setSelectedServers((prev) =>
      prev.includes(serverName)
        ? prev.filter((s) => s !== serverName)
        : [...prev, serverName],
    );
  };

  // Tools chosen for this bot that the provider doesn't have (DASH-72):
  // misspelt, or renamed upstream. They never run, so they're shown.
  const missingTools = (source) => {
    const sel = toolSelections[source.serverName];
    if (!Array.isArray(sel) || !Array.isArray(source.tools)) return [];
    return sel.filter((t) => !source.tools.includes(t));
  };
  const dropMissingTools = (serverName, allTools) =>
    setToolSelections((prev) => {
      const sel = Array.isArray(prev[serverName]) ? prev[serverName] : null;
      if (!sel) return prev;
      return {
        ...prev,
        [serverName]: sel.filter((t) => allTools.includes(t)),
      };
    });

  // Is `tool` allowed for this bot on `serverName`? No stored selection → yes.
  const isToolOn = (serverName, tool) => {
    const sel = toolSelections[serverName];
    return Array.isArray(sel) ? sel.includes(tool) : true;
  };

  // Toggle one tool. Selecting every tool again clears the entry (= all), so
  // a later provider-side addition is picked up automatically.
  const toggleTool = (serverName, allTools, tool) => {
    setToolSelections((prev) => {
      const current = Array.isArray(prev[serverName])
        ? prev[serverName]
        : [...allTools];
      const next = current.includes(tool)
        ? current.filter((t) => t !== tool)
        : allTools.filter((t) => t === tool || current.includes(t));
      const copy = { ...prev };
      if (next.length === allTools.length) delete copy[serverName];
      else copy[serverName] = next;
      return copy;
    });
  };

  const setAllTools = (serverName, on) => {
    setToolSelections((prev) => {
      const copy = { ...prev };
      if (on) delete copy[serverName];
      else copy[serverName] = [];
      return copy;
    });
  };

  // Other bots' events (this bot excluded — it can't trigger itself), for
  // labelling the triggers already on the bot.
  const botCatalog = useMemo(
    () => buildBotEventCatalog(bots, toolSources, bot?.id || null),
    [bots, toolSources, bot?.id],
  );

  // Everything that can trigger this bot, grouped (TEAM-012).
  const triggerOptions = useMemo(
    () =>
      buildTriggerOptions({
        team: team || null,
        workspaces,
        getWidgetConfig,
        bots,
        toolSources,
        botId: bot?.id || null,
        existing: subscriptions.map((s) => s.eventType),
      }),
    [
      team,
      workspaces,
      getWidgetConfig,
      bots,
      toolSources,
      bot?.id,
      subscriptions,
    ],
  );
  const pickedTrigger =
    triggerOptions.find((o) => o.value === pickTrigger) || null;

  const addSubscription = () => {
    if (!pickedTrigger) return;
    const sub = pickedTrigger.subscription;
    setSubscriptions((prev) =>
      prev.some((s) => s.eventType === sub.eventType) ? prev : [...prev, sub],
    );
    setPickTrigger("");
    setTriggerAdded(true);
  };

  const removeSubscription = (eventType) => {
    setSubscriptions((prev) => prev.filter((s) => s.eventType !== eventType));
  };

  // An existing bot saves only when something changed, so Save visibly does
  // something; a new bot can always be created once it has a name.
  // Test the form as it stands, before it's saved (bot-test-run). Not a
  // lead or Dash team role: they're asked in their conversation.
  const botTest = useBotTest();
  const [testPrompt, setTestPrompt] = useState("");
  const testRef = useRef(null);
  // The form as it was when the last finished test started: the test is
  // of the form as it is now only while they match.
  const testingSnapshot = useRef(null);
  const [testedSnapshot, setTestedSnapshot] = useState(null);
  useEffect(() => {
    if (botTest.sample) setTestedSnapshot(testingSnapshot.current);
  }, [botTest.sample]);
  const testedNow = testedSnapshot !== null && testedSnapshot === snapshot;
  // A new bot is created only once a test of it finishes (no bot that
  // can't run). Where tests can't run at all, nobody is trapped.
  const testsRun = !!getMainApi()?.bots?.test;
  const needsTest = isCreating && !hasBuiltin && testsRun && !testedNow;
  const canSave =
    name.trim() &&
    (hasBuiltin || (program ? !!(step && step.use) : instructions.trim())) &&
    !saving &&
    (isCreating || dirty) &&
    !needsTest;
  // What the footer says about testing, if anything.
  const testNote = hasBuiltin
    ? null
    : needsTest
      ? testedSnapshot
        ? "Changed since its test: test it again to create it."
        : "Test it first: Create turns on once a test finishes."
      : !isCreating && dirty && !testedNow
        ? "Changed since its last test."
        : null;

  const canTest =
    !hasBuiltin &&
    !!name.trim() &&
    (program ? !!(step && step.use) : !!instructions.trim()) &&
    botTest.phase !== "testing";
  const handleTest = () => {
    setError(null);
    testingSnapshot.current = snapshot;
    // A saved bot with unsaved changes: its sample waits for Save, so a
    // discarded edit doesn't replace it.
    botTest.start(formDefinition(), testPrompt, {
      keep: isCreating || !dirty,
    });
    setTimeout(() => {
      if (testRef.current && testRef.current.scrollIntoView) {
        testRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 0);
  };
  // The last good test's sample, when the test didn't keep it already: a
  // new bot's goes with Create, a changed saved bot's with Save.
  const testSample =
    botTest.sample && !botTest.sampleKept ? botTest.sample : null;

  const handleSave = async () => {
    setError(null);
    setJustSaved(false);
    // Steps that aren't a JSON list can't be saved (DASH-221).
    if (stepLists.error) return setError(stepLists.error);
    const edited = formDefinition();
    setSaving(true);
    try {
      // Only what this form changed is saved over the latest copy — a
      // provider switched elsewhere or a trigger added on the team diagram
      // since the form opened isn't put back (keepLatest).
      let definition = edited;
      const api = getMainApi();
      if (bot?.id && api?.bots?.get) {
        const latest = await Promise.resolve(api.bots.get(bot.id)).catch(
          () => null,
        );
        definition = keepLatest(edited, openedRef.current, latest);
      }
      if (testSample) definition = { ...definition, sample: testSample };
      if (isCreating && canShowOnDashboard) {
        await onSave(definition, { showOnDashboard });
      } else {
        await onSave(definition);
      }
      if (isCreating) createdRef.current = true;
      openedRef.current = edited;
      setBaseline(snapshot);
      setJustSaved(true);
    } catch (e) {
      // The check's reasons (Phase 1d), without the IPC prefix.
      setError(cleanIpcError(e && e.message) || "Failed to save bot");
    } finally {
      setSaving(false);
    }
  };

  // The definition this form would save, from its fields.
  function formDefinition() {
    const cron = advanced
      ? advancedCron.trim()
      : buildCron({ frequency, time, dayOfWeek, dayOfMonth });
    const schedules = cron ? [{ cron, prompt: schedulePrompt.trim() }] : [];
    return {
      ...(bot?.id ? { id: bot.id } : {}),
      // A copy keeps what the form doesn't show.
      ...(!bot && initial ? carried(initial) : {}),
      name: name.trim(),
      instructions: program ? "" : instructions.trim(),
      ...skillsDef, // its skills and Always load (DASH-274)
      provider: provider && !usesDefault && !program ? provider : null,
      step: program ? step : null,
      model: model.trim() || null,
      engine: engine || null,
      // Settings › AI's default unless the bot has its own.
      style: style || null,
      runLimits: Object.fromEntries(
        [
          ["steps", limitValue(stepsLimit, false)],
          ["costPerRun", limitValue(costLimit, true)],
          ["minutes", limitValue(minutesLimit, false)],
        ].filter(([, v]) => v !== undefined),
      ),
      approvalPolicy,
      // Strict (DASH-116): kept only once it's set; else its team's default.
      ...(strict === null ? {} : { strict }),
      // Leads and Dash team roles have theirs set by Dash.
      ...(hasBuiltin
        ? {}
        : { builtinTools: builtinTools === "all" ? null : builtinTools }),
      workspaceId: team || null,
      mcpServers: selectedServers,
      projects: projects.filter(Boolean),
      commands: {
        allowed: allowedCommands
          .split(/\n/)
          .map((c) => c.trim())
          .filter(Boolean),
        blocked: blockedCommands
          .split(/\n/)
          .map((c) => c.trim())
          .filter(Boolean),
      },
      // Only keep narrowing for providers the bot still uses.
      toolSelections: Object.fromEntries(
        Object.entries(toolSelections).filter(([server]) =>
          selectedServers.includes(server),
        ),
      ),
      schedules,
      subscriptions,
      whilePaused,
      // A blank label falls back to the result's name.
      publishes: publishes.map((p) => ({
        ...p,
        label: (p.label || "").trim() || p.name,
      })),
      // Its own settings (DASH-136), only once it has or had some.
      ...(ownSettings.length || (from && Array.isArray(from.settings))
        ? { settings: ownSettings, settingValues }
        : {}),
      // Its setup, teardown and always (DASH-221).
      ...stepFields(stepTexts, stepLists, from),
    };
  }

  // The definition as the form opened (then as last saved) — what keepLatest
  // compares against to tell which fields this form changed.
  const openedRef = useRef(null);
  if (openedRef.current === null) openedRef.current = formDefinition();

  // A new bot's form closed before it was created: what was typed is kept
  // (TST-003) — read as the form stands when it closes.
  const createdRef = useRef(false);
  const leaveRef = useRef(null);
  leaveRef.current =
    isCreating && typeof onLeave === "function"
      ? () => {
          if (!createdRef.current) onLeave(formDefinition());
        }
      : null;
  useEffect(
    () => () => {
      if (leaveRef.current) leaveRef.current();
    },
    [],
  );

  // The edit panel: hand each valid change over right away (no Save here).
  useEffect(() => {
    if (!stageChanges || typeof onChange !== "function") return;
    if (
      !dirty ||
      !name.trim() ||
      (!hasBuiltin && !program && !instructions.trim())
    ) {
      return;
    }
    onChange(formDefinition(), openedRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, stageChanges]);

  const scheduleOn = advanced || frequency !== "off";

  // The bot's Settings tab (DASH-127, screen 7b): accordion sections, all
  // closed but one with something to fill in. Not in the edit panel's
  // one-section tabs or while staging changes.
  const accordion = !section && !stageChanges;
  const [openSections, setOpenSections] = useState(() =>
    startOpen({
      focus,
      needs: {
        instructions:
          !name.trim() || (!hasBuiltin && !program && !instructions.trim()),
        job:
          !hasBuiltin && missingRequired(ownSettings, settingValues).length > 0,
      },
    }),
  );
  const toggleSection = (id) => setOpenSections((o) => toggleOpen(o, id));
  const group = (id, content) => {
    if (!accordion) return content;
    const s = SETTINGS_SECTIONS.find((x) => x.id === id);
    return (
      <SettingsSection
        id={id}
        title={s ? s.title : id}
        open={openSections.includes(id)}
        onToggle={toggleSection}
      >
        {content}
      </SettingsSection>
    );
  };
  // Where its work goes (was "Hands on" in its checks window): a saved
  // bot on a team, not its lead or a Dash team role.
  const showSends =
    accordion &&
    !isCreating &&
    !!bot &&
    !!bot.id &&
    !isTeamRole &&
    bot.role !== "lead" &&
    bot.workspaceId !== null &&
    bot.workspaceId !== undefined;

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* The fields keep their size and the area scrolls: a short window
          (the no-dashboard bot window) never squeezes them. */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
        <div className="flex flex-col gap-4">
          {header}
          {group(
            "instructions",
            <>
              {showInstructions && (
                <>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Name</span>
                    <InputText
                      value={name}
                      onChange={setName}
                      placeholder="e.g. PR Digest"
                    />
                  </div>

                  {/* Dash's built-in instructions always apply; the user's own
                add to them (TEAM-017). A lead's or role's built-in part is
                its job, so it comes first; another bot's own instructions
                are its job, with the shared rules under them. */}
                  {hasBuiltin ? (
                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-medium">Instructions</span>
                      <BuiltinInstructions
                        botId={bot.id}
                        kind={isTeamRole ? "role" : "lead"}
                      />
                      <span className="text-sm font-medium">
                        Your instructions
                      </span>
                      <span className="text-xs opacity-50">
                        {isTeamRole
                          ? "Added after the built-in ones. Add duties, preferences or tone. The built-in ones decide what this role can do and the format of its answers, which Dash reads."
                          : "Added after the built-in ones. Add duties, preferences or tone — you decide style and format. The built-in ones decide what this bot can do."}
                      </span>
                      <TextArea
                        value={instructions}
                        onChange={setInstructions}
                        placeholder="Add duties, preferences or tone. Built-in instructions always apply."
                        rows={3}
                        autoGrow
                        // Never a sliver, even if measured while its
                        // section was closed.
                        style={INSTRUCTIONS_MIN_HEIGHT}
                        data-testid="bot-instructions"
                      />
                    </div>
                  ) : program ? null : (
                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-medium">Instructions</span>
                      <TextArea
                        value={instructions}
                        onChange={setInstructions}
                        placeholder="What should this bot do?"
                        rows={5}
                        // Grow with the text — the form already scrolls; no scroll
                        // inside a scroll.
                        autoGrow
                        // Never a sliver, even if measured while its
                        // section was closed.
                        style={INSTRUCTIONS_MIN_HEIGHT}
                        data-testid="bot-instructions"
                      />
                      <BuiltinInstructions botId={bot?.id || null} kind="bot" />
                    </div>
                  )}

                  {isTeamRole ? null : (
                    <div className="flex flex-col gap-2">
                      <SelectInput
                        label="Team"
                        value={team}
                        onChange={setTeam}
                        options={teamOptions}
                      />
                      <span className="text-xs opacity-50">
                        The dashboard this bot works for. A bot on a team only
                        runs on its own dashboard&apos;s events; Unassigned bots
                        hear every dashboard.
                      </span>
                      {isCreating && canShowOnDashboard ? (
                        <Checkbox
                          label="Show results on this dashboard"
                          checked={showOnDashboard}
                          onChange={(on) => setShowOnDashboard(!!on)}
                        />
                      ) : null}
                      {offTeam.length ? (
                        <span className="text-xs opacity-70">
                          {offTeam.length === 1
                            ? "1 event this bot runs on comes"
                            : `${offTeam.length} events this bot runs on come`}{" "}
                          from another dashboard and won&apos;t fire while
                          it&apos;s on this team.
                        </span>
                      ) : null}
                    </div>
                  )}
                </>
              )}

              {/* The model source decides which providers it can use (Claude
            connectors only on the subscription), so it comes first. */}
              {showInstructions && (
                <>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">AI model</span>
                    <div className="flex flex-col gap-1">
                      <SelectInput
                        label="Model source"
                        value={provider}
                        onChange={setProvider}
                        options={[
                          defaultProviderOption(ai),
                          ...providerOptionsFrom(providers),
                          ...(hasBuiltin ? [] : [PROGRAM_SOURCE_OPTION]),
                        ]}
                      />
                      <span className="text-xs opacity-50">
                        Which AI powers the bot — an API key from your
                        Anthropic, OpenAI or xAI providers, or &quot;Claude Code
                        (CLI)&quot;, which uses your Claude login with no API
                        key.
                      </span>
                    </div>

                    {program ? (
                      <ProgramPicker step={step} onChange={setStep} />
                    ) : (
                      <>
                        <ModelPicker
                          label="Model"
                          models={modelOptions}
                          value={model}
                          onChange={setModel}
                          first={[defaultChoice]}
                        />

                        <SelectInput
                          label="Style"
                          value={style}
                          onChange={setStyle}
                          options={[
                            {
                              value: "",
                              label: jobStyle
                                ? `Default · ${STYLE_LABELS[jobStyle]} (from Settings › AI)`
                                : "Default (from Settings › AI)",
                            },
                            ...STYLE_OPTIONS,
                          ]}
                        />
                        <span className="text-xs opacity-50">
                          How much it thinks and writes. Brief thinks less and
                          answers in a line or two — the cheapest.
                        </span>

                        <SelectInput
                          label="Engine"
                          value={engine}
                          onChange={setEngine}
                          options={ENGINE_OPTIONS}
                          placeholder="Standard (default)"
                        />
                      </>
                    )}
                  </div>
                </>
              )}
              {showInstructions && !isTeamRole && (
                <>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Results</span>
                    {publishes.length ? (
                      <div className="flex flex-col gap-2">
                        {publishes.map((p) => (
                          <div key={p.name} className="flex flex-col gap-1">
                            <div className="flex flex-row items-center gap-2">
                              <InputText
                                value={p.label || ""}
                                onChange={(v) => relabelResult(p.name, v)}
                                placeholder={p.name}
                              />
                              <span className="text-xs opacity-50">
                                {p.name}
                              </span>
                              <Button3
                                title="Remove"
                                size="xs"
                                ariaLabel={`Remove result ${p.label || p.name}`}
                                onClick={() => removeResult(p.name)}
                              />
                            </div>
                            {p.description ? (
                              <span className="text-xs opacity-60">
                                {p.description}
                              </span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs opacity-50">
                        This bot doesn&apos;t report any results yet.
                      </span>
                    )}
                    <InputText
                      value={newResultLabel}
                      onChange={setNewResultLabel}
                      placeholder="Result, e.g. Important emails"
                    />
                    <InputText
                      value={newResultDescription}
                      onChange={setNewResultDescription}
                      placeholder="What it holds (optional)"
                    />
                    <Button
                      title="Add result"
                      onClick={addResult}
                      size="sm"
                      disabled={!newResultLabel.trim()}
                    />
                    <span className="text-xs opacity-50">
                      Lists this bot reports to its dashboard, like the
                      important emails it found. Widgets on the dashboard can
                      show them (Configure › Listeners), and other bots can run
                      when one arrives.
                    </span>
                  </div>
                </>
              )}
            </>,
          )}

          {program ? null : group("skills", skillsField)}
          {group(
            "access",
            <>
              {showAccess && (
                <>
                  <div
                    className="flex flex-col gap-2"
                    data-testid="bot-providers"
                  >
                    <span className="text-sm font-medium">Providers</span>
                    <span className="text-xs opacity-50">
                      What this bot can use — your providers from Settings →
                      Providers. The bot starts any that aren&apos;t running
                      when it runs.
                    </span>
                    {showProviderFilters ? (
                      <div
                        role="search"
                        className="flex flex-row flex-wrap items-center gap-3"
                      >
                        <div className="w-64">
                          <SearchInput
                            value={providerQuery}
                            onChange={setProviderQuery}
                            placeholder="Search providers…"
                          />
                        </div>
                        {providerKinds ? (
                          <SegmentedControl
                            ariaLabel="Kind"
                            options={providerKinds}
                            value={providerKind}
                            onChange={setProviderKind}
                          />
                        ) : null}
                        <Checkbox
                          label="Picked only"
                          checked={pickedOnly}
                          onChange={togglePickedOnly}
                        />
                      </div>
                    ) : null}
                    {connectorWarning ? (
                      <div className="flex flex-col gap-2">
                        <AlertBanner
                          variant="warning"
                          size="compact"
                          message={connectorWarning}
                        />
                        <div>
                          <Button3
                            title="Run this bot on my Claude subscription"
                            size="xs"
                            onClick={() =>
                              setProvider(
                                backendProviderOf(ai) === "claude-code"
                                  ? USE_DEFAULT_PROVIDER
                                  : "claude-code",
                              )
                            }
                          />
                        </div>
                      </div>
                    ) : null}
                    {availableServers.length && !providerFilter.shown.length ? (
                      <div role="status">
                        <EmptyState
                          testId="bot-providers-no-match"
                          title="No providers match these filters."
                        >
                          <Button3
                            title="Clear filters"
                            size="xs"
                            onClick={clearProviderFilters}
                          />
                        </EmptyState>
                      </div>
                    ) : null}
                    {availableServers.length ? (
                      <div className="flex flex-col gap-1">
                        {providerFilter.shown.map((s) => {
                          const on = selectedServers.includes(s.serverName);
                          return (
                            <div
                              key={s.serverName}
                              className="flex flex-col gap-1"
                            >
                              <div className="flex flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                <div className="flex flex-row items-center gap-2 min-w-0">
                                  <Checkbox
                                    label={s.label}
                                    checked={on}
                                    disabled={
                                      s.connector && !onSubscription && !on
                                    }
                                    onChange={() => toggleServer(s.serverName)}
                                  />
                                  {s.missing ? null : (
                                    <StatusBadge
                                      state={s.connector ? "info" : "neutral"}
                                      label={
                                        s.connector ? "Claude connector" : "MCP"
                                      }
                                      className="whitespace-nowrap flex-shrink-0"
                                    />
                                  )}
                                </div>
                                <span className="text-xs opacity-50">
                                  {s.connector && !onSubscription && !on
                                    ? "Needs your Claude subscription"
                                    : s.status}
                                </span>
                              </div>
                              {on ? (
                                <div className="flex flex-col gap-1 pl-7 pb-2">
                                  {s.tools && s.tools.length ? (
                                    <>
                                      <div className="flex flex-row items-center gap-2">
                                        <span className="text-xs opacity-50">
                                          Tools this bot may use (from the
                                          provider&apos;s allowed tools):
                                        </span>
                                        <Button3
                                          title="All"
                                          size="xs"
                                          onClick={() =>
                                            setAllTools(s.serverName, true)
                                          }
                                        />
                                        <Button3
                                          title="None"
                                          size="xs"
                                          onClick={() =>
                                            setAllTools(s.serverName, false)
                                          }
                                        />
                                      </div>
                                      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                                        {s.tools.map((tool) => (
                                          <div
                                            key={tool}
                                            className="flex flex-row items-center gap-2"
                                          >
                                            <Checkbox
                                              label={prettyTool(tool)}
                                              checked={isToolOn(
                                                s.serverName,
                                                tool,
                                              )}
                                              onChange={() =>
                                                toggleTool(
                                                  s.serverName,
                                                  s.tools,
                                                  tool,
                                                )
                                              }
                                            />
                                          </div>
                                        ))}
                                      </div>
                                      {missingTools(s).length ? (
                                        <div className="flex flex-row flex-wrap items-center gap-2">
                                          <span className="text-xs text-red-500">
                                            Not a tool on this provider (it
                                            won&apos;t run):{" "}
                                            {missingTools(s).join(", ")}
                                          </span>
                                          <Button3
                                            title="Remove"
                                            size="xs"
                                            onClick={() =>
                                              dropMissingTools(
                                                s.serverName,
                                                s.tools,
                                              )
                                            }
                                          />
                                        </div>
                                      ) : null}
                                    </>
                                  ) : (
                                    <span className="text-xs opacity-50">
                                      All tools this provider offers — it has no
                                      tool limit set on the Providers page.
                                    </span>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : sourcesLoaded ? (
                      <span className="text-xs opacity-50">
                        You haven&apos;t set up any MCP providers yet. Add one
                        on the Providers page, then it will appear here.
                      </span>
                    ) : null}
                    {showProviderFilters ? (
                      <div className="flex flex-row flex-wrap items-center gap-2">
                        <span className="text-xs opacity-50">
                          {filterSummary({
                            pickedCount: providerFilter.pickedCount,
                            shownCount: providerFilter.shown.length,
                            total: availableServers.length,
                          })}
                        </span>
                        {providerFilter.hiddenPicked ? (
                          <>
                            <StatusBadge
                              state="info"
                              label={hiddenPickedNote(
                                providerFilter.hiddenPicked,
                              )}
                            />
                            <Button3
                              title="Show all"
                              size="xs"
                              onClick={clearProviderFilters}
                            />
                          </>
                        ) : null}
                      </div>
                    ) : null}
                    <span className="text-xs opacity-50">
                      Each tool call follows the approval policy below.
                    </span>
                  </div>
                </>
              )}
              {showAccess && (
                <>
                  <SelectInput
                    label="Approval policy"
                    value={approvalPolicy}
                    onChange={setApprovalPolicy}
                    options={APPROVAL_OPTIONS}
                  />
                  {approvalHint ? (
                    <span className="text-xs opacity-50">{approvalHint}</span>
                  ) : null}
                  {!hasBuiltin ? (
                    <div
                      className="flex flex-col gap-2"
                      data-testid="bot-builtin-tools"
                    >
                      <span className="text-sm font-medium">
                        Built-in tools
                      </span>
                      <SegmentedControl
                        ariaLabel="Built-in tools"
                        options={BUILTIN_OPTIONS}
                        value={builtinTools}
                        onChange={setBuiltinTools}
                      />
                      <span className="text-xs opacity-50">
                        {BUILTIN_HINTS[builtinTools]}
                      </span>
                    </div>
                  ) : null}
                  {!isTeamRole ? (
                    <div
                      className="flex flex-col gap-2"
                      data-testid="bot-work-folders"
                    >
                      <span className="text-sm font-medium">
                        Folders it works in
                      </span>
                      <span className="text-xs opacity-50">
                        Its built-in tools can only read, change and run
                        commands in these folders, where they are. Inside them,
                        reading never asks. Its checks' commands run in the
                        first one.
                      </span>
                      {!hasBuiltin &&
                      builtinTools !== "none" &&
                      projects.length === 0 ? (
                        <AlertBanner
                          variant="warning"
                          size="compact"
                          message="No folders yet: its built-in tools aren't limited to any folder, and reading files asks every time. Add the folders it works in."
                        />
                      ) : null}
                      {projects.map((f, i) => (
                        <div
                          key={f}
                          className="flex flex-row items-center gap-2"
                        >
                          <span className="text-sm font-mono flex-1 min-w-0 truncate">
                            {f}
                          </span>
                          <Button3
                            title="Remove"
                            size="sm"
                            onClick={() =>
                              setProjects((list) =>
                                list.filter((_, n) => n !== i),
                              )
                            }
                          />
                        </div>
                      ))}
                      <div>
                        <Button3
                          title="Choose a folder…"
                          size="sm"
                          onClick={async () => {
                            const api = window.mainApi && window.mainApi.flows;
                            const r = api
                              ? await api.pickFolder({
                                  title: "A folder it works in",
                                })
                              : null;
                            if (r && r.path) {
                              setProjects((list) =>
                                list.includes(r.path)
                                  ? list
                                  : [...list, r.path],
                              );
                            }
                          }}
                        />
                      </div>
                    </div>
                  ) : null}
                  {!isTeamRole && !hasBuiltin ? (
                    <div
                      className="flex flex-col gap-1"
                      data-testid="bot-strict"
                    >
                      <div className="flex flex-row items-center gap-2">
                        <Switch
                          checked={strict === null ? teamStrict : strict}
                          onChange={(v) => setStrict(!!v)}
                          ariaLabel="Strict: only what's listed"
                        />
                        <span className="text-sm font-medium">
                          Strict: only what&apos;s listed
                        </span>
                      </div>
                      <span className="text-xs opacity-50">
                        {`Its runs may use only its providers' listed tools, its allowed shell commands and files in its folders. Anything else is refused and the run fails, saying what to change.${
                          strict === null
                            ? teamStrict
                              ? " On because its team uses the standard handoff."
                              : " Off by default for a team without the standard handoff."
                            : ""
                        }`}
                      </span>
                    </div>
                  ) : null}
                  {/* Shell commands only matter with all its built-ins. */}
                  {!isTeamRole && builtinTools === "all" ? (
                    <div
                      className="flex flex-col gap-2"
                      data-testid="bot-commands"
                    >
                      <span className="text-sm font-medium">
                        Shell commands
                      </span>
                      <span className="text-xs opacity-50">
                        One per line; a line covers the command and anything
                        after it (git covers git status). Always blocked,
                        whatever is listed: git push --force, git reset --hard,
                        rm -rf, pushing to the main branch, and publishing a
                        package.
                      </span>
                      <div className="flex flex-row flex-wrap gap-3">
                        <div className="flex-1 min-w-48">
                          <TextArea
                            label="Runs without asking"
                            rows={3}
                            value={allowedCommands}
                            onChange={(v) => setAllowedCommands(v)}
                            placeholder={"git\nnpm run ci"}
                          />
                        </div>
                        <div className="flex-1 min-w-48">
                          <TextArea
                            label="Never runs"
                            rows={3}
                            value={blockedCommands}
                            onChange={(v) => setBlockedCommands(v)}
                            placeholder="curl"
                          />
                        </div>
                      </div>
                    </div>
                  ) : null}
                  {!isCreating && bot && bot.id ? (
                    <AlwaysAllowedList
                      botId={bot.id}
                      providers={isTeamRole ? [] : bot.mcpServers || []}
                    />
                  ) : null}
                </>
              )}
            </>,
          )}

          {!hasBuiltin && showAccess
            ? group(
                "steps",
                <BotStepsSection
                  texts={stepTexts}
                  onChange={(id, v) => setStepTexts((t) => ({ ...t, [id]: v }))}
                  error={stepLists.error}
                />,
              )
            : null}

          {showSends ? (
            <SettingsSection
              id="sends"
              title="Sends its work to"
              open={openSections.includes("sends")}
              onToggle={toggleSection}
            >
              <SendsWorkTo bot={bot} bots={bots} />
            </SettingsSection>
          ) : null}

          {group(
            "budget",
            <>
              {showAccess && (
                <>
                  {/* A saved bot's monthly limit and spending (US-019 AC2). */}
                  {showBudget && !isCreating && bot && bot.id && !isTeamRole ? (
                    <BotBudgetSection
                      bot={bot}
                      defaultLimit={
                        ai && job === "bots" ? ai.limits.perBot || null : null
                      }
                    />
                  ) : null}
                  <div
                    className="flex flex-col gap-2"
                    data-testid="bot-run-limits"
                  >
                    <span className="text-sm font-medium">Run limits</span>
                    <span className="text-xs opacity-50" role="status">
                      {[
                        [stepsLimit, false],
                        [costLimit, true],
                        [minutesLimit, false],
                      ].some(
                        ([t, decimal]) =>
                          String(t || "").trim() &&
                          limitValue(t, decimal) === undefined,
                      )
                        ? "Steps and minutes are whole numbers; cost is an amount like 1 or 2.50. A field that isn't uses the default."
                        : "Stops one run that goes on too long. Leave a field empty to use the default from Settings › AI."}
                    </span>
                    <div className="flex flex-row flex-wrap gap-3">
                      <div className="w-40">
                        <InputText
                          label="Steps"
                          value={stepsLimit}
                          onChange={setStepsLimit}
                          placeholder={defaultHint(
                            runDefaults && runDefaults.steps,
                          )}
                          inputMode="numeric"
                        />
                      </div>
                      <div className="w-40">
                        <InputText
                          label="Cost per run (API key)"
                          value={costLimit}
                          onChange={setCostLimit}
                          placeholder={defaultHint(
                            runDefaults && runDefaults.cost,
                            "$",
                          )}
                          inputMode="decimal"
                        />
                      </div>
                      <div className="w-40">
                        <InputText
                          label="Minutes"
                          value={minutesLimit}
                          onChange={setMinutesLimit}
                          placeholder={defaultHint(
                            runDefaults && runDefaults.minutes,
                          )}
                          inputMode="numeric"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
              {showInstructions && !isTeamRole && (
                <>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Schedule</span>

                    {!advanced ? (
                      <>
                        <SelectInput
                          label="Runs"
                          value={frequency}
                          onChange={setFrequency}
                          options={FREQUENCIES}
                        />
                        {frequency !== "off" && frequency !== "hourly" ? (
                          <SelectInput
                            label="Time"
                            value={time}
                            onChange={setTime}
                            options={TIME_OPTIONS}
                          />
                        ) : null}
                        {frequency === "weekly" ? (
                          <SelectInput
                            label="Day of week"
                            value={dayOfWeek}
                            onChange={setDayOfWeek}
                            options={DAYS_OF_WEEK}
                          />
                        ) : null}
                        {frequency === "monthly" ? (
                          <SelectInput
                            label="Day of month"
                            value={dayOfMonth}
                            onChange={setDayOfMonth}
                            options={DAYS_OF_MONTH}
                          />
                        ) : null}
                      </>
                    ) : (
                      <InputText
                        label="Cron expression"
                        value={advancedCron}
                        onChange={setAdvancedCron}
                        placeholder="Cron, e.g. 0 7 * * 1-5"
                      />
                    )}

                    {scheduleOn ? (
                      <InputText
                        value={schedulePrompt}
                        onChange={setSchedulePrompt}
                        placeholder="Task prompt for the scheduled run"
                      />
                    ) : null}

                    <button
                      type="button"
                      onClick={() => setAdvanced((v) => !v)}
                      className="text-xs opacity-60 hover:opacity-100 self-start"
                    >
                      {advanced ? "Use simple schedule" : "Advanced (cron)"}
                    </button>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium">Run on events</span>
                    {subscriptions.length ? (
                      <div className="flex flex-col gap-1">
                        {subscriptions.map((sub) => {
                          const { label, missing, kind } = describeSubscription(
                            sub,
                            eventCatalog,
                            botCatalog,
                          );
                          return (
                            <div
                              key={sub.eventType}
                              className="flex flex-row items-center justify-between gap-2"
                            >
                              <span className="text-sm flex flex-col">
                                <span>
                                  {label}
                                  {missing ? (
                                    <span className="text-xs opacity-60">
                                      {" "}
                                      ({kind === "bot" ? "bot" : "widget"}{" "}
                                      missing)
                                    </span>
                                  ) : null}
                                </span>
                                {/* The owner's note for this trigger (TEAM-014) —
                          edited from the team diagram. */}
                                {sub.note ? (
                                  <span
                                    data-testid="trigger-note"
                                    className="text-xs opacity-60"
                                  >
                                    {`Then: ${sub.note}`}
                                  </span>
                                ) : null}
                                {/* What it does when it fires, and when
                                    (DASH-187): changed on the team diagram. */}
                                {!isHandOnSub(sub) || sub.when ? (
                                  <span
                                    data-testid="trigger-action"
                                    className="text-xs opacity-60"
                                  >
                                    {`→ ${actionText(sub, "this bot")}${
                                      sub.when ? ` · only when ${sub.when}` : ""
                                    }`}
                                  </span>
                                ) : null}
                              </span>
                              <Button3
                                title="Remove"
                                size="xs"
                                ariaLabel={`Remove ${label}`}
                                onClick={() =>
                                  removeSubscription(sub.eventType)
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-xs opacity-50">
                        This bot doesn&apos;t run on any events yet.
                      </span>
                    )}
                    {triggerOptions.length ? (
                      <div className="flex flex-col gap-2">
                        <SelectInput
                          label="Runs when…"
                          value={pickTrigger}
                          onChange={setPickTrigger}
                          placeholder="Choose what triggers this bot…"
                          options={triggerOptions.map((o) => ({
                            value: o.value,
                            label: o.label,
                            group: o.group,
                          }))}
                        />
                        <Button
                          title="Add trigger"
                          onClick={addSubscription}
                          size="sm"
                          disabled={!pickedTrigger}
                        />
                        {triggerAdded && dirty ? (
                          <span className="text-xs opacity-70">
                            Save to keep this trigger.
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs opacity-50">
                        {team
                          ? "Nothing can trigger this bot yet. Add a widget that publishes events to this dashboard, or another bot to its team."
                          : "Nothing can trigger this bot yet. Add a widget that publishes events to a dashboard, or create another bot."}
                      </span>
                    )}
                    <span className="text-xs opacity-50">
                      The bot runs automatically when one of these events fires.
                    </span>
                    {subscriptions.length ? (
                      <SelectInput
                        label="While paused"
                        value={whilePaused}
                        onChange={setWhilePaused}
                        options={WHILE_PAUSED_OPTIONS}
                      />
                    ) : null}
                  </div>
                </>
              )}
            </>,
          )}

          {showInstructions && !isTeamRole && !hasBuiltin
            ? group(
                "job",
                <>
                  {!hasBuiltin ? (
                    <BotOwnSettings
                      botName={name.trim()}
                      settings={ownSettings}
                      values={settingValues}
                      workspaceId={team || null}
                      disabled={saving}
                      showLabel={!accordion}
                      onChange={({ settings: next, values: nextValues }) => {
                        setOwnSettings(next);
                        setSettingValues(nextValues);
                      }}
                    />
                  ) : null}
                </>,
              )
            : null}
          {!stageChanges && botTest.phase !== "idle" ? (
            <div ref={testRef}>
              <TestResult
                test={botTest}
                botName={name.trim()}
                isCreating={isCreating}
                onStop={botTest.stop}
                onTestAgain={handleTest}
              />
            </div>
          ) : null}
        </div>
      </div>

      {!stageChanges && (
        <div
          data-testid="bot-detail-footer"
          className={`flex-shrink-0 flex flex-col gap-3 px-6 py-4 border-t ${hairline}`}
        >
          {!hasBuiltin ? (
            <InputText
              label="Test it with (optional)"
              value={testPrompt}
              onChange={setTestPrompt}
              placeholder={
                schedulePrompt.trim()
                  ? `What it's asked on its schedule: ${schedulePrompt.trim()}`
                  : "What to ask it"
              }
            />
          ) : null}
          <div className="flex flex-row justify-between gap-2">
            <div>
              {!isCreating && onDelete ? (
                <Button title="Delete" onClick={onDelete} size="sm" />
              ) : null}
            </div>
            <div className="flex flex-row items-center gap-2">
              {error ? (
                <span className="text-sm text-red-500 whitespace-pre-line">
                  {error}
                </span>
              ) : justSaved ? (
                <span className="text-sm opacity-70">Saved</span>
              ) : testNote ? (
                <span
                  className="text-xs opacity-70"
                  data-testid="bot-test-note"
                >
                  {testNote}
                </span>
              ) : null}
              {isCreating && onCancel ? (
                <Button title="Cancel" onClick={onCancel} size="sm" />
              ) : null}
              {onDiscard && !isCreating ? (
                <Button
                  title="Discard changes"
                  onClick={onDiscard}
                  size="sm"
                  disabled={!dirty || saving}
                />
              ) : null}
              {!hasBuiltin ? (
                <Button
                  title={
                    botTest.phase === "testing"
                      ? "Testing…"
                      : botTest.phase === "idle"
                        ? "Test"
                        : "Test again"
                  }
                  onClick={handleTest}
                  size="sm"
                  disabled={!canTest}
                />
              ) : null}
              <Button
                title={saving ? "Saving…" : isCreating ? "Create" : "Save"}
                onClick={handleSave}
                size="sm"
                disabled={!canSave}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
