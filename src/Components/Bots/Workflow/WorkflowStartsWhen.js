import React, { useEffect, useMemo, useState } from "react";
import {
  Button2,
  ButtonIcon3,
  Caption,
  InputText,
  SectionLabel,
  SelectInput,
  StatusBadge,
  SubHeading3,
} from "@trops/dash-react";
import { checksOn } from "../../../utils/dashboardBrief";
import { ComponentManager } from "../../../ComponentManager";
import {
  buildWidgetEventCatalog,
  widgetSubscription,
  botSubscription,
} from "../../Settings/details/eventCatalog";
import { botRefOf } from "../teamDiagram";
import { diagramWidgets } from "../widgetDiagram";
import {
  DAY_LETTERS,
  DAY_NAMES,
  DEFAULT_TIME,
  WEEKDAYS,
  cronFor,
  daysText,
  entryTriggers,
  lineBots,
  parseCron,
  scheduleOf,
  storedFirst,
  withSchedule,
} from "./workflowModel";
import { DetailHead, Field, ServiceCard, TriggerRow } from "./WorkflowParts";
import { EndMessage } from "./EndMessage";

/**
 * Other dashboards' workflows, for "After another workflow finishes": each
 * one's last bot (its finishing is the workflow finishing), named by its
 * dashboard. `{ value: botId, label, bot }`.
 */
export function useOtherFlows(allBots, workspaces, workspaceId) {
  return useMemo(() => {
    const byWs = new Map();
    for (const b of allBots || []) {
      if (!b || b.workspaceId == null) continue;
      const k = String(b.workspaceId);
      if (k === String(workspaceId)) continue;
      if (!byWs.has(k)) byWs.set(k, []);
      byWs.get(k).push(b);
    }
    const out = [];
    for (const [k, list] of byWs) {
      const ws = (workspaces || []).find((w) => w && String(w.id) === k);
      const l = lineBots(list, storedFirst(ws));
      const last = l[l.length - 1];
      if (!last || last.role === "lead") continue;
      out.push({ value: last.id, label: ws ? ws.name : last.name, bot: last });
    }
    return out;
  }, [allBots, workspaces, workspaceId]);
}

const TIME_RE = /^\d{1,2}:\d{2}$/;

/**
 * "What starts a job" (the board's Starts when card, DASH-307): Queue jobs
 * (the team's one job at a time), then the Dash triggers — by hand or by
 * asking the lead (on unless turned off, DASH-321), the first bot's schedule (days and time), a
 * widget event on this dashboard, another dashboard's workflow finishing.
 * Each change is saved on the first bot right away.
 *
 * Jira and GitHub triggers aren't here: Dash doesn't listen to provider
 * events yet (DASH-307 can't-do list).
 */
