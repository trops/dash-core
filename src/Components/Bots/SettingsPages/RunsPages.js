import React from "react";
import {
  Button2,
  ButtonIcon3,
  Card,
  Field,
  HelpTip,
  InputText,
  ListRow,
  SegmentedControl,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import { BotStepsSection } from "../BotStepsSection";
import { BotOwnSettings } from "../BotSettings";
import { MCP_BOTS_TITLE, mcpBotsLine } from "../TeamMcpBots";
import { RiskLabel } from "../../Settings/risk";
import { bold } from "./parts";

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

// The ⓘ beside "Wait for approvals up to" (John, 2026-12-20).
export const WAIT_HELP =
  "For tasks given over MCP: when a bot asks you to approve something, it waits this long for an answer. Then its run stops and the task ends as failed.";

const WAIT_OPTIONS = [1, 4, 12, 24].map((h) => ({
  value: String(h),
  label: `${h} h`,
}));

/**
 * What apps connected over MCP may do with this team (staged: the page
 * footer's Save sets them). On Dashboard settings › Team (John, 2026-12-17,
 * DASH-338). This team only, never locked by "All teams" (DASH-373).
 */
export function TeamTasksField({ tasks }) {
  const t = useDashTokens();
  const v = tasks.value;
  const row = (key, label, hint, risk) => (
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
        v.takes
          ? "Apps and agents connected to Dash's MCP server can give this team tasks. Its bots still ask you before they change anything."
          : "Off: apps and agents connected to Dash's MCP server can't see this team or give it tasks.",
        v.takes ? "careful" : null,
      ),
    },
    {
      key: "bots",
      node: row(
        "bots",
        MCP_BOTS_TITLE,
        mcpBotsLine({ on: v.bots }).text,
        v.bots ? "careful" : null,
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
              v.asks ? null : "careful",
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
