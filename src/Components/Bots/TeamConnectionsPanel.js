import React, { useState } from "react";
import {
  AlertBanner,
  Button3,
  ButtonIcon,
  InputText,
  ResizeHandle,
  SectionLabel,
  SelectInput,
  TextArea,
  useResizableWidth,
} from "@trops/dash-react";
import { actionChoices, actionPatch, whenProblem } from "./triggerActionView";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { BotAvatar } from "./BotAvatar";
import { TONE, stepTone } from "./checksView";
import { checkCost } from "./teamFlow";
import { WhatItCanDo } from "./WhatItCanDo";
import { SelectedMarker } from "./TeamChartLegend";
import { BotRunControls } from "./BotRunControls";
import {
  BOT_PANEL_WIDTH_KEY,
  PANEL_DEFAULT_MAX,
  PANEL_MIN,
  maxBotPanelWidth,
  startBotPanelWidth,
} from "./botPanelWidth";

/**
 * TeamConnectionsPanel — the side panel of the team diagram for the
 * selected bot (DASH-139 screen 1b), in flow order: its name (the heading,
 * with the same "Selected" marker as its card) with the full
 * page (expand icon) and ✕ (the lead also gets Open conversation); Gets work
 * from; What it can do (DASH-126); Its checks with Edit checks; one box per
 * event it publishes (On Complete, On Failure, On Result · <name>) listing
 * the bots and widgets listening, each with ✕ and "+ Add a bot or widget…";
 * each bot's row says what it does (hand on, run fresh, pause, turn on,
 * notify), with its instructions and "only when", changed in place with
 * its pen (DASH-187); "Notify me" adds the bot's own row;
 * Tool events, collapsed; Helpers it uses. Under its name: Run now,
 * Turn on / Pause and Stop (BotRunControls, DASH-182).
 *
 * @param {object} bot
 * @param {object|null} connections  botConnections() (null for the lead)
 * @param {(event, value) => Promise} onAdd  value: "bot:<id>" | "widget:<key>"
 * @param {(event, listener) => Promise} onRemove
 * @param {boolean} canEdit  listeners can be added/removed now
 * @param {boolean} scroll  be its own scroll container (fills the height)
 * @param {number} room  the diagram's whole width (px, 0 until measured).
 *   Side by side (`scroll`), the panel has its own width (DASH-171): about
 *   a third of the window to start, then what the user drags its left edge
 *   to, remembered (botPanelWidth.js).
 */
