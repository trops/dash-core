import React, { useEffect, useMemo, useState } from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Caption,
  InputText,
  ListRow,
  SectionLabel,
  SelectInput,
  StatusBadge,
  SubHeading3,
  Switch,
} from "@trops/dash-react";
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
  EVERY_MAX,
  WEEKDAYS,
  cronEvery,
  cronFor,
  daysText,
  entryTriggers,
  everyOk,
  isCron,
  lineBots,
  parseSchedule,
  scheduleOf,
  scheduleText,
  storedFirst,
  withSchedule,
  triggerLine,
} from "./workflowModel";
import { DetailHead, Field, ServiceCard, TriggerRow } from "./WorkflowParts";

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

/**
 * A widget's own words for its event (its config's `eventSays`, by event):
 * "you press Start on a ticket". Null without any.
 */
export function eventWords(sub) {
  const src = (sub && sub.source) || {};
  const config = (src.ref && ComponentManager.config(src.ref)) || {};
  return (config.eventSays && config.eventSays[src.event]) || null;
}

/** The line's start row: what starts a job, in words (AC37). */
export const startRow = (about) => ({
  title: triggerLine({ ...about, says: eventWords }),
  meta: "Click to change what starts it.",
});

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
  const savedCron = sched ? sched.cron : null;
  const parsed = savedCron ? parseSchedule(savedCron) : null;
  const [days, setDays] = useState(parsed ? parsed.days : WEEKDAYS);
  const [time, setTime] = useState(
    parsed && parsed.kind === "days" ? parsed.time : DEFAULT_TIME,
  );
  // Repeat (DASH-67): "time" (days at a time) or "every" (every N
  // minutes or hours on the days), like a widget's Interval schedule. A
  // new schedule starts as every 10 minutes on weekdays.
  const [mode, setMode] = useState(
    parsed && parsed.kind === "days" ? "time" : "every",
  );
  const [every, setEvery] = useState(
    parsed && parsed.kind === "every" ? String(parsed.n) : "10",
  );
  const [unit, setUnit] = useState(
    parsed && parsed.kind === "every" ? parsed.unit : "minutes",
  );
  // A cron the board can't show opens under Advanced, as it is.
  const [advanced, setAdvanced] = useState(!!savedCron && !parsed);
  const [cronText, setCronText] = useState(savedCron || "");
  const [schedOn, setSchedOn] = useState(!!sched);
  useEffect(() => {
    if (!savedCron) return;
    const p = parseSchedule(savedCron);
    if (p) {
      setDays(p.days);
      setMode(p.kind === "every" ? "every" : "time");
      if (p.kind === "days") setTime(p.time);
      else {
        setEvery(String(p.n));
        setUnit(p.unit);
      }
    } else setAdvanced(true);
    setCronText(savedCron);
    setSchedOn(true);
  }, [savedCron]);
  // The cron the controls make; null when they make none (no day picked,
  // a time or number that isn't one).
  const cronOf = (s) => {
    if (s.advanced) return isCron(s.cronText) ? s.cronText.trim() : null;
    if (s.mode === "every") return cronEvery(s.every, s.unit, s.days);
    return TIME_RE.test(s.time) ? cronFor(s.days, s.time) : null;
  };
  const now = { mode, days, time, every, unit, advanced, cronText };
  const saveSchedule = async (on, change = {}) => {
    if (!entry) return;
    const s = { ...now, ...change };
    const cron = on ? cronOf(s) : null;
    if (on && !cron) {
      // No day picked: nothing to run on, so no schedule is kept. Anything
      // else unfinished (a time, a number, a cron being typed) leaves the
      // saved one as it is.
      const noDay = !s.advanced && !s.days.some(Boolean);
      if (!noDay) return;
    }
    if (on && cron === savedCron) return;
    await saveAll([withSchedule(await latest(entry.id), cron)]);
  };
  const flipSchedule = (on) => {
    setSchedOn(on);
    saveSchedule(on);
  };
  // Pressing the row's words flips it too, like its switch: the words are
  // the row's own button (ListRow's onClick), so a press by its words
  // finds something to press.
  const pressScheduleWords = () => {
    if (entry) flipSchedule(!schedOn);
  };
  const flipDay = (i) => {
    const d = days.slice();
    d[i] = d[i] ? 0 : 1;
    setDays(d);
    saveSchedule(true, { days: d });
  };
  const setTimeTo = (tm) => {
    setTime(tm);
    saveSchedule(true, { time: tm });
  };
  const setModeTo = (m) => {
    setMode(m);
    saveSchedule(true, { mode: m });
  };
  const setEveryTo = (n) => {
    setEvery(n);
    saveSchedule(true, { every: n });
  };
  const setUnitTo = (u) => {
    setUnit(u);
    saveSchedule(true, { unit: u });
  };
  const setCronTo = (c) => {
    setCronText(c);
    saveSchedule(true, { cronText: c });
  };
  const draft = cronOf(now);
  const schedMeta = savedCron
    ? scheduleText(savedCron)
    : draft
      ? scheduleText(draft)
      : daysText(days);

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
        {/* TriggerRow's look, with the words as the row's button. */}
        <div
          className="min-w-0"
          style={{ borderTop: "1px solid var(--hairline)" }}
        >
          <ListRow
            flush
            className="rounded-none py-1"
            title={<span className="text-xs font-normal">On a schedule</span>}
            meta={schedOn ? schedMeta : null}
            onClick={pressScheduleWords}
            control={
              <Switch
                size="sm"
                checked={schedOn}
                disabled={!entry}
                onChange={entry ? flipSchedule : () => {}}
                ariaLabel={
                  schedOn ? `On a schedule ${schedMeta}` : "On a schedule"
                }
              />
            }
          />
          {schedOn ? (
            <div className="flex flex-wrap items-center gap-2 min-w-0 pb-3">
              {/* The board's spacing: 12 between the rows, 8 between the days. */}
              <div className="flex flex-col gap-3">
                {advanced ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Caption className="w-14">Cron</Caption>
                    <InputText
                      ariaLabel="Cron"
                      value={cronText}
                      onChange={setCronTo}
                      placeholder="*/10 * * * *"
                      className="w-40"
                      height="h-8"
                      padding="px-2.5"
                      inputClassName="font-mono text-xs"
                    />
                    {cronText && !isCron(cronText) ? (
                      <Caption>Five fields, like */10 * * * 1-5</Caption>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Caption className="w-14">Repeat</Caption>
                      <SelectInput
                        size="sm"
                        ariaLabel="Repeat"
                        value={mode}
                        onChange={setModeTo}
                        options={[
                          { value: "time", label: "At a time" },
                          {
                            value: "every",
                            label: "Every few minutes or hours",
                          },
                        ]}
                      />
                    </div>
                    {mode === "every" ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Caption className="w-14">Every</Caption>
                        <InputText
                          ariaLabel="Every"
                          value={every}
                          onChange={setEveryTo}
                          inputMode="numeric"
                          className="w-16"
                          height="h-8"
                          padding="px-2.5"
                          inputClassName="font-mono text-xs"
                        />
                        <SelectInput
                          size="sm"
                          ariaLabel="Unit"
                          value={unit}
                          onChange={setUnitTo}
                          options={[
                            { value: "minutes", label: "Minutes" },
                            { value: "hours", label: "Hours" },
                          ]}
                        />
                        {everyOk(every, unit) ? null : (
                          <Caption>1 to {EVERY_MAX[unit]}</Caption>
                        )}
                      </div>
                    ) : null}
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
                    {mode === "time" ? (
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
                    ) : null}
                  </>
                )}
                {/* Cron stays under Advanced (DASH-67). */}
                <div>
                  <Button3
                    title={
                      advanced ? "Use the simple schedule" : "Advanced: cron ›"
                    }
                    size="xs"
                    onClick={() => setAdvanced((a) => !a)}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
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
