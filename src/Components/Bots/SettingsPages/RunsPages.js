import React from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Card,
  Field,
  HelpTip,
  InputText,
  ListRow,
  SegmentedControl,
  SelectInput,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import {
  FREQUENCIES,
  DAYS_OF_WEEK,
  DAYS_OF_MONTH,
  TIME_OPTIONS,
} from "../../Settings/details/cronBuilder";
import { describeSubscription } from "../../Settings/details/eventCatalog";
import { WHILE_PAUSED_OPTIONS } from "../../Settings/details/botDetailOptions";
import { actionText, isHandOnSub } from "../triggerActionView";
import { BotStepsSection } from "../BotStepsSection";
import { BotOwnSettings } from "../BotSettings";
import { RiskLabel } from "../../Settings/risk";
import { SELECT_PAD, bold } from "./parts";

/** A row list in a bordered box, rows split by hairlines. */
function Rows({ items, render, empty, testId }) {
  const t = useDashTokens();
  return (
    <Card
      variant="outline"
      padding="p-0"
      className="overflow-hidden"
      testId={testId}
    >
      {items.length === 0 ? (
        <div className={`px-3 py-2.5 text-sm ${t.muted}`}>{empty}</div>
      ) : null}
      {items.map((item, i) => (
        <div key={item.key} className={i ? `border-t ${t.hairline}` : ""}>
          {render(item)}
        </div>
      ))}
    </Card>
  );
}

