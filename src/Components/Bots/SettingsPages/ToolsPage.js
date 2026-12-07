import React, { useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  ButtonIcon3,
  Card,
  Checkbox,
  ListRow,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import { AlwaysAllowedList } from "../AlwaysAllowedList";
import {
  APPROVAL_HINTS,
  BUILTIN_HINTS,
  BUILTIN_OPTIONS,
  USE_DEFAULT_PROVIDER,
  backendProviderOf,
  prettyTool,
} from "../../Settings/details/botDetailOptions";
import { ClearAll, Field, OneList, SEARCH, bold } from "./parts";

// The approval policies, strictest first, as the ask level's options.
export const ASK_OPTIONS = [
  { value: "ask-every", label: "Ask me every time" },
  { value: "ask", label: "Ask before writes" },
  { value: "allow", label: "Don't ask" },
  { value: "unattended", label: "Unattended" },
];
// The search shows past this many tools.
const TOOL_SEARCH_MIN = 12;

/** A provider's tools: All / None, a search when there are many, a grid. */
function ToolPicker({ s, form }) {
  const t = useDashTokens();
  const { isToolOn, toggleTool, setAllTools, missingTools, dropMissingTools } =
    form;
  const [query, setQuery] = useState("");
  if (!s.tools || !s.tools.length) {
    return (
      <span className={`text-sm ${t.muted}`}>
        All tools this provider offers: it has no tool limit set on the
        Providers page.
      </span>
    );
  }
  const q = query.toLowerCase();
  const hits = s.tools.filter(
    (tool) =>
      tool.toLowerCase().includes(q) ||
      prettyTool(tool).toLowerCase().includes(q),
  );
  const missing = missingTools(s);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        {s.tools.length > TOOL_SEARCH_MIN ? (
          <SearchInput
            className="flex-1"
            value={query}
            onChange={setQuery}
            placeholder={`Find one of ${s.tools.length} tools`}
            ariaLabel={`Find a ${s.label} tool`}
            inputClassName={SEARCH}
          />
        ) : (
          <span className={`flex-1 text-sm ${t.muted}`}>
            Tools {form.name.trim() || "this bot"} may use, from the
            provider&apos;s allowed tools:
          </span>
        )}
        <Button2
          size="sm"
          title="All"
          ariaLabel={`All ${s.label} tools`}
          onClick={() => setAllTools(s.serverName, true)}
        />
        <Button3
          size="sm"
          title="None"
          ariaLabel={`No ${s.label} tools`}
          onClick={() => setAllTools(s.serverName, false)}
        />
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 pl-6">
        {hits.map((tool) => (
          <Checkbox
            key={tool}
            label={prettyTool(tool)}
            checked={isToolOn(s.serverName, tool)}
            onChange={() => toggleTool(s.serverName, s.tools, tool)}
          />
        ))}
      </div>
      {missing.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            dot={false}
            variant="outline"
            state="error"
            label={`Not a tool on this provider (it won't run): ${missing.join(", ")}`}
          />
          <Button3
            title="Remove"
            size="xs"
            onClick={() => dropMissingTools(s.serverName, s.tools)}
          />
        </div>
      ) : null}
    </div>
  );
}

/** How many of a provider's tools are on: "3 of 8 tools", or its status. */
function toolCount(s, on, form) {
  if (!on || !Array.isArray(s.tools) || !s.tools.length) return null;
  const n = s.tools.filter((tool) => form.isToolOn(s.serverName, tool)).length;
  return `${n} of ${s.tools.length} tools`;
}

/** The services: one list, the ones it uses on top. */
function Services({ form }) {
  const t = useDashTokens();
  const {
    availableServers,
    selectedServers,
    toggleServer,
    onSubscription,
    connectorWarning,
    sourcesLoaded,
    ai,
    setProvider,
  } = form;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [all, setAll] = useState(false);
  const botName = form.name.trim() || "This bot";
  const q = query.toLowerCase();
  const shown = availableServers.filter(
    (s) =>
      s.label.toLowerCase().includes(q) ||
      s.serverName.toLowerCase().includes(q),
  );
  const used = shown.filter((s) => selectedServers.includes(s.serverName));
  const rest = shown.filter((s) => !selectedServers.includes(s.serverName));

  const row = (s) => {
    const on = selectedServers.includes(s.serverName);
    const blocked = s.connector && !onSubscription && !on;
    const count = toolCount(s, on, form);
    return (
      <ListRow
        size="lg"
        testId={`service-${s.serverName}`}
        className="rounded-none"
        chosen={on}
        leading={
          <Checkbox
            checked={on}
            disabled={blocked}
            onChange={() => toggleServer(s.serverName)}
            ariaLabel={`Use ${s.label}`}
          />
        }
        title={
          <>
            {bold(s.label)}
            {s.connector ? (
              <span className={`font-normal ${t.muted}`}>
                {" "}
                · Claude connector
              </span>
            ) : null}
          </>
        }
        control={
          <span className={`text-sm ${count ? t.accent : t.muted}`}>
            {blocked ? "Needs your Claude subscription" : count || s.status}
          </span>
        }
        expanded={open === s.serverName}
        onToggle={(next) => setOpen(next ? s.serverName : "")}
        expandLabel={`Show ${s.label} tools`}
        details={
          on ? (
            <ToolPicker s={s} form={form} />
          ) : (
            <span className={`text-sm ${t.muted}`}>
              {s.missing
                ? "No longer set up on the Providers page."
                : `Tick it to let ${botName} use ${s.label}. ${s.status}.`}
            </span>
          )
        }
      />
    );
  };

  return (
    <Field
      label="Services"
      hint={`${selectedServers.length} in use · Your providers from Settings › Providers. It starts any that aren't running when it runs.`}
      testId="bot-providers"
    >
      {connectorWarning ? (
        <AlertBanner
          quiet
          showIcon={false}
          animate={false}
          variant="warning"
          title={connectorWarning}
        >
          <div>
            <Button3
              title="Run this bot on my Claude subscription"
              size="sm"
              onClick={() =>
                setProvider(
                  backendProviderOf(ai) === "claude-code"
                    ? USE_DEFAULT_PROVIDER
                    : "claude-code",
                )
              }
            />
          </div>
        </AlertBanner>
      ) : null}
      {availableServers.length ? (
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Find a service"
            ariaLabel="Find a service"
            inputClassName={SEARCH}
          />
          <OneList
            testId="services-list"
            initialCount={8}
            showAll={all || query !== ""}
            onShowAll={() => setAll(true)}
            renderRow={row}
            empty="No services match."
            sections={[
              {
                label: `${botName} uses`,
                items: used.map((s) => ({ ...s, key: s.serverName })),
                action: (
                  <ClearAll
                    ariaLabel="Clear all services"
                    onClick={() =>
                      used.forEach((s) => toggleServer(s.serverName))
                    }
                  />
                ),
              },
              {
                label: "Also in Dash",
                items: rest.map((s) => ({ ...s, key: s.serverName })),
              },
            ]}
          />
        </>
      ) : sourcesLoaded ? (
        <span className={`text-sm ${t.muted}`}>
          You haven&apos;t set up any providers yet. Add one on the Providers
          page, then it appears here.
        </span>
      ) : null}
    </Field>
  );
}