export const TeamConnectionsPanel = ({
  bot,
  connections = null,
  canEdit = true,
  // Side by side with the diagram: as tall as the view, scrolling alone.
  scroll = false,
  room = 0,
  onClose,
  onOpenPage,
  onOpenConversation = null,
  onOpenChecks = null,
  // Its Settings tab: "What it can do"'s Edit (DASH-126).
  onOpenSettings = null,
  onAdd,
  onRemove,
  // (event, listener, { action, note, when }) => Promise (DASH-187).
  onEdit = null,
  children = null,
}) => {
  const { muted, strong, hairline, fieldBg } = useConfigTokens();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // The row whose action is being changed: { key, action, note, when }.
  const [editing, setEditing] = useState(null);
  const { width, handleProps } = useResizableWidth({
    defaultWidth: startBotPanelWidth(
      typeof window !== "undefined" ? window.innerWidth : 0,
      room,
    ),
    min: PANEL_MIN,
    max: maxBotPanelWidth(room),
    edge: "left",
    storageKey: BOT_PANEL_WIDTH_KEY,
  });
  if (!bot) return null;
  const isLead = bot.role === "lead";
  const steps = (bot.checks && bot.checks.steps) || [];

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(
        err && err.refused
          ? err.message
          : `Couldn't save: ${(err && err.message) || String(err)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const rowCls = `flex flex-row items-center gap-2 rounded-lg border px-3 py-2 text-sm ${hairline} ${fieldBg}`;
  // A bot's row (DASH-187): what it does, its instructions and "only
  // when", editable in place.
  const botRow = (box, t) => {
    const open = editing && editing.key === `${box.event}|${t.key}`;
    const canChange = canEdit && !!onEdit;
    return (
      <div
        key={t.key}
        className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm ${hairline} ${fieldBg}`}
        data-testid={`listener-${t.key}`}
      >
        <div className="flex flex-row items-center gap-2">
          <BotAvatar bot={{ id: t.id, name: t.name }} />
          <span className="flex-1 min-w-0 flex flex-col">
            <span className={`truncate ${strong}`}>
              {t.self ? "This bot" : t.name}
            </span>
            <span
              className={`text-xs truncate ${muted}`}
              data-testid={`listener-action-${t.key}`}
            >
              {`→ ${t.actionLine || "hand on"}${t.when ? ` · only when ${t.when}` : ""}`}
            </span>
          </span>
          {t.main ? (
            <span className={`text-xs ${muted}`}>main path</span>
          ) : null}
          {canChange ? (
            <ButtonIcon
              icon="pen"
              size="xs"
              ariaLabel={`Change what ${t.self ? "this bot" : t.name} does`}
              disabled={busy}
              onClick={() =>
                setEditing(
                  open
                    ? null
                    : {
                        key: `${box.event}|${t.key}`,
                        action: t.action || "handOn",
                        note: t.note || "",
                        when: t.when || "",
                      },
                )
              }
            />
          ) : null}
          {canEdit && onRemove ? (
            <ButtonIcon
              icon="xmark"
              size="xs"
              ariaLabel={`Remove ${t.name}`}
              disabled={busy}
              onClick={() => run(() => onRemove(box.event, t))}
            />
          ) : null}
        </div>
        {t.note && !open ? (
          <span
            className={`text-xs ${muted}`}
            data-testid={`listener-note-${t.key}`}
          >
            {`Instructions: ${t.note}`}
          </span>
        ) : null}
        {open ? (
          <div
            className="flex flex-col gap-2"
            data-testid={`listener-edit-${t.key}`}
          >
            <SelectInput
              value={editing.action}
              ariaLabel="What it does"
              options={actionChoices({ self: t.self })}
              onChange={(v) => setEditing({ ...editing, action: v })}
            />
            <TextArea
              label="Instructions (optional)"
              value={editing.note}
              rows={2}
              placeholder="e.g. Take the next ticket"
              onChange={(v) => setEditing({ ...editing, note: v })}
            />
            <InputText
              label="Only when (optional)"
              value={editing.when}
              placeholder="e.g. outcome = pr-open"
              onChange={(v) => setEditing({ ...editing, when: v })}
            />
            {whenProblem(editing.when) ? (
              <AlertBanner
                variant="danger"
                size="compact"
                message={whenProblem(editing.when)}
              />
            ) : null}
            <div className="flex flex-row flex-wrap gap-2">
              <Button3
                title="Save"
                size="sm"
                disabled={busy || !!whenProblem(editing.when)}
                onClick={() =>
                  run(async () => {
                    await onEdit(box.event, t, actionPatch(editing));
                    setEditing(null);
                  })
                }
              />
              <Button3
                title="Cancel"
                size="sm"
                disabled={busy}
                onClick={() => setEditing(null)}
              />
            </div>
          </div>
        ) : null}
      </div>
    );
  };
  const listenerRow = (box, t) =>
    t.type === "bot" ? botRow(box, t) : widgetRow(box, t);
  const widgetRow = (box, t) => (
    <div key={t.key} className={rowCls} data-testid={`listener-${t.key}`}>
      {t.type === "bot" ? (
        <BotAvatar bot={{ id: t.id, name: t.name }} />
      ) : (
        <span
          aria-hidden="true"
          className={`h-6 w-6 rounded flex items-center justify-center flex-shrink-0 border ${hairline} ${muted}`}
        >
          ▦
        </span>
      )}
      <span className={`flex-1 min-w-0 truncate ${strong}`}>{t.name}</span>
      {t.main ? (
        <span className={`text-xs ${muted}`}>main path</span>
      ) : t.type === "widget" ? (
        <span className={`text-xs ${muted}`}>widget</span>
      ) : null}
      {canEdit && onRemove ? (
        <ButtonIcon
          icon="xmark"
          size="xs"
          ariaLabel={`Remove ${t.name}`}
          disabled={busy}
          onClick={() => run(() => onRemove(box.event, t))}
        />
      ) : null}
    </div>
  );
  const eventBox = (box, { heading = true } = {}) => (
    <div
      key={box.event}
      className="flex flex-col gap-1.5"
      data-testid={`event-box-${box.event}`}
    >
      {heading ? (
        <span
          className={`text-xs font-semibold uppercase tracking-wide ${
            box.event === "failed" ? "text-red-300" : muted
          }`}
        >
          {box.title}
        </span>
      ) : null}
      <div
        className={`flex flex-col gap-1.5 rounded-xl border p-2 ${hairline}`}
      >
        {box.listeners.length ? (
          box.listeners.map((t) => listenerRow(box, t))
        ) : (
          <span className={`text-xs px-1 ${muted}`}>Nothing listens yet.</span>
        )}
        {canEdit && onAdd && box.addChoices.length ? (
          <SelectInput
            value=""
            ariaLabel={`Add a bot or widget — ${box.title}`}
            placeholder="+ Add a bot or widget…"
            options={[
              { value: "", label: "+ Add a bot or widget…" },
              ...box.addChoices,
            ]}
            onChange={(v) => v && run(() => onAdd(box.event, v))}
          />
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      {scroll ? (
        // Its left edge: drag (or ← / →) to resize, double-click to reset.
        <div
          className="flex flex-row flex-shrink-0 h-full"
          style={{ margin: "0 -4px", position: "relative", zIndex: 1 }}
        >
          <ResizeHandle {...handleProps} quiet ariaLabel="Resize bot panel" />
        </div>
      ) : null}
      <aside
        aria-label={`${bot.name}'s connections`}
        data-testid="connections-panel"
        className={`relative border-l min-w-0 ${
          scroll ? "h-full min-h-0 flex-shrink-0" : ""
        } ${hairline}`}
        style={{
          // Side by side: its own width (DASH-171). Under the diagram: full.
          ...(scroll
            ? { width }
            : { flex: "1 1 300px", maxWidth: PANEL_DEFAULT_MAX }),
          // Its own scroll container: the wheel over it never scrolls the
          // diagram or the page.
          ...(scroll
            ? { overflowY: "auto", overscrollBehavior: "contain" }
            : {}),
        }}
      >
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-row items-center gap-3">
            <BotAvatar bot={bot} large />
            <div className="flex-1 min-w-0 flex flex-col">
              <span className="flex flex-row items-center gap-2 min-w-0">
                <h3
                  data-testid="connections-heading"
                  className={`text-base font-semibold truncate ${strong}`}
                >
                  {bot.name}
                </h3>
                <SelectedMarker className="flex-shrink-0" />
              </span>
              <span className={`text-xs ${muted}`}>
                {isLead ? "Team lead" : "Its connections"}
              </span>
            </div>
            <span title="Open full page">
              <ButtonIcon
                icon="up-right-and-down-left-from-center"
                size="xs"
                ariaLabel={`Open ${bot.name}'s full page`}
                onClick={onOpenPage}
              />
            </span>
            <ButtonIcon
              icon="xmark"
              size="xs"
              ariaLabel="Close panel"
              onClick={onClose}
            />
          </div>

          {/* Run now, Turn on / Pause, Stop: at every panel width
              (DASH-182). */}
          {isLead ? null : <BotRunControls bot={bot} />}

          {isLead && onOpenConversation ? (
            <Button3
              title="Open conversation"
              size="sm"
              onClick={onOpenConversation}
            />
          ) : null}

          {error ? (
            <AlertBanner variant="danger" size="compact" message={error} />
          ) : null}

          <div className="flex flex-col gap-1.5" data-testid="gets-work-from">
            <SectionLabel text="Gets work from" />
            {isLead ? (
              <div className={rowCls}>
                <span className={`flex-1 ${strong}`}>You</span>
                <span className={`text-xs ${muted}`}>
                  it can ask any bot on the team
                </span>
              </div>
            ) : connections && connections.getsWorkFrom.length ? (
              connections.getsWorkFrom.map((a, i) => (
                <div key={`${a.botId}-${i}`} className={rowCls}>
                  <BotAvatar bot={{ id: a.botId, name: a.name }} />
                  <span className={`flex-1 min-w-0 truncate ${strong}`}>
                    {`${a.name}${a.offTeam ? " (other dashboard)" : ""}`}
                  </span>
                  <span className={`text-xs ${muted}`}>{a.when}</span>
                </div>
              ))
            ) : (
              <span className={`text-sm ${muted}`}>
                Nothing — it runs manually or on its schedule.
              </span>
            )}
          </div>

          {/* DASH-126 fills this slot. */}
          <WhatItCanDo bot={bot} onEdit={onOpenSettings} />

          {isLead || !connections ? null : (
            <>
              <div className="flex flex-col gap-1.5" data-testid="its-checks">
                <div className="flex flex-row items-center justify-between gap-2">
                  <SectionLabel text={`Its checks · ${steps.length}`} />
                  {onOpenChecks ? (
                    <Button3
                      title="Edit checks"
                      size="sm"
                      onClick={onOpenChecks}
                    />
                  ) : null}
                </div>
                {steps.length ? (
                  steps.map((s, i) => {
                    const tone = TONE[stepTone(s)];
                    return (
                      // One line: its kind mark, its name, its kind and cost
                      // on the right (DASH-171).
                      <div
                        key={s.id || `s${i}`}
                        className={rowCls}
                        data-testid={`check-row-${s.id || i}`}
                      >
                        <span
                          className={`flex-shrink-0 h-4 rounded px-1 flex items-center justify-center text-white font-bold ${tone.bg}`}
                          style={{ minWidth: 16, fontSize: 9 }}
                          title={tone.label}
                        >
                          {tone.short}
                        </span>
                        <span
                          className={`flex-1 min-w-0 truncate ${strong}`}
                          title={s.name || tone.label}
                        >
                          {s.name || tone.label}
                        </span>
                        <span
                          className={`flex-shrink-0 whitespace-nowrap text-xs ${muted}`}
                        >
                          {checkCost(s)}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <span className={`text-sm ${muted}`}>
                    None — its work goes straight on.
                  </span>
                )}
              </div>

              {connections.events.map((box) => eventBox(box))}

              {connections.toolEvents.length ? (
                <details
                  className={`rounded-xl border px-3 py-2 ${hairline}`}
                  data-testid="tool-events"
                >
                  <summary className={`cursor-pointer text-xs ${muted}`}>
                    {`Tool events · ${connections.toolEvents.length}${
                      connections.toolEvents.some((b) => b.listeners.length)
                        ? ""
                        : " (nothing listens)"
                    }`}
                  </summary>
                  <div className="flex flex-col gap-3 mt-2">
                    {connections.toolEvents.map((box) => eventBox(box))}
                  </div>
                </details>
              ) : null}

              <div
                className="flex flex-col gap-1.5"
                data-testid="helpers-it-uses"
              >
                <SectionLabel text="Helpers it uses" />
                {connections.helpers.length ? (
                  connections.helpers.map((h, i) => (
                    <div key={`${h.botId}-${i}`} className={rowCls}>
                      <BotAvatar bot={{ id: h.botId, name: h.name }} />
                      <span className={`flex-1 min-w-0 truncate ${strong}`}>
                        {h.name}
                      </span>
                      <span className={`text-xs ${muted}`}>
                        {`check "${h.check}"`}
                      </span>
                    </div>
                  ))
                ) : (
                  <span className={`text-sm ${muted}`}>None.</span>
                )}
              </div>
            </>
          )}
          {children}
        </div>
      </aside>
    </>
  );
};

export default TeamConnectionsPanel;