/** The dashboard it works for, its schedule, and the events that run it. */
export const RunsPage = ({ form }) => {
  const t = useDashTokens();
  const {
    team,
    setTeam,
    teamOptions,
    offTeam,
    advanced,
    setAdvanced,
    frequency,
    setFrequency,
    time,
    setTime,
    dayOfWeek,
    setDayOfWeek,
    dayOfMonth,
    setDayOfMonth,
    advancedCron,
    setAdvancedCron,
    schedulePrompt,
    setSchedulePrompt,
    scheduleOn,
    subscriptions,
    eventCatalog,
    botCatalog,
    removeSubscription,
    triggerOptions,
    pickTrigger,
    setPickTrigger,
    pickedTrigger,
    addSubscription,
    triggerAdded,
    dirty,
    whilePaused,
    setWhilePaused,
  } = form;
  const select = (label, value, onChange, options) => (
    <Field label={label}>
      <SelectInput
        padding={SELECT_PAD}
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={options}
      />
    </Field>
  );
  return (
    <>
      <Field
        label="Team"
        hint={
          offTeam.length
            ? `${offTeam.length === 1 ? "1 event it runs on comes" : `${offTeam.length} events it runs on come`} from another dashboard and won't fire while it's on this team.`
            : "The dashboard it works for. A bot on a team only runs on its own dashboard's events; Unassigned bots hear every dashboard."
        }
        hintBelow
      >
        <SelectInput
          padding={SELECT_PAD}
          ariaLabel="Team"
          value={team}
          onChange={setTeam}
          options={teamOptions}
        />
      </Field>
      <Field label="Schedule" testId="bot-schedule">
        {!advanced ? (
          <div className="grid grid-cols-2 gap-3">
            {select("Runs", frequency, setFrequency, FREQUENCIES)}
            {frequency !== "off" && frequency !== "hourly"
              ? select("Time", time, setTime, TIME_OPTIONS)
              : null}
            {frequency === "weekly"
              ? select("Day of week", dayOfWeek, setDayOfWeek, DAYS_OF_WEEK)
              : null}
            {frequency === "monthly"
              ? select("Day of month", dayOfMonth, setDayOfMonth, DAYS_OF_MONTH)
              : null}
          </div>
        ) : (
          <InputText
            ariaLabel="Cron expression"
            height="h-9"
            inputClassName="font-mono text-sm"
            value={advancedCron}
            onChange={setAdvancedCron}
            placeholder="Cron, e.g. 0 7 * * 1-5"
          />
        )}
        {scheduleOn ? (
          <InputText
            ariaLabel="Task prompt for the scheduled run"
            height="h-9"
            inputClassName="text-sm"
            value={schedulePrompt}
            onChange={setSchedulePrompt}
            placeholder="Task prompt for the scheduled run"
          />
        ) : null}
        <div>
          <Button3
            size="sm"
            title={advanced ? "Use simple schedule" : "Advanced (cron)"}
            onClick={() => setAdvanced((v) => !v)}
          />
        </div>
      </Field>
      <Field
        label="Runs on events"
        hint="It runs automatically when one of these fires."
        testId="bot-events"
      >
        <Rows
          items={subscriptions.map((s) => ({ ...s, key: s.eventType }))}
          empty="It doesn't run on any events yet."
          render={(sub) => {
            const { label, missing, kind } = describeSubscription(
              sub,
              eventCatalog,
              botCatalog,
            );
            const notes = [
              sub.note ? `Then: ${sub.note}` : null,
              !isHandOnSub(sub) || sub.when
                ? `→ ${actionText(sub, "this bot")}${sub.when ? ` · only when ${sub.when}` : ""}`
                : null,
            ].filter(Boolean);
            return (
              <ListRow
                size="lg"
                className="rounded-none pr-4"
                chosen
                title={
                  <>
                    {bold(label)}
                    {missing ? (
                      <span className={`font-normal ${t.muted}`}>
                        {` (${kind === "bot" ? "bot" : "widget"} missing)`}
                      </span>
                    ) : null}
                  </>
                }
                control={
                  <ButtonIcon3
                    icon="xmark"
                    ariaLabel={`Remove ${label}`}
                    className="mr-2"
                    onClick={() => removeSubscription(sub.eventType)}
                  />
                }
                expanded={false}
                details={null}
                meta={
                  notes.length ? (
                    <span
                      className={`text-sm ${t.muted}`}
                      data-testid="trigger-action"
                    >
                      {notes.join(" · ")}
                    </span>
                  ) : null
                }
              />
            );
          }}
        />
        {triggerOptions.length ? (
          <div className="flex items-center gap-2">
            <SelectInput
              className="flex-1"
              padding={SELECT_PAD}
              ariaLabel="Runs when…"
              value={pickTrigger}
              onChange={setPickTrigger}
              placeholder="Choose what triggers this bot…"
              options={triggerOptions.map((o) => ({
                value: o.value,
                label: o.label,
                group: o.group,
              }))}
            />
            <Button2
              title="Add trigger"
              size="sm"
              onClick={addSubscription}
              disabled={!pickedTrigger}
            />
          </div>
        ) : (
          <span className={`text-sm ${t.muted}`}>
            {team
              ? "Nothing can trigger this bot yet. Add a widget that publishes events to this dashboard, or another bot to its team."
              : "Nothing can trigger this bot yet. Add a widget that publishes events to a dashboard, or create another bot."}
          </span>
        )}
        {triggerAdded && dirty ? (
          <span className={`text-sm ${t.muted}`}>
            Save to keep this trigger.
          </span>
        ) : null}
      </Field>
      {subscriptions.length
        ? select(
            "While it's paused",
            whilePaused,
            setWhilePaused,
            WHILE_PAUSED_OPTIONS,
          )
        : null}
      {sendsShown(form) ? <SendsField form={form} /> : null}
    </>
  );
};

/** A saved team bot that isn't its lead hands its work on. */
const sendsShown = ({ bot }) =>
  !!bot &&
  !!bot.id &&
  bot.role !== "lead" &&
  bot.system !== "dash-team" &&
  bot.workspaceId != null;

const WHAT_OPTIONS = [
  { value: "answer", label: "Its whole answer" },
  { value: "summary", label: "Only the summary" },
];

