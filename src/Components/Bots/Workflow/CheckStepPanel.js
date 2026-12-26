import React, { useEffect, useRef, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  FontAwesomeIcon,
  HelpTip,
  InputText,
  ListRow,
  SearchInput,
  SectionLabel,
  SegmentedControl,
  SelectInput,
  SubHeading3,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import { DetailHead, StepFooter } from "./WorkflowParts";
import { KindLine, Runs } from "../../Checks/CheckParts";
import {
  callable,
  isAccount,
  isProvider,
  lacksProvider,
} from "./checkProviders";
import { CommandEditor } from "../../Checks/CommandEditor";
import {
  CHECK_KIND,
  filterChecks,
  groupChecks,
  isStarter,
  remixLine,
  usesView,
  whatOf,
} from "../../Checks/checkLibraryView";
import { ConnectionsWindow } from "../../Messages/ConnectionsWindow";
import { WaysPicker } from "../../Messages/WaysPicker";
import { whatItDoes } from "./stepFlowModel";

/**
 * A bot's check in the Workflow's details panel (bot-teams TEAM-018 AC15,
 * AC16, AC22):
 *
 * - AddCheckPanel: a new one's first page, the list to pick from (or a
 *   command, or a bot's verdict).
 * - CheckPage: one check, what it does, its settings and If it fails. A new
 *   one has Cancel and **Add check**, and nothing is on the bot until then;
 *   one of the bot's has ↑ ↓, Remove check, Discard and Save.
 */

// Takes the height that's left in the panel, never less than it needs.
const FILL = { flex: "1 0 auto" };
// Between rows, as the bot's own list of checks has.
const LINE = { borderTop: "1px solid var(--hairline)" };

/** The picker's row words: Just made, came with, or its kind. */
function pickMeta(x, justMade) {
  const from =
    justMade && x.id === justMade
      ? "Just made"
      : x.came && x.came.workflow
        ? `came with ${x.came.workflow}`
        : x.source === "package" && !isStarter(x)
          ? (x.pkg && x.pkg.id) || CHECK_KIND.package
          : null;
  return [usesView(x).label, from].filter(Boolean).join(" · ");
}

// A long list to read: as the sidebar's names, with the rest quieter, on the
// panel's own dark background (AC14).
const SOFT = { color: "var(--text-2)" };
const QUIET = { color: "var(--text-3)" };

/**
 * Pick a check (screen map mark 95): the library with a search, grouped
 * Your checks · From packages · Built in, each with a count ("None yet."
 * when empty). A click opens that check's page; `seen` is the one just
 * looked at, kept in view on the way back.
 */
export function CheckPicker({
  checks = [],
  seen = null,
  justMade = null,
  query = "",
  onQuery,
  onPick,
}) {
  const seenRow = useRef(null);
  useEffect(() => {
    const el = seenRow.current;
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" });
  }, []);
  // Just made: first, so it's seen (mark 96).
  const ordered = justMade
    ? [
        ...checks.filter((x) => x.id === justMade),
        ...checks.filter((x) => x.id !== justMade),
      ]
    : checks;
  const groups = groupChecks(filterChecks(ordered, query));
  return (
    <div
      className="flex flex-col gap-2"
      style={FILL}
      data-testid="check-picker"
    >
      <SearchInput
        value={query}
        onChange={onQuery}
        placeholder="Find a check"
        ariaLabel="Find a check"
      />
      {/* The list takes the height that's left, and scrolls (AC19). */}
      <div className="relative" style={{ ...FILL, minHeight: 268 }}>
        {/* A border, no fill: a Card's lighter background tires the eyes on
            a list this long. */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{
            border: "1px solid var(--hairline-strong)",
            borderRadius: "var(--r-lg)",
          }}
        >
          <div style={{ height: "100%", overflow: "auto" }}>
            {groups.map((g, at) => (
              <div key={g.key} data-testid="check-picker-group">
                <div
                  className="flex items-center justify-between px-3 pt-3 pb-1.5"
                  style={at ? LINE : undefined}
                >
                  <SectionLabel text={g.label} />
                  <span className="text-xs" style={QUIET}>
                    {g.items.length}
                  </span>
                </div>
                {g.items.map((x) => (
                  <div
                    key={x.id}
                    style={LINE}
                    ref={x.id === seen ? seenRow : undefined}
                  >
                    <ListRow
                      className="rounded-none"
                      size="sm"
                      icon={
                        <FontAwesomeIcon
                          icon={usesView(x).icon}
                          className="h-3.5 w-3.5"
                          style={QUIET}
                        />
                      }
                      title={<span style={SOFT}>{x.name}</span>}
                      meta={<span style={QUIET}>{pickMeta(x, justMade)}</span>}
                      ariaLabel={x.name}
                      selected={x.id === seen}
                      onClick={() => onPick(x)}
                      control={
                        <span
                          className="flex items-center gap-3 pr-3 text-xs"
                          style={QUIET}
                        >
                          {usesView(x).cost}
                          <FontAwesomeIcon
                            icon="chevron-right"
                            className="h-3 w-3"
                          />
                        </span>
                      }
                    />
                  </div>
                ))}
                {!g.items.length ? (
                  <div className="px-3 py-2" style={LINE}>
                    <Caption block>
                      {query.trim() ? "None match." : "None yet."}
                    </Caption>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const FAILS = [
  { value: "back", label: "Send back" },
  { value: "ask", label: "Ask me" },
  // The failure is recorded and the job goes on (DASH-350, CHK-008).
  { value: "keep", label: "Keep going" },
  { value: "stop", label: "Stop the job" },
];

/**
 * If it fails: what it does in a sentence (AC32), Send back's To (CHK-006:
 * its own bot, or another) and where Ask me asks (AC31).
 */
function IfItFails({
  fail,
  onFail,
  backTo,
  backOptions,
  onBackTo,
  askIn = null,
  onAskIn,
  // The bot's name and tries, and what runs after this check.
  about,
}) {
  const to = backOptions.find((o) => o.value === backTo);
  return (
    <Card variant="outline" title="If it fails" padding="px-4 pt-2 pb-4">
      <div className="flex flex-col gap-3">
        <SegmentedControl
          ariaLabel="If it fails"
          size="sm"
          value={fail}
          onChange={onFail}
          options={FAILS}
        />
        <Caption block>
          {whatItDoes(fail, { ...about, to: to ? to.label : null })}
        </Caption>
        {fail === "ask" ? (
          <WaysPicker
            asking
            label="Ask me in"
            value={askIn}
            onChange={onAskIn}
          />
        ) : null}
        {fail === "back" ? (
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold">To</span>
            <SelectInput
              size="sm"
              ariaLabel="Send back to"
              value={backTo}
              options={backOptions}
              onChange={onBackTo}
            />
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** One the check leaves blank and needs: always this bot's to fill in. */
const mustFill = (i) => !!i.required && !String(i.default || "").trim();

// The last line of a list: adds what isn't in it yet, and picks it.
const ADD_NEW = "+";

const isOnOff = (i) => /^(true|false)$/.test(String(i.default));

/** A setting's name, with an "i" that says what it means (CHK-007 AC15). */
function SettingLabel({ input }) {
  return (
    <span className="flex items-center gap-1.5 text-sm">
      {input.label}
      {input.help ? <HelpTip title={input.label}>{input.help}</HelpTip> : null}
    </span>
  );
}

/** A package check's setting, as it is: text, On or Off, or None. */
function FixedValue({ input, value }) {
  const t = useDashTokens();
  const text = isOnOff(input)
    ? value === "true"
      ? "On"
      : "Off"
    : String(value || "").trim() || "None";
  return (
    <span
      className={`text-sm whitespace-pre-wrap break-words ${t.muted} ${input.key === "command" ? "font-mono" : ""}`}
    >
      {text}
    </span>
  );
}

/**
 * A check's settings: its inputs, filled in for this bot. `readOnly`: a
 * package's, shown as they are, but for the ones it leaves blank and can't
 * run without.
 */
function CheckSettings({
  inputs,
  values,
  missing,
  readOnly,
  sources,
  onValue,
}) {
  const [connecting, setConnecting] = useState(false);
  if (!inputs.length) return null;
  return (
    <div role="group" aria-label="Settings" className="flex flex-col gap-2">
      <div className="flex flex-col">
        <SubHeading3 as="h3" padding={false} title="Settings" />
        {missing.length ? (
          <Caption block>{`Fill in ${missing.join(", ")}.`}</Caption>
        ) : null}
      </div>
      <Card variant="outline" padding="p-0">
        {inputs.map((i, at) => {
          const v =
            values[i.key] !== undefined ? String(values[i.key]) : i.default;
          const fixed = readOnly && !mustFill(i) && !isAccount(i);
          // A command in full, as bash, across the row.
          if (i.key === "command" && !fixed)
            return (
              <div
                key={i.key}
                className="flex flex-col gap-2 px-3 py-2"
                style={at ? LINE : undefined}
              >
                <SettingLabel input={i} />
                <CommandEditor
                  label={i.label}
                  value={v || ""}
                  onChange={(text) => onValue(i.key, text)}
                />
              </div>
            );
          return (
            <div
              key={i.key}
              className="grid items-center gap-3 px-3 py-2"
              style={{
                gridTemplateColumns: "minmax(0,2fr) minmax(0,3fr)",
                ...(at ? LINE : {}),
              }}
            >
              <SettingLabel input={i} />
              {fixed ? (
                <FixedValue input={i} value={v} />
              ) : isProvider(i) ? (
                <SelectInput
                  ariaLabel={i.label}
                  value={lacksProvider(i, v, sources) ? "" : v}
                  placeholder={sources ? "Choose a connection" : "Looking…"}
                  options={[
                    ...(callable(sources) || []).map((s) => ({
                      value: s.name,
                      label: s.name,
                    })),
                    { value: ADD_NEW, label: "+ Connect an app" },
                  ]}
                  onChange={(name) =>
                    name === ADD_NEW
                      ? setConnecting(true)
                      : name && onValue(i.key, name)
                  }
                />
              ) : isOnOff(i) ? (
                <div className="flex justify-end">
                  <Switch
                    ariaLabel={i.label}
                    checked={v === "true"}
                    onChange={(on) => onValue(i.key, on ? "true" : "false")}
                  />
                </div>
              ) : (
                <InputText
                  ariaLabel={i.label}
                  value={v || ""}
                  onChange={(text) => onValue(i.key, text)}
                />
              )}
            </div>
          );
        })}
      </Card>
      {connecting ? (
        <ConnectionsWindow onClose={() => setConnecting(false)} />
      ) : null}
    </div>
  );
}

/** A new check's last row. `why` it can't be added yet, or null. */
function AddFooter({ why = null, onCancel, onAdd }) {
  return (
    <div
      className="flex items-center justify-end gap-2 pt-3"
      style={{ ...LINE, marginTop: "auto" }}
    >
      <Button3 title="Cancel" size="sm" onClick={onCancel} />
      <Button
        title="Add check"
        size="sm"
        disabled={!!why}
        tooltip={why || undefined}
        onClick={onAdd}
      />
    </div>
  );
}

function BotVerdict({ value, bots, onChange, onNewBot = null }) {
  return (
    <div className="flex items-center gap-2">
      <SelectInput
        size="sm"
        ariaLabel="Bot"
        value={value}
        placeholder="Pick a bot"
        options={[
          ...bots.map((b) => ({ value: b.id, label: b.name })),
          ...(onNewBot ? [{ value: ADD_NEW, label: "+ Make a new bot" }] : []),
        ]}
        onChange={(id) => (id === ADD_NEW ? onNewBot(onChange) : onChange(id))}
      />
      <Caption>passes when it approves</Caption>
    </div>
  );
}

/**
 * A new check's first page: **Pick a check** (a click opens its page) · **Run
 * a command** · **A bot's verdict**, and **+ New check** (Create on the
 * check's ways, for this bot).
 */
export function AddCheckPanel({
  botName,
  checks = [],
  seen = null,
  justMade = null,
  query,
  onQuery,
  reviewBots = [],
  failProps,
  onNewCheck,
  onPick,
  onCancel,
  onAddCommand,
  onAddReviewer,
  onNewBot = null,
}) {
  const [mode, setMode] = useState("lib");
  const [cmd, setCmd] = useState("");
  const [judge, setJudge] = useState("");
  return (
    <>
      <DetailHead
        kicker={`${botName} · new check`}
        title="Add a check"
        action={
          <Button2 size="sm" onClick={onNewCheck} ariaLabel="New check">
            <span className="flex items-center gap-1.5">
              <FontAwesomeIcon icon="plus" />
              New check
            </span>
          </Button2>
        }
      />
      <div
        data-testid="workflow-check-step"
        className="flex flex-col gap-3"
        style={mode === "lib" ? FILL : undefined}
      >
        <SegmentedControl
          ariaLabel="Kind of check"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: "lib", label: "Pick a check" },
            { value: "cmd", label: "Run a command" },
            { value: "bot", label: "A bot's verdict" },
          ]}
        />
        {mode === "lib" ? (
          <CheckPicker
            checks={checks}
            seen={seen}
            justMade={justMade}
            query={query}
            onQuery={onQuery}
            onPick={onPick}
          />
        ) : null}
        {mode === "cmd" ? (
          <CommandEditor value={cmd} onChange={setCmd} />
        ) : null}
        {mode === "bot" ? (
          <BotVerdict
            onNewBot={onNewBot}
            value={judge}
            bots={reviewBots}
            onChange={setJudge}
          />
        ) : null}
        {mode !== "lib" ? <IfItFails {...failProps} /> : null}
      </div>
      {mode === "cmd" ? (
        <AddFooter
          why={cmd.trim() ? null : "Type a command first"}
          onCancel={onCancel}
          onAdd={() => onAddCommand(cmd.trim())}
        />
      ) : null}
      {mode === "bot" ? (
        <AddFooter
          why={judge ? null : "Pick a bot first"}
          onCancel={onCancel}
          onAdd={() => onAddReviewer(judge)}
        />
      ) : null}
    </>
  );
}

// Kinds of your own whose rules or code the page shows as they are.
const SHOWS_RUNS = ["rules", "script"];

/**
 * One check: its name, what it checks, its kind and cost, its settings
 * and If it fails. `onAdd`: it's new, and only Add check puts it on the bot.
 */
export function CheckPage({
  place,
  title,
  check = null,
  what = "",
  values = {},
  missing = [],
  failProps,
  // Its inputs, and the command it runs when it's one of yours.
  inputs = [],
  // One of the bot's own: the bot whose verdict it is.
  reviewBotId = null,
  reviewBots = [],
  onReviewer,
  onNewBot = null,
  onValue,
  onAdd = null,
  onCancel,
  // A package's: read only. Duplicate makes a copy of yours to change.
  readOnly = false,
  onDuplicate,
  // The user's providers (bots.listToolSources), null while looking.
  sources = null,
  // One of yours in the library: its name, to change, and what to say when
  // other steps use it too.
  onName = null,
  nameNote = null,
  dirty = false,
  onDiscard,
  onSave,
  ...footer
}) {
  const t = useDashTokens();
  const needs = [...(onName && !title.trim() ? ["a name"] : []), ...missing];
  return (
    <>
      <DetailHead
        kicker={place}
        title={title}
        onTitle={onName}
        action={
          readOnly ? (
            <Button2 size="sm" onClick={onDuplicate} ariaLabel="Duplicate">
              <span className="flex items-center gap-1.5">
                <FontAwesomeIcon icon="clone" />
                Duplicate
              </span>
            </Button2>
          ) : null
        }
      />
      {nameNote ? <Caption block>{nameNote}</Caption> : null}
      <div data-testid="workflow-check-page" className="flex flex-col gap-3">
        {what || check ? (
          <Card variant="outline" padding="px-4 py-3">
            <div className="flex flex-col gap-2">
              {what ? (
                <div className="flex flex-col gap-1">
                  <span className={`text-xs ${t.muted}`}>What it checks</span>
                  <span className={`text-sm ${t.text}`}>{what}</span>
                </div>
              ) : null}
              {/* Its rules or its code. A command is under Settings. */}
              {check && SHOWS_RUNS.includes(check.kind) ? (
                <Runs check={check} />
              ) : null}
              {check ? <KindLine check={check} /> : null}
              {remixLine(check) ? (
                <Caption block>{remixLine(check)}</Caption>
              ) : null}
              {readOnly ? (
                <Caption block>
                  {`${isStarter(check) ? "Built in" : "From a package"}: read only. Use it as it is, or duplicate it to change it.`}
                </Caption>
              ) : null}
            </div>
          </Card>
        ) : null}
        {reviewBotId !== null ? (
          <BotVerdict
            onNewBot={onNewBot}
            value={reviewBotId}
            bots={reviewBots}
            onChange={onReviewer}
          />
        ) : null}
        <CheckSettings
          inputs={inputs}
          values={values}
          missing={missing}
          readOnly={readOnly}
          sources={sources}
          onValue={onValue}
        />
        <IfItFails {...failProps} />
      </div>
      {onAdd ? (
        <AddFooter
          why={needs.length ? `Fill in ${needs.join(", ")} first` : null}
          onCancel={onCancel}
          onAdd={onAdd}
        />
      ) : (
        <StepFooter {...footer} what="check">
          <Button3
            title="Discard"
            size="sm"
            disabled={!dirty}
            onClick={onDiscard}
          />
          <Button
            title="Save"
            size="sm"
            disabled={!dirty || needs.length > 0}
            tooltip={
              dirty && needs.length
                ? `Fill in ${needs.join(", ")} first`
                : undefined
            }
            onClick={onSave}
          />
        </StepFooter>
      )}
    </>
  );
}
