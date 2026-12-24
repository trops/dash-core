import React, { useContext, useMemo, useState } from "react";
import {
  AlertBanner,
  Button2,
  Button3,
  ButtonIcon3,
  Card,
  Checkbox,
  DataList,
  Field,
  ListRow,
  OneList,
  SearchInput,
  SegmentedControl,
  StatusBadge,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import {
  APPROVAL_RISK,
  BUILTIN_RISK,
  RiskTag,
  RiskWhy,
} from "../../Settings/risk";
import { AlwaysAllowedList } from "../AlwaysAllowedList";
import { AddProviderDialog } from "../AddProviderDialog";
import { AppContext } from "../../../Context/App/AppContext";
import { connectWith } from "../../../utils/connectMcpServer";
import { useKnownServers, useMcpCatalog } from "../../AppPages/mcpCatalog";
import { ConnectApp } from "../../Settings/connections/ConnectApp";
import { CSS as CONNECT_CSS } from "../../Settings/connections/connectionsCss";
import {
  WAY_NAMES,
  appsFrom,
  byWays,
  flip,
  howOf,
  needsSetup,
  notConnected,
} from "../../Settings/connections/apps";
import {
  APPROVAL_HINTS,
  BUILTIN_HINTS,
  BUILTIN_OPTIONS,
  USE_DEFAULT_PROVIDER,
  backendProviderOf,
  prettyTool,
} from "../../Settings/details/botDetailOptions";
import { SEARCH, bold } from "./parts";

// The approval policies, strictest first, as the ask level's options.
export const ASK_OPTIONS = [
  { value: "ask-every", label: "Ask me every time" },
  { value: "ask", label: "Ask before writes" },
  { value: "allow", label: "Don't ask" },
  { value: "unattended", label: "Unattended" },
];
// The ⓘ beside "When it wants to change something" (John, 2026-12-20).
export const ASK_HELP =
  "Ask me every time: it asks before every tool, reads included. Ask before writes: it reads freely and asks before anything that sends, changes or deletes. Don't ask: it runs most tools without asking; Unattended never asks, and works only inside its folders.";
// The search shows past this many tools.
const TOOL_SEARCH_MIN = 12;

// A tool "changes things" when its name starts with a write verb (the
// only read/write signal a provider gives: its tool names). MCP prefixes
// (mcp__server__getIssue) and camelCase are read through.
const WRITE_VERBS = new Set(
  (
    "create update delete remove move transition comment post send push " +
    "merge set turn run trigger lock unlock arm disarm toggle draft write " +
    "add close reopen assign label resolve publish edit upload patch put " +
    "insert rename archive cancel approve invite share execute fork star " +
    "submit start stop restart deploy install uninstall enable disable " +
    "reply forward mark save modify replace clear reset revoke grant"
  ).split(" "),
);
export function toolVerb(tool) {
  const base = String(tool || "")
    .split("__")
    .pop();
  return (
    base
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .split(/[\s_\-.:/]+/)
      .filter(Boolean)[0] || ""
  ).toLowerCase();
}
export const changesThings = (tool) => WRITE_VERBS.has(toolVerb(tool));

/** A provider's tools in two groups, Reads and Changes things. */
export function toolGroups(tools = []) {
  const writes = tools.filter(changesThings);
  const reads = tools.filter((x) => !changesThings(x));
  return [
    ["Reads", reads],
    ["Changes things", writes],
  ].filter(([, list]) => list.length);
}

/**
 * A provider's tools (the story's ToolPicker): a search when there are
 * many, Read-only / All / None, then its groups, each a tri-state row that
 * opens to its tools.
 */
function ToolPicker({ s, form }) {
  const t = useDashTokens();
  const { isToolOn, toggleTool, missingTools, dropMissingTools } = form;
  const [query, setQuery] = useState("");
  const [openGroups, setOpenGroups] = useState({});
  if (!s.tools || !s.tools.length) {
    return (
      <span className={`text-sm ${t.muted}`}>
        All tools this connection offers: it has no tool limit set on the
        Connections page.
      </span>
    );
  }
  const all = s.tools;
  // Every tool on is stored as no entry (= all, and later ones too).
  const setOn = (list) =>
    form.setToolSelections((prev) => {
      const copy = { ...prev };
      if (list.length === all.length) delete copy[s.serverName];
      else copy[s.serverName] = all.filter((x) => list.includes(x));
      return copy;
    });
  const on = all.filter((tool) => isToolOn(s.serverName, tool));
  const q = query.toLowerCase();
  const hit = (tool) =>
    tool.toLowerCase().includes(q) ||
    prettyTool(tool).toLowerCase().includes(q);
  const missing = missingTools(s);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        {all.length > TOOL_SEARCH_MIN ? (
          <SearchInput
            className="flex-1"
            value={query}
            onChange={setQuery}
            placeholder={`Find one of ${all.length} tools`}
            ariaLabel={`Find a ${s.label} tool`}
            inputClassName={SEARCH}
          />
        ) : (
          <span className={`flex-1 text-sm ${t.muted}`}>
            Tools {form.name.trim() || "this bot"} may use:
          </span>
        )}
        <Button2
          size="sm"
          title="Read-only"
          ariaLabel={`Only ${s.label}'s read tools`}
          onClick={() => setOn(all.filter((x) => !changesThings(x)))}
        />
        <Button2
          size="sm"
          title="All"
          ariaLabel={`All ${s.label} tools`}
          onClick={() => setOn(all)}
        />
        <Button3
          size="sm"
          title="None"
          ariaLabel={`No ${s.label} tools`}
          onClick={() => setOn([])}
        />
      </div>
      {toolGroups(all).map(([name, tools]) => {
        const hits = tools.filter(hit).sort((a, b) =>
          prettyTool(a).localeCompare(prettyTool(b), undefined, {
            sensitivity: "base",
          }),
        );
        if (!hits.length) return null;
        const n = tools.filter((x) => on.includes(x)).length;
        // Open unless closed: the tools are what this panel is for, and a
        // closed group read as one row, not a list (John, 2026-12-14).
        const open = query !== "" || openGroups[name] !== false;
        return (
          <div key={name} className={`border-t ${t.hairline}`}>
            <ListRow
              flush
              size="sm"
              className="rounded-none pr-4"
              testId={`tool-group-${name}`}
              leading={
                <Checkbox
                  checked={n === tools.length}
                  indeterminate={n > 0 && n < tools.length}
                  onChange={() =>
                    setOn(
                      n === tools.length
                        ? on.filter((x) => !tools.includes(x))
                        : [...on, ...tools.filter((x) => !on.includes(x))],
                    )
                  }
                  ariaLabel={`All ${s.label} ${name.toLowerCase()} tools`}
                />
              }
              title={
                <>
                  {bold(name)}
                  <span className={`font-normal ${t.muted}`}>
                    {` · ${n} of ${tools.length} on`}
                  </span>
                </>
              }
              control={
                name === "Changes things" ? (
                  <StatusBadge
                    dot={false}
                    variant="outline"
                    state="warning"
                    label="changes things"
                  />
                ) : null
              }
              expanded={open}
              onToggle={(next) =>
                setOpenGroups({ ...openGroups, [name]: next })
              }
              expandLabel={`Show ${s.label} ${name.toLowerCase()} tools`}
            />
            {open ? (
              // A to Z down each column.
              <div
                className="grid grid-cols-2 gap-x-3 gap-y-1 pb-2 pl-6"
                style={{
                  gridAutoFlow: "column",
                  gridTemplateRows: `repeat(${Math.ceil(hits.length / 2)}, auto)`,
                }}
              >
                {hits.map((tool) => (
                  <Checkbox
                    key={tool}
                    label={prettyTool(tool)}
                    checked={on.includes(tool)}
                    onChange={() => toggleTool(s.serverName, all, tool)}
                  />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
      {missing.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            dot={false}
            variant="outline"
            state="error"
            label={`Not a tool on this connection (it won't run): ${missing.join(", ")}`}
          />
          <Button3
            title="Remove"
            size="xs"
            onClick={() => dropMissingTools(s.serverName, s.tools)}
          />
        </div>
      ) : null}
      <span className={`text-sm ${t.muted}`}>
        Tools that change things still follow the ask rule above. Which is which
        is read from the tool&apos;s name.
      </span>
    </div>
  );
}

/**
 * How many of a provider's tools are on: "3 of 8 tools"; one it doesn't
 * use: "8 tools" (the board's count); null when its tools aren't known.
 */
function toolCount(s, on, form) {
  if (!Array.isArray(s.tools) || !s.tools.length) return null;
  // An LLM connector not picked says how it stands (connected, sign in).
  if (!on) return s.connector ? null : `${s.tools.length} tools`;
  const n = s.tools.filter((tool) => form.isToolOn(s.serverName, tool)).length;
  return `${n} of ${s.tools.length} tools`;
}

/** How an app signs in, in words. */
export function signInText(app) {
  const how = howOf(app.mcp || app.api);
  return { "Sign in": "In your browser", "No key": "None" }[how] || how;
}

/** Every app Settings › Connections lists, once each. */
function useApps() {
  const { dashApi } = useContext(AppContext) || {};
  const catalog = useMcpCatalog(dashApi);
  const known = useKnownServers(dashApi);
  return useMemo(() => appsFrom(catalog, known), [catalog, known]);
}

// An open row's details line up with its title, inside the list's edge.
const DETAILS_CSS = `
.bot-services .dr-list-row-details{margin-left:12px}
.bot-services .dr-list-row-details .dr-list-row-details{margin-left:0}`;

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
  // The app being connected, in Settings › Connections' own window.
  const [connecting, setConnecting] = useState(null);
  const [ways, setWays] = useState([]);
  // Google's setup, or "+ Add your own": the Providers dialog.
  const [adding, setAdding] = useState(null);
  const apps = useApps();
  const app = useContext(AppContext) || {};
  const botName = form.name.trim() || "This bot";
  const q = query.toLowerCase();
  const shown = availableServers
    .filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.serverName.toLowerCase().includes(q),
    )
    .sort((a, b) => a.label.localeCompare(b.label));
  const used = shown.filter((s) => selectedServers.includes(s.serverName));
  const rest = shown.filter((s) => !selectedServers.includes(s.serverName));

  const row = (s) => {
    const on = selectedServers.includes(s.serverName);
    const needsClaude = s.connector && !onSubscription && !on;
    // One provider of each type (DASH-353). One already ticked can always
    // be unticked.
    const blocked = needsClaude || (!!s.usesInstead && !on);
    const notUsed = s.usesInstead
      ? `${on ? "Not used: already" : "Already"} uses ${s.usesInstead}`
      : "";
    const count = toolCount(s, on, form);
    return (
      <ListRow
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
              <span className={`font-normal ${t.muted}`}> · LLM connector</span>
            ) : null}
          </>
        }
        control={
          <span
            className={`text-sm ${count && on && !notUsed ? t.accent : t.muted}`}
          >
            {needsClaude
              ? "Needs your Claude subscription"
              : notUsed || count || s.status}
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
                ? "No longer set up on the Connections page."
                : s.usesInstead
                  ? `A bot uses one connection of each type. Untick ${s.usesInstead} to use ${s.label}.`
                  : `Tick it to let ${botName} use ${s.label}. ${s.status}.`}
            </span>
          )
        }
      />
    );
  };

  // An app with no connection yet: Connect opens its connect window, then
  // this bot has it ticked.
  const appRow = ({ app: a, key }) => (
    <ListRow
      testId={`service-app-${a.service}`}
      className="rounded-none"
      title={bold(a.name)}
      control={
        <Button2
          size="sm"
          title="Connect"
          ariaLabel={`Connect ${a.name}`}
          onClick={() =>
            needsSetup(a)
              ? setAdding({ catalogId: needsSetup(a) })
              : setConnecting(a)
          }
        />
      }
      expanded={open === key}
      onToggle={(next) => setOpen(next ? key : "")}
      expandLabel={`Show ${a.name}`}
      details={
        <DataList className="w-full">
          {[
            ["What it does", a.about || "—"],
            ["Sign-in", signInText(a)],
            ["From", "Dash's list of apps"],
          ].map(([label, value]) => (
            <DataList.Item
              key={label}
              label={label}
              value={value}
              align="start"
              labelWidth="w-28"
              padding="py-0.5"
              divider={false}
            />
          ))}
        </DataList>
      }
    />
  );

  return (
    <Field
      label="Services"
      hint={`${selectedServers.length} in use · Which projects and repos comes from the dashboard and the task.`}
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
      {/* With nothing connected yet, the apps to connect still show. */}
      {availableServers.length || sourcesLoaded ? (
        <>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Find a service"
            ariaLabel="Find a service"
            inputClassName={SEARCH}
          />
          <div
            className="flex flex-row flex-wrap gap-2"
            role="group"
            aria-label="Apps to connect: how they connect"
          >
            {WAY_NAMES.map((w) => (
              <ButtonIcon3
                key={w}
                size="sm"
                shape="square"
                className="font-medium"
                text={w}
                selected={ways.includes(w)}
                ariaPressed={ways.includes(w)}
                onClick={() => setWays(flip(ways, w))}
              />
            ))}
          </div>
          <style>{DETAILS_CSS}</style>
          <div className="bot-services">
            <OneList
              testId="services-list"
              initialCount={8}
              showAll={all || query !== ""}
              onShowAll={() => setAll(true)}
              renderRow={(r) => (r.app ? appRow(r) : row(r))}
              empty="No services match."
              sections={[
                {
                  label: `${botName} uses`,
                  items: used.map((s) => ({ ...s, key: s.serverName })),
                  action: (
                    <OneList.ClearAll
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
                {
                  label: "Not in Dash yet · connect to install",
                  items: notConnected(
                    byWays(apps, ways),
                    form.providers,
                    query,
                  ).map((a) => ({
                    key: `app:${a.service}`,
                    app: a,
                  })),
                },
              ]}
            />
          </div>
          <div>
            <Button3
              size="sm"
              title="+ Add your own MCP server (URL or command)"
              onClick={() => setAdding({ custom: {} })}
            />
          </div>
          {connecting ? (
            <>
              <style>{CONNECT_CSS}</style>
              <ConnectApp
                app={connecting}
                forBot={botName}
                takenNames={Object.keys(form.providers || {})}
                connect={connectWith({
                  dashApi: app.dashApi,
                  appId: app.credentials && app.credentials.appId,
                  providers: form.providers || {},
                })}
                onClose={(connected, name) => {
                  setConnecting(null);
                  if (!connected) return;
                  if (app.refreshProviders) app.refreshProviders();
                  if (!selectedServers.includes(name)) toggleServer(name);
                }}
              />
            </>
          ) : null}
          {adding ? (
            <AddProviderDialog
              request={adding}
              onClose={() => setAdding(null)}
            />
          ) : null}
        </>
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
                className="rounded-none pr-4"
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
        label={
          form.newBot
            ? "When it wants to change something"
            : `When ${botName} wants to change something`
        }
        help={ASK_HELP}
        hint={
          form.newBot
            ? null
            : approvalPolicy === "unattended"
              ? APPROVAL_HINTS.unattended
              : "Writes: editing files, moving tickets, commenting, pushing."
        }
        hintBelow
      >
        {/* The board's row of small buttons, the chosen one marked;
            Unattended (DASH-27) is kept as a fourth. */}
        <div
          className="flex flex-row flex-wrap items-center gap-2"
          role="group"
          aria-label="Approval policy"
        >
          {ASK_OPTIONS.map((o) => (
            <ButtonIcon3
              key={o.value}
              size="sm"
              shape="square"
              className="font-medium"
              text={o.label}
              selected={approvalPolicy === o.value}
              ariaPressed={approvalPolicy === o.value}
              onClick={() => setApprovalPolicy(o.value)}
            />
          ))}
          {/* The chosen one's level (John, 2026-12-24). */}
          <RiskTag level={APPROVAL_RISK[approvalPolicy]} />
        </div>
        <RiskWhy
          text={
            APPROVAL_RISK[approvalPolicy] === "risky"
              ? "It can send, change or delete things without you seeing it first."
              : ""
          }
        />
      </Field>
      <Services form={form} />
      {!hasBuiltin ? (
        <Field
          label="On this computer"
          hint={form.newBot ? null : BUILTIN_HINTS[builtinTools]}
          hintBelow
          testId="bot-builtin-tools"
        >
          <div className="flex flex-row flex-wrap items-center gap-2">
            <SegmentedControl
              size="compact"
              ariaLabel="Built-in tools"
              options={BUILTIN_OPTIONS}
              value={builtinTools}
              onChange={setBuiltinTools}
            />
            <RiskTag level={BUILTIN_RISK[builtinTools]} />
          </div>
        </Field>
      ) : null}
      {!isTeamRole ? <Folders form={form} /> : null}
      {!isTeamRole && !hasBuiltin ? (
        <Field
          hint={`Tools you didn't tick never run, on or off. On: a command that isn't on its list, or any file when it has no folders, is refused and the run fails, saying what to change. Off: it asks you first, unless it's set not to ask.${
            strict === null && teamStrict
              ? " On because its team uses the standard handoff."
              : ""
          }`}
          hintBelow
          testId="bot-strict"
        >
          <Switch
            size="xs"
            labelPosition="start"
            label="Strict: refuse other commands and files"
            ariaLabel="Strict: refuse other commands and files"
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