/** Where its work goes next (staged: the footer's Save sends it). */
function SendsField({ form }) {
  const t = useDashTokens();
  const { name, extras } = form;
  const s = extras.sends;
  const who = name.trim() || "it";
  return (
    <Field
      label="Then sends its work to"
      hint={
        s.hasChecks
          ? `When ${who}'s checks pass, its work goes to these bots. They run on its Completed event, the same arrows as on the team Diagram.`
          : `When ${who} finishes, its work goes to these bots. They run on its Completed event, the same arrows as on the team Diagram.`
      }
      testId="sends-work-to"
    >
      <Rows
        items={s.targets}
        empty={`Nowhere yet: ${who}'s work stays with it.`}
        render={(x) => (
          <ListRow
            size="lg"
            className="rounded-none pr-4"
            chosen
            title={bold(x.name)}
            control={
              <ButtonIcon3
                icon="xmark"
                ariaLabel={`Stop sending to ${x.name}`}
                className="mr-2"
                onClick={() => s.remove(x)}
              />
            }
          />
        )}
      />
      {s.choices.length ? (
        <div className="w-72">
          <SelectInput
            padding={SELECT_PAD}
            ariaLabel="Send to another bot"
            placeholder="+ Send to another bot"
            value=""
            options={s.choices.map((c) => ({ value: c.key, label: c.name }))}
            onChange={(key) => key && s.add(key)}
          />
        </div>
      ) : null}
      {s.hasChecks ? (
        <div className="flex items-center gap-3">
          <span className={`text-sm ${t.muted}`}>What it sends</span>
          <SegmentedControl
            size="compact"
            ariaLabel="What it sends"
            value={s.handsOn}
            onChange={s.setHandsOn}
            options={WHAT_OPTIONS}
          />
        </div>
      ) : null}
    </Field>
  );
}

// The ⓘ beside "Wait for approvals up to" (John, 2026-12-20).
export const WAIT_HELP =
  "For tasks given over MCP: when a bot asks you to approve something, it waits this long for an answer. Then its run stops and the task ends as failed.";

const WAIT_OPTIONS = [1, 4, 12, 24].map((h) => ({
  value: String(h),
  label: `${h} h`,
}));

/**
 * A team's tasks via MCP (staged: the page footer's Save sets them). On
 * Dashboard settings › Team (John, 2026-12-17, DASH-338).
 */
export function TeamTasksField({ tasks }) {
  const t = useDashTokens();
  const v = tasks.value;
  const row = (key, label, hint, risk, locked = false) => (
    <ListRow
      size="lg"
      className="rounded-none pr-4"
      title={
        <span className="flex flex-col">
          <RiskLabel level={risk}>{bold(label)}</RiskLabel>
          <span className={`text-sm font-normal ${t.muted}`}>{hint}</span>
        </span>
      }
      control={
        <Switch
          size="xs"
          ariaLabel={label}
          checked={!!v[key]}
          disabled={locked}
          onChange={(on) => tasks.set(key, !!on)}
        />
      }
    />
  );
  const items = [
    {
      key: "takes",
      node: row(
        "takes",
        "Takes tasks via MCP",
        tasks.allTeams
          ? "It's on for all teams: change that in Settings › MCP Server. Its bots still ask you before they change anything."
          : v.takes
            ? "Apps and agents connected to Dash's MCP server can give this team tasks. Its bots still ask you before they change anything."
            : "Off: apps and agents connected to Dash's MCP server can't see this team or give it tasks.",
        "careful",
        !!tasks.allTeams,
      ),
    },
    ...(v.takes
      ? [
          {
            key: "asks",
            node: row(
              "asks",
              "Ask for a passphrase first",
              v.asks
                ? "A task waits until the app gives your passphrase from Settings › MCP Server."
                : "Off: a task starts as soon as an app gives it.",
              v.asks ? "safe" : "careful",
            ),
          },
          {
            key: "wait",
            node: (
              <ListRow
                size="lg"
                className="rounded-none pr-4"
                title={
                  <span className="flex flex-row items-center gap-1.5">
                    {bold("Wait for approvals up to")}
                    <HelpTip title="Wait for approvals up to">
                      {WAIT_HELP}
                    </HelpTip>
                  </span>
                }
                control={
                  <SegmentedControl
                    size="compact"
                    ariaLabel="Wait for approvals up to"
                    value={v.wait}
                    onChange={(w) => tasks.set("wait", w)}
                    options={WAIT_OPTIONS}
                  />
                }
              />
            ),
          },
        ]
      : []),
  ];
  return (
    <Field label="Team tasks" testId="mcp-task-settings">
      <Rows items={items} render={(x) => x.node} empty="" />
      {v.takes && v.asks && !tasks.passphraseSet ? (
        <span className={`text-sm ${t.muted}`} role="alert">
          No passphrase is set yet, so this team&apos;s tasks can&apos;t start.
          Set it in Settings › MCP Server.
        </span>
      ) : null}
    </Field>
  );
}

