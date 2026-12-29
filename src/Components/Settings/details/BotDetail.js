import React, { useState, useEffect, useMemo, useRef } from "react";
import { keepLatest } from "./botFormMerge";
import { stepTextsOf, readStepTexts, stepFields } from "../../Bots/stepsView";
import { PROGRAM_SOURCE } from "../../Bots/programView";
import { PageHead } from "@trops/dash-react";
import { DEFAULT_SCHEDULE, buildCron, parseCron } from "./cronBuilder";
import {
  buildWidgetEventCatalog,
  buildBotEventCatalog,
  buildTriggerOptions,
} from "./eventCatalog";
import { dashboardOptions, offTeamSubscriptions } from "../../Bots/teamUtils";
import { resultNameFor } from "./resultNames";
import { JOB_ROWS, effectiveJobModel } from "../sections/aiSettingsText";
import { choiceLabel, choiceNow, isLatest } from "../modelChoices";
import { cleanIpcError } from "../../../utils/errorUtils";
import { onePerType } from "../../../utils/serviceAccounts";
import { useBotTest } from "../../Bots/useBotTest";
import { useBotSkills } from "./useBotSkills";
import {
  USE_DEFAULT_PROVIDER,
  backendProviderOf,
  jobOfBot,
  limitValue,
  FOCUS_IDS,
  defaultProviderId,
  prettyServer,
} from "./botDetailOptions";
import { BotSettingsPage } from "../../Bots/SettingsPages/BotSettingsPage";
import { changedCount, pageText } from "../../Bots/SettingsPages/pages";
import { useHelperJobs } from "../../Bots/SettingsPages/useHelperJobs";
import { usesOf } from "../../Bots/helperJobs";
import { useStagedExtras } from "../../Bots/SettingsPages/staged";

/**
 * BotDetail — a bot's form: every field's state, its save and its test,
 * shown one page at a time by the Bot settings pages (SettingsPages). It has
 * no layout of its own (DASH-288 retired the old accordion): the Bot
 * settings window (BotPage), Add bot (NewBotModal) and a Dash team role's
 * edit (DashTeamPage) each put its pages in their own frame and save
 * through `formRef` / `onStatus`.
 */

// Stable default so the event-catalog memo doesn't recompute every render.
const EMPTY_LIST = [];

function getMainApi() {
  return typeof window !== "undefined" ? window.mainApi : null;
}