export function StartsWhen({
  workspace,
  entry,
  teamIds,
  queue,
  byHand = true,
  onByHand = null,
  otherFlows,
  onQueue,
  saveAll,
  latest,
}) {
  const sched = scheduleOf(entry);
  const parsed = sched ? parseCron(sched.cron) : null;
  const [days, setDays] = useState(parsed ? parsed.days : WEEKDAYS);
  const [time, setTime] = useState(parsed ? parsed.time : DEFAULT_TIME);
  const [schedOn, setSchedOn] = useState(!!sched);
  const savedCron = sched ? sched.cron : null;
  useEffect(() => {
    const p = savedCron ? parseCron(savedCron) : null;
    if (p) {
      setDays(p.days);
      setTime(p.time);
    }
    if (savedCron) setSchedOn(true);
  }, [savedCron]);
  const saveSchedule = async (on, d, tm) => {
    if (!entry) return;
    if (on && !TIME_RE.test(tm)) return;
    // No day picked: nothing to run on, so no schedule is kept.
    const cron = on ? cronFor(d, tm) : null;
    await saveAll([withSchedule(await latest(entry.id), cron)]);
  };
  const flipSchedule = (on) => {
    setSchedOn(on);
    saveSchedule(on, days, time);
  };
  const flipDay = (i) => {
    const d = days.slice();
    d[i] = d[i] ? 0 : 1;
    setDays(d);
    saveSchedule(true, d, time);
  };
  const setTimeTo = (tm) => {
    setTime(tm);
    if (TIME_RE.test(tm)) saveSchedule(true, days, tm);
  };

  // Events the dashboard's widgets publish ("An event is published").
  const widgetEvents = useMemo(() => {
    if (!workspace) return [];
    const cat = buildWidgetEventCatalog([workspace], (c) =>
      ComponentManager.config(c),
    );
    const out = [];
    for (const ws of cat) {
      for (const w of ws.widgets) {
        for (const ev of w.events) {
          const sub = widgetSubscription(ws, w, ev);
          out.push({ value: sub.eventType, label: `${w.label} › ${ev}`, sub });
        }
      }
    }
    return out;
  }, [workspace]);

  const triggers = entryTriggers(entry, teamIds);
  const eventTrig = triggers.find((x) => x.kind === "event") || null;
  const afterTrigs = triggers.filter((x) => x.kind === "after");
  const afterBotId = afterTrigs.length ? afterTrigs[0].botId : null;
  const afterAlways = afterTrigs.some((x) => x.event === "failed");

  const setEntrySubs = async (keep, add) => {
    if (!entry) return;
    const cur = await latest(entry.id);
    const subs = (cur.subscriptions || []).filter(keep);
    await saveAll([{ id: entry.id, subscriptions: [...subs, ...add] }]);
  };
  const isTrig = (kind) => (s) =>
    triggers.some((x) => x.kind === kind && x.sub.eventType === s.eventType);
  const setEvent = (value) => {
    const ev = widgetEvents.find((e) => e.value === value);
    return setEntrySubs((s) => !isTrig("event")(s), ev ? [ev.sub] : []);
  };
  const afterSubs = (botId, always) => {
    const f = otherFlows.find((o) => o.value === botId);
    if (!f) return [];
    const from = { botId: f.bot.id, ref: botRefOf(f.bot), name: f.label };
    const subs = [
      botSubscription(from, { event: "completed", label: "Completed" }),
    ];
    if (always)
      subs.push(botSubscription(from, { event: "failed", label: "Failed" }));
    return subs;
  };
  const setAfter = (botId, always) =>
    setEntrySubs(
      (s) => !isTrig("after")(s),
      botId ? afterSubs(botId, always) : [],
    );

  return (
    <>
      {/* The board's head: across the panel, its words under it. */}
      <div className="flex flex-col">
        <SectionLabel variant="sans" weight="regular" className="pt-1">
          Starts when
        </SectionLabel>
        <SubHeading3 as="h2" padding={false} title="What starts a job" />
        <Caption>
          The only place a job&apos;s start is set. Turn on any that should
          start one.
        </Caption>
      </div>
      {/* In its own box, so its switch lines up with the triggers'. */}
      <ServiceCard label="Queue">
        <TriggerRow first label="Queue jobs" on={queue} onFlip={onQueue} />
      </ServiceCard>
      <ServiceCard label="Triggers">
        {/* Run now, Test and the lead start jobs (DASH-321): off, the
            engine refuses them and only the schedule and triggers do. */}
        <TriggerRow
          first
          label="By hand, or by asking the lead"
          meta={byHand ? null : "Off: this workflow only runs on its schedule"}
          on={byHand}
          onFlip={onByHand || (() => {})}
          disabled={!onByHand}
        />
        <TriggerRow
          label="On a schedule"
          meta={schedOn ? `${daysText(days)} at ${time}` : null}
          on={schedOn}
          onFlip={flipSchedule}
          disabled={!entry}
        >
          {/* The board's spacing: 12 between the rows, 8 between the days. */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {DAY_LETTERS.map((d, i) => (
                <ButtonIcon3
                  key={i}
                  text={d}
                  ariaLabel={DAY_NAMES[i]}
                  ariaPressed={!!days[i]}
                  shape="square"
                  onClick={() => flipDay(i)}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Caption>at</Caption>
              <InputText
                ariaLabel="Time"
                value={time}
                onChange={setTimeTo}
                className="w-20"
                height="h-8"
                padding="px-2.5"
                inputClassName="font-mono text-xs"
              />
              {/* The board's times: square chips, the set one pressed. */}
              {["07:00", "08:00", "09:00", "17:00"].map((x) => (
                <ButtonIcon3
                  key={x}
                  text={x}
                  ariaLabel={`At ${x}`}
                  ariaPressed={time === x}
                  shape="square"
                  onClick={() => setTimeTo(x)}
                />
              ))}
            </div>
          </div>
        </TriggerRow>
        <TriggerRow
          label="An event is published"
          on={!!eventTrig}
          disabled={!entry || !widgetEvents.length}
          onFlip={(on) =>
            setEvent(on && widgetEvents[0] ? widgetEvents[0].value : null)
          }
        >
          <SelectInput
            size="sm"
            ariaLabel="Event"
            value={eventTrig ? eventTrig.sub.eventType : ""}
            onChange={setEvent}
            options={widgetEvents.map((e) => ({
              value: e.value,
              label: e.label,
            }))}
          />
        </TriggerRow>
        <TriggerRow
          label="After another workflow finishes"
          on={!!afterBotId}
          disabled={!entry || !otherFlows.length}
          onFlip={(on) =>
            setAfter(on && otherFlows[0] ? otherFlows[0].value : null, false)
          }
        >
          <SelectInput
            size="sm"
            ariaLabel="Workflow to follow"
            className="flex-1"
            value={afterBotId || ""}
            onChange={(v) => setAfter(v, afterAlways)}
            options={otherFlows.map((o) => ({
              value: o.value,
              label: o.label,
            }))}
          />
          <SelectInput
            size="sm"
            ariaLabel="When"
            value={afterAlways ? "always" : "passed"}
            onChange={(v) => setAfter(afterBotId, v === "always")}
            options={[
              { value: "passed", label: "If it passed" },
              { value: "always", label: "Always" },
            ]}
          />
        </TriggerRow>
      </ServiceCard>
    </>
  );
}

/**
 * The dashboard's widgets that can show a bot's result: each listener
 * (event handler) a widget takes, as `{ value: "<itemId>|<handler>",
 * label, itemId, handlerName, widget }`.
 */
export function resultWidgets(workspace, bot = null) {
  const out = [];
  for (const w of diagramWidgets(workspace, (c) =>
    ComponentManager.config(c),
  )) {
    // Dash's Bot results widget set to show this bot: its result shows
    // there already (its own setting, no listener).
    if (bot && w.resultsBotId && w.resultsBotId === String(bot.id)) {
      out.push({
        value: `${w.itemId}|results`,
        label: w.label,
        itemId: w.itemId,
        handlerName: null,
        widget: w,
        shows: true,
      });
      continue;
    }
    for (const h of w.handlers) {
      out.push({
        value: `${w.itemId}|${h}`,
        label: w.handlers.length > 1 ? `${w.label} › ${h}` : w.label,
        itemId: w.itemId,
        handlerName: h,
        widget: w,
      });
    }
  }
  return out;
}

/** The widget/handler `bot`'s result (its "completed") goes to, or null. */
export function resultChoiceOf(workspace, bot) {
  if (!bot) return null;
  return (
    resultWidgets(workspace, bot).find(
      (o) =>
        o.shows ||
        o.widget.listens.some(
          (l) =>
            l.botId === String(bot.id) &&
            l.event === "completed" &&
            l.handlerName === o.handlerName,
        ),
    ) || null
  );
}

/** The name of the widget `bot`'s result shows in, or null. */
export function resultWidgetOf(workspace, bot) {
  const o = resultChoiceOf(workspace, bot);
  return o ? o.widget.label : null;
}

const ADD_WIDGET = "+";

/** Whether the dashboard has the team's Bot activity widget. */
export function hasActivity(workspace) {
  const pages = (workspace && workspace.pages) || [];
  const layouts = [
    ...((workspace && workspace.layout) || []),
    ...pages.flatMap((p) => p.layout || []),
  ];
  return layouts.some(
    (c) => c && /BotActivity$/.test(String(c.component || "")),
  );
}

/**
 * "When it ends" (the board's card for the end row): how you're told, and
 * where the result shows — **Show the result in** lists this dashboard's
 * widgets that take a bot's result; picking one wires the last bot's
 * result to it, the same listener Dashboard settings › Wiring writes (C8:
 * it replaces the old diagram's drag). The team's Bot activity widget is
 * added in one click when the dashboard doesn't have it. Then the
 * dashboard brief's done checks with "Change in the brief" (DASH-316).
 * **Send me a message** is the workflow's own (EndMessage, TEAM-018 AC33).
 * Clean up isn't here: the engine doesn't have it yet (DASH-307).
 */
export function WhenItEnds({
  workspace,
  lastBot = null,
  message = null,
  onMessage,
  onOpenNotifications = null,
  onAddActivity,
  onAddResults = null,
  onOpenBrief = null,
}) {
  const has = useMemo(() => hasActivity(workspace), [workspace]);
  const [note, setNote] = useState(null);
  const doneChecks = checksOn(workspace && workspace.brief);
  const choices = useMemo(
    () => resultWidgets(workspace, lastBot),
    [workspace, lastBot],
  );
  const current = useMemo(
    () => resultChoiceOf(workspace, lastBot),
    [workspace, lastBot],
  );
  // The same wire as Dashboard settings › Wiring (DashboardStage writes it).
  const showIn = async (value) => {
    if (value === ADD_WIDGET) {
      const r = await onAddResults();
      setNote((r && r.error) || "Added to this dashboard.");
      return;
    }
    const o = choices.find((x) => x.value === value);
    // A Bot results widget showing this bot already shows its result.
    if (!o || o.shows || !lastBot || !workspace) return;
    window.dispatchEvent(
      new CustomEvent("dash:wire-bot-to-widget", {
        detail: {
          workspaceId: workspace.id,
          itemId: o.itemId,
          botId: lastBot.id,
          ref: botRefOf(lastBot),
          event: "completed",
          handlerName: o.handlerName,
          botName: lastBot.name || "",
        },
      }),
    );
  };
  const add = async () => {
    const r = await onAddActivity();
    if (r) setNote(r.error || "Added to this dashboard.");
  };
  return (
    <>
      <DetailHead
        kicker="When it ends"
        title="After the last step, pass or fail"
      />
      <Field label="Tell me how it went">
        <EndMessage
          message={message}
          onChange={onMessage}
          onOpenNotifications={onOpenNotifications}
        />
      </Field>
      <Field label="Show the result in">
        <SelectInput
          size="sm"
          ariaLabel="Show the result in"
          value={current ? current.value : ""}
          placeholder={
            !lastBot
              ? "Add a step first"
              : choices.length || onAddResults
                ? "Pick a widget"
                : "No widget here takes a bot's result"
          }
          onChange={showIn}
          disabled={!lastBot || !(choices.length || onAddResults)}
          options={[
            ...choices.map((o) => ({ value: o.value, label: o.label })),
            ...(onAddResults
              ? [{ value: ADD_WIDGET, label: "+ Add a Bot results widget" }]
              : []),
          ]}
        />
        {/* Its result already shows in a widget: nothing to add (the
            board, DASH-337). */}
        {current && !note ? null : has || note ? (
          <Caption>{note || "It's on this dashboard."}</Caption>
        ) : (
          <div className="flex items-center gap-2">
            <Caption>
              The Bot activity widget isn&apos;t on this dashboard yet.
            </Caption>
            <Button2 title="Add it here" size="sm" onClick={add} />
          </div>
        )}
      </Field>
      {/* The board's order: how you're told, where it shows, then the
          brief's done checks (DASH-337). */}
      {onOpenBrief ? (
        <Field label="Done when these pass">
          <Caption>
            Set in the dashboard brief. Every bot reads them with the brief.
          </Caption>
          {doneChecks.length ? (
            <div className="flex flex-wrap gap-2" data-testid="workflow-done">
              {doneChecks.map((c) => (
                <StatusBadge
                  dot={false}
                  key={c.id}
                  state="success"
                  label={c.label}
                />
              ))}
            </div>
          ) : null}
          <div>
            <Button2
              title="Change in the brief"
              size="sm"
              onClick={onOpenBrief}
            />
          </div>
        </Field>
      ) : null}
    </>
  );
}