/**
 * Results it reports (John, 2026-12-17, DASH-338: its own page under The
 * bot, every bot): the lists it reports to its dashboard (`bot.publishes`),
 * which Wiring and widgets' Shows read.
 */
export const ResultsPage = ({ form }) => <ResultsField form={form} />;

const ResultsField = ({ form }) => {
  const t = useDashTokens();
  const {
    publishes,
    relabelResult,
    removeResult,
    newResultLabel,
    setNewResultLabel,
    newResultDescription,
    setNewResultDescription,
    addResult,
  } = form;
  return (
    <>
      <Field
        label="Results it reports"
        hint="Lists it reports to its dashboard. Widgets show them (Wiring), and other bots can run when one arrives."
      >
        <Rows
          testId="bot-results"
          items={publishes.map((p) => ({ ...p, key: p.name }))}
          empty="It doesn't report any results yet."
          render={(p) => (
            <div className="flex items-center gap-2 px-3 py-2">
              <InputText
                className="flex-1"
                height="h-9"
                inputClassName="text-sm"
                ariaLabel={`Label of ${p.name}`}
                value={p.label || ""}
                onChange={(v) => relabelResult(p.name, v)}
                placeholder={p.name}
              />
              <span className={`font-mono text-sm ${t.muted}`}>{p.name}</span>
              <ButtonIcon3
                icon="xmark"
                ariaLabel={`Remove result ${p.label || p.name}`}
                onClick={() => removeResult(p.name)}
              />
            </div>
          )}
        />
      </Field>
      <Field label="Add a result">
        <div className="grid grid-cols-2 gap-3">
          <InputText
            height="h-9"
            inputClassName="text-sm"
            ariaLabel="Result"
            value={newResultLabel}
            onChange={setNewResultLabel}
            placeholder="Result, e.g. Important emails"
          />
          <InputText
            height="h-9"
            inputClassName="text-sm"
            ariaLabel="What it holds"
            value={newResultDescription}
            onChange={setNewResultDescription}
            placeholder="What it holds (optional)"
          />
        </div>
        <div>
          <Button2
            title="Add result"
            size="sm"
            onClick={addResult}
            disabled={!newResultLabel.trim()}
          />
        </div>
      </Field>
    </>
  );
};

/** Its setup, teardown and always steps (DASH-221). */
export const StepsPage = ({ form }) => {
  const { stepTexts, setStepTexts, stepLists } = form;
  return (
    <BotStepsSection
      texts={stepTexts}
      onChange={(id, v) => setStepTexts((x) => ({ ...x, [id]: v }))}
      error={stepLists.error}
    />
  );
};

/** The settings it declares and their values (DASH-136). */
export const JobPage = ({ form }) => {
  const {
    name,
    ownSettings,
    settingValues,
    setOwnSettings,
    setSettingValues,
    team,
    saving,
  } = form;
  return (
    <BotOwnSettings
      botName={name.trim()}
      settings={ownSettings}
      values={settingValues}
      workspaceId={team || null}
      disabled={saving}
      showLabel={false}
      onChange={({ settings: next, values: nextValues }) => {
        setOwnSettings(next);
        setSettingValues(nextValues);
      }}
    />
  );
};