/** The folders its built-in tools work in. */
function Folders({ form }) {
  const t = useDashTokens();
  const { projects, setProjects, hasBuiltin, builtinTools } = form;
  const choose = async () => {
    const api = window.mainApi && window.mainApi.flows;
    const r = api
      ? await api.pickFolder({ title: "A folder it works in" })
      : null;
    if (r && r.path) {
      setProjects((list) => (list.includes(r.path) ? list : [...list, r.path]));
    }
  };
  return (
    <Field
      label="Folders it works in"
      hint="Its built-in tools can only read, change and run commands in these folders. Inside them, reading never asks. Its checks' commands run in the first one."
      testId="bot-work-folders"
    >
      {!hasBuiltin && builtinTools !== "none" && projects.length === 0 ? (
        <AlertBanner
          quiet
          showIcon={false}
          animate={false}
          variant="warning"
          message="No folders yet: its built-in tools aren't limited to any folder, and reading files asks every time. Add the folders it works in."
        />
      ) : null}
      {projects.length ? (
        <Card variant="outline" padding="p-0" className="overflow-hidden">
          {projects.map((f, i) => (
            <div key={f} className={i ? `border-t ${t.hairline}` : ""}>
              <ListRow
                size="lg"
                className="rounded-none"
                mono
                title={f}
                control={
                  <ButtonIcon3
                    icon="xmark"
                    ariaLabel={`Remove ${f}`}
                    className="mr-2"
                    onClick={() =>
                      setProjects((list) => list.filter((_, n) => n !== i))
                    }
                  />
                }
              />
            </div>
          ))}
        </Card>
      ) : null}
      <div>
        <Button2 title="Choose a folder…" size="sm" onClick={choose} />
      </div>
    </Field>
  );
}

/**
 * Tools and permissions: the ask level, the services (its providers and
 * their tools), what it may do on this computer (built-in tools, folders,
 * Strict), and what runs without asking.
 */
export const ToolsPage = ({ form }) => {
  const t = useDashTokens();
  const {
    bot,
    name,
    isTeamRole,
    hasBuiltin,
    isCreating,
    approvalPolicy,
    setApprovalPolicy,
    builtinTools,
    setBuiltinTools,
    strict,
    setStrict,
    teamStrict,
  } = form;
  const botName = name.trim() || "this bot";
  return (
    <>
      <Field
        label={`When ${botName} wants to change something`}
        hint={APPROVAL_HINTS[approvalPolicy] || null}
        hintBelow
      >
        <div className="flex">
          <SegmentedControl
            size="compact"
            ariaLabel="Approval policy"
            value={approvalPolicy}
            onChange={setApprovalPolicy}
            options={ASK_OPTIONS}
          />
        </div>
      </Field>
      <Services form={form} />
      {!hasBuiltin ? (
        <Field
          label="On this computer"
          hint={BUILTIN_HINTS[builtinTools]}
          hintBelow
          testId="bot-builtin-tools"
        >
          <div className="flex">
            <SegmentedControl
              size="compact"
              ariaLabel="Built-in tools"
              options={BUILTIN_OPTIONS}
              value={builtinTools}
              onChange={setBuiltinTools}
            />
          </div>
        </Field>
      ) : null}
      {!isTeamRole ? <Folders form={form} /> : null}
      {!isTeamRole && !hasBuiltin ? (
        <Field
          hint={`Its runs may use only its providers' listed tools, its allowed shell commands and files in its folders. Anything else is refused and the run fails, saying what to change.${
            strict === null
              ? teamStrict
                ? " On because its team uses the standard handoff."
                : " Off by default for a team without the standard handoff."
              : ""
          }`}
          hintBelow
          testId="bot-strict"
        >
          <Switch
            size="xs"
            labelPosition="start"
            label="Strict: only what's listed"
            ariaLabel="Strict: only what's listed"
            checked={strict === null ? teamStrict : strict}
            onChange={(v) => setStrict(!!v)}
          />
        </Field>
      ) : null}
      {!isCreating && bot && bot.id ? (
        <div className={t.text}>
          <AlwaysAllowedList
            botId={bot.id}
            providers={isTeamRole ? [] : bot.mcpServers || []}
          />
        </div>
      ) : null}
    </>
  );
};

export default ToolsPage;