// A copied bot's settings the form doesn't show, saved as they came.
const CARRIED = ["modelSelection", "allowedTools", "says", "icon"];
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
  // (dirty: boolean) — unsaved-changes signal for hosts that guard leaving
  // the form.
  onDirtyChange = null,
  // A new bot filled in from a copy of another (botCopy's `initial`): the
  // form starts from it; nothing is saved until Create.
  initial = null,
  // (definition) — a new bot's form closed before it was created
  // (bot-test-run TST-003): what was typed, to keep in Recent.
  onLeave = null,
  // A section to scroll to on open (DASH-115: a Blocked card's fix):
  // "commands", "folders", "tools" or "providers".
  focus = null,
  // The page of the form to show (SettingsPages, DASH-287), or a list of
  // pages one under another. The form has no footer of its
  // own (DASH-288): `onStatus` gets its unsaved changes and save state, and
  // `formRef.current.save()` saves it.
  page = "soul",
  onStatus = null,
  formRef = null,
  // Add bot (DASH-288): its template, held by
  // the window across pages — { template, setTemplate, missing, copy }
  newBot = null,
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
  // A Dash team role (CRE-011) is never on a dashboard and only runs when
  // Dash hands it work — no Team, Schedule, events or Results.
  const isTeamRole = !!bot && bot.system === "dash-team";
  // Leads and Dash team roles have built-in instructions (TEAM-017): the
  // user's own are optional.
  const hasBuiltin = isTeamRole || (!!bot && bot.role === "lead");
  const [name, setName] = useState(from?.name || "");
  const [avatar, setAvatar] = useState(from?.avatar || null);
  const [avatarColor, setAvatarColor] = useState(from?.avatarColor || null);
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
  // A helper's jobs (TEAM-018 AC35): it needs no instructions, and there's
  // no answer of an AI to test.
  const helper = useHelperJobs(from);
  const helps = !!helper.jobs;
  const jobUses = useMemo(
    () => (bot && helps ? usesOf(bot, bots, bot.workspaceId) : {}),
    [bot, helps, bots],
  );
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
        if (live) setTeamStrict(!!(t && t.strictBots === true));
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
  const skillsState = useBotSkills(from); // DASH-269
  const { skillsDef } = skillsState;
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

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // "Saved" shows after a successful save until the next edit.
  const [justSaved, setJustSaved] = useState(false);

  // Unsaved changes: the editable fields now vs. when the form opened (or
  // last saved).
  const snapshot = JSON.stringify({
    name,
    avatar,
    avatarColor,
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
    jobs: helper.typed,
  });
  const [baseline, setBaseline] = useState(snapshot);
  // The window's staged extras (sends to, team tasks) count too (DASH-287).
  const extras = useStagedExtras(bot, bots, true);
  const dirty = snapshot !== baseline || extras.dirty;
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

  // A bot uses one provider of each type (DASH-353): the one that has this
  // one's type, by the name its row shows.
  const usesInstead = (name) => {
    const picked = selectedServers || [];
    const names = picked.includes(name) ? picked : [...picked, name];
    const left = onePerType(names, toolSources).skipped.find(
      (s) => s.name === name,
    );
    return left ? prettyServer(left.using) : null;
  };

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
    // The one of its type this bot already uses instead (DASH-353), or null.
    usesInstead: usesInstead(s.name),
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
      ? "No longer set up on the Connections page"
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
    // The board's words (DASH-313); which job's default is in the line.
    label: "Default (from Settings › AI models)",
    description: `${jobName} default · ${
      jobModel
        ? isLatest(jobModel)
          ? `${choiceLabel(modelOptions, jobModel)} · ${choiceNow(modelOptions, jobModel)}`
          : choiceLabel(modelOptions, jobModel)
        : "from Settings › AI"
    }`,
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
  // Each test that finishes with a sample (even one equal to the last).
  useEffect(() => {
    if (botTest.phase === "done" && botTest.sample)
      setTestedSnapshot(testingSnapshot.current);
  }, [botTest.sample, botTest.phase, botTest.testId]);
  const testedNow = testedSnapshot !== null && testedSnapshot === snapshot;
  // Test is offered, never required (bot-test-run TST-001 AC6, changed by
  // John 2026-12-15: "I should not have been forced to test the bot prior
  // to saving"). A test that finished still goes with Create as its sample.
  const needsTest = false;
  const canSave =
    name.trim() &&
    (hasBuiltin ||
      helps ||
      (program ? !!(step && step.use) : instructions.trim())) &&
    !saving &&
    (isCreating || dirty);
  // What the footer says about testing: a new bot changed since its test.
  const testNote =
    !hasBuiltin && isCreating && testedSnapshot && !testedNow
      ? "Changed since its test."
      : null;

  const canTest =
    !hasBuiltin &&
    !helps &&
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
    if (stepLists.error || helper.error)
      return setError(stepLists.error || helper.error);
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
      await onSave(definition);
      if (extras.dirty) await extras.save();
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
      ...(avatar ? { avatar, avatarColor } : {}),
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
      ...(helps ? { jobs: helper.jobs } : {}),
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

  const scheduleOn = advanced || frequency !== "off";

  // The Bot settings window (DASH-287): this page's fields; the window's
  // footer shows the unsaved changes and saves through formRef.
  const changes = changedCount(snapshot, baseline) + extras.count;
  // Add bot's title and the dot on its first step (DASH-288).
  const needsJob =
    !name.trim() ||
    (!hasBuiltin &&
      !helps &&
      (program ? !(step && step.use) : !instructions.trim()));
  const status = {
    changes,
    canSave: !!canSave,
    saving,
    error,
    justSaved,
    name: name.trim(),
    soul: instructions.trim(),
    needsJob,
    // Add bot's footer Test (DASH-288): a new bot is created only once a
    // test of the form as it stands finishes.
    needsTest: !!needsTest,
    canTest: !!canTest,
    testPhase: botTest.phase,
    testActivity: botTest.phase === "testing" ? botTest.activity || null : null,
    testError: botTest.phase === "failed" ? botTest.error || null : null,
    testedNow,
  };
  const statusKey = `${JSON.stringify(status)}|${testNote}`;
  useEffect(() => {
    if (typeof onStatus === "function") onStatus({ ...status, testNote });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey]);
  if (formRef)
    formRef.current = {
      save: handleSave,
      test: handleTest,
      stop: botTest.stop,
    };
  const form = {
    ...{ bot, from, isCreating, hasBuiltin, isTeamRole, program, ai },
    ...{ name, setName, avatar, setAvatar, avatarColor, setAvatarColor },
    ...{ instructions, setInstructions },
    ...{ botTest, testPrompt, setTestPrompt, handleTest, canTest },
    ...{ testRef, schedulePrompt, skillsState, team, setTeam },
    ...{ approvalPolicy, setApprovalPolicy, availableServers },
    ...{ selectedServers, setSelectedServers, toggleServer, isToolOn },
    ...{ toggleTool },
    ...{ setAllTools, missingTools, dropMissingTools, onSubscription },
    ...{ connectorWarning, sourcesLoaded, builtinTools, setBuiltinTools },
    ...{ projects, setProjects, strict, setStrict, teamStrict },
    ...{ allowedCommands, setAllowedCommands, blockedCommands },
    ...{ setBlockedCommands, provider, setProvider, providers, step },
    ...{ setStep, modelOptions, model, setModel, defaultChoice },
    ...{ style, setStyle, jobStyle, engine, setEngine, stepsLimit },
    ...{ setStepsLimit, costLimit, setCostLimit, minutesLimit },
    ...{ setMinutesLimit, runDefaults, teamOptions, offTeam },
    ...{ frequency, setFrequency, time, setTime, dayOfWeek },
    ...{ setDayOfWeek, dayOfMonth, setDayOfMonth, advanced },
    ...{ setAdvanced, advancedCron, setAdvancedCron, setSchedulePrompt },
    ...{ scheduleOn, subscriptions, eventCatalog, botCatalog },
    ...{ removeSubscription, triggerOptions, pickTrigger },
    ...{ setPickTrigger, pickedTrigger, addSubscription, triggerAdded },
    ...{ dirty, whilePaused, setWhilePaused, publishes, relabelResult },
    ...{ removeResult, newResultLabel, setNewResultLabel, addResult },
    ...{ newResultDescription, setNewResultDescription, stepTexts },
    ...{ setStepTexts, stepLists, ownSettings, settingValues },
    ...{ setOwnSettings, setSettingValues, saving, extras },
    ...{ toolSelections, setToolSelections, newBot, helper, jobUses, bots },
  };
  // Several pages, one under another, each under its title (the tests show
  // every page at once this way).
  if (Array.isArray(page)) {
    return (
      <div className="flex flex-col gap-6">
        {page.map((p) => (
          <div key={p} className="flex flex-col gap-3">
            <PageHead title={pageText(p, name.trim())[0]} />
            <BotSettingsPage page={p} form={form} />
          </div>
        ))}
      </div>
    );
  }
  return <BotSettingsPage page={page} form={form} />;
};
