import React, { useEffect, useMemo, useState } from "react";
import {
  Button2,
  ButtonIcon3,
  Caption,
  Card,
  ConfirmationModal,
  ListRow,
  Panel,
  PanelHeader,
  StatusBadge,
} from "@trops/dash-react";
import { fixOf, namesText, offBotsOf, problemList } from "./setupPanelView";
import { KindIcon } from "./WorkflowParts";
import { AllowCommands } from "./AllowCommands";
import { noteSetupChanged } from "../teamSetupStore";
import { turnOnAll, turnOnSteps } from "../../../utils/offCommands";

// A row's highlight runs to the card's edges, past its icon and button.
const Wide = ({ children }) => (
  <div style={{ margin: "0 -16px" }}>{children}</div>
);
const ROW = "rounded-none py-1 px-4";

/**
 * SetupPanel — the Workflow's Setup (DASH-337; the owner's call,
 * 2026-12-15, replacing Test): someone who downloads a workflow has none of
 * its publisher's test data, so there's no test item and no test job.
 * Each thing a step's bot needs to do its step is checked on its own
 * (useSetupCheck: when the Workflow opens, and whenever the team, its bots
 * or their connections change) and listed here: 520px over the right of
 * the whole Workflow screen, "Setup" and ✕.
 *
 * A card per step's bot, in workflow order (the lead isn't a step), with
 * "N to fix" or "Ready"; under it a row per thing it needs (✓ or ✗, what
 * was found). Passing rows stay listed. A failing row's fix opens the
 * app's own place to create or edit it — nothing is created in the panel
 * (the owner's call, 2026-12-15; setupPanelView.fixOf):
 *   Connect             Settings › Providers, adding that service
 *   Sign in             Settings › AI
 *   Set in Team         Dashboard settings › Team (a shared value)
 *   Fill in             the bot's window (one of its own setting)
 *   Go to it            Settings › Providers, or the bot's window
 *   Review and turn on  the package's commands, after you confirm, here
 *   Review and allow    the commands a bot asks to run, here (or its step
 *                       taken out of the workflow)
 * Closing Settings brings you back to the Workflow, and the setup is
 * checked again (useSetupCheck).
 *
 * Closing (✕, Escape) saves nothing.
 *
 * @param {{ id, name }} workspace
 * @param {object[]} bots      the team's bots (members)
 * @param {object[]} [line]    the workflow's bots, in order
 * @param {(botId) => void} [onRemoveStep]  takes a step out, with its Undo
 * @param {object[]} groups    setupPanelView.setupGroups
 * @param {boolean} checking   a check is running
 * @param {boolean} checked    a check has run
 * @param {string|null} [error]
 * @param {() => void} onClose
 * @param {(botId, page) => void} onOpenBot  its window, on that page
 * @param {(section) => void} [onOpenSettings]  Settings › section
 * @param {(page) => void} [onOpenDashboardSettings]  Dashboard settings
 */

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}
const fire = (name, detail) =>
  typeof window !== "undefined" &&
  window.dispatchEvent(new CustomEvent(name, { detail }));

export function SetupPanel({
  workspace,
  bots = [],
  line = [],
  onRemoveStep = null,
  groups = [],
  checking = false,
  checked = false,
  error = null,
  onClose,
  onOpenBot,
  onOpenSettings = null,
  onOpenDashboardSettings = null,
}) {
  const workspaceId = workspace ? workspace.id : null;
  const total = problemList(groups).length;
  const [askTurnOn, setAskTurnOn] = useState(false);
  const [turning, setTurning] = useState(false);
  const [asking, setAsking] = useState(null); // whose commands to allow
  const [note, setNote] = useState(null);

  const [switching, setSwitching] = useState(false);
  const off = offBotsOf(groups);
  // Turns bots on without leaving the panel, one or all of them.
  const switchOn = async (ids) => {
    const api = botsApi();
    if (!api || !api.resumeBot) return;
    setSwitching(true);
    setNote(null);
    try {
      for (const id of ids) await api.resumeBot(id);
    } catch (e) {
      setNote((e && e.message) || "The bots weren't turned on.");
    } finally {
      setSwitching(false);
      fire("dash:bots-pause-changed");
    }
  };

  const allow = async () => {
    const { botId, commands, blocked } = asking;
    setAsking(null);
    setNote(null);
    try {
      const r = await botsApi().save({
        id: botId,
        commands: { allowed: commands, blocked: blocked || [] },
      });
      if (r && r.error) throw new Error(r.error);
    } catch (e) {
      setNote((e && e.message) || "The commands weren't allowed.");
    }
    noteSetupChanged(workspaceId);
  };

  const go = (to, g) => {
    if (!to) return;
    if (to.allow) {
      setAsking({ ...to.allow, botId: g.botId, name: g.name });
      return;
    }
    if (to.turnOn) {
      setAskTurnOn(true);
      return;
    }
    if (to.switchOn) {
      switchOn(to.switchOn);
      return;
    }
    onClose();
    if (to.botId != null) onOpenBot(to.botId, to.tab || "job");
    else if (to.createProvider)
      fire("dash:open-settings-create-provider", {
        type: to.createProvider,
        providerClass: "mcp",
      });
    else if (to.dashboardSettings && onOpenDashboardSettings)
      onOpenDashboardSettings(to.dashboardSettings);
    else if (to.page === "providers")
      fire("dash:open-page", {
        page: "providers",
        providerName: to.providerName || null,
      });
    else if (to.settings && onOpenSettings) onOpenSettings(to.settings);
  };

  // What's off, by whose it is: a helper's commands are kept on the helper,
  // not on the step that does its job.
  const offItems = useMemo(
    () =>
      groups.flatMap((g) =>
        (g.items || [])
          .filter((i) => i && i.kind === "commands" && !i.ok)
          .map((i) => ({
            owner: String(i.owner ?? g.botId),
            name: g.name,
            commands: i.commands || [i.text.replace(/^Off: /, "")],
          })),
      ),
    [groups],
  );
  const offBots = new Set(offItems.map((i) => i.owner));
  const turnOn = async () => {
    setAskTurnOn(false);
    const api = botsApi();
    if (!api || !api.save) return;
    setTurning(true);
    setNote(null);
    try {
      for (const b of bots.filter((x) => x && offBots.has(String(x.id)))) {
        await api.save({
          id: b.id,
          ...(b.checks ? { checks: turnOnAll(b.checks) } : {}),
          ...turnOnSteps(b),
        });
      }
    } catch (e) {
      setNote((e && e.message) || "The commands weren't turned on.");
    } finally {
      setTurning(false);
    }
    noteSetupChanged(workspaceId);
  };

  // Escape closes, unless a dialog over it takes it.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const row = (g, it, i) => {
    const fix = fixOf(it, g.botId);
    return (
      <div
        key={it.key}
        style={{ borderTop: i ? "1px solid var(--hairline)" : undefined }}
      >
        <Wide>
          <ListRow
            flush
            className={ROW}
            testId={`setup-row-${g.botId}-${it.key}`}
            // The board's mark: ✓ on green, ✗ on amber.
            leading={
              <KindIcon
                icon={it.ok ? "check" : "xmark"}
                tile={it.ok ? "var(--green-soft)" : "var(--amber-soft)"}
                ink={it.ok ? "var(--green)" : "var(--amber)"}
              />
            }
            // Wraps: a long problem keeps its fix in sight.
            title={
              <span className="whitespace-normal break-words">{it.label}</span>
            }
            meta={it.text || null}
            control={
              fix ? (
                <Button2
                  size="sm"
                  title={fix.to.turnOn && turning ? "Turning on…" : fix.label}
                  disabled={
                    !!(fix.to.turnOn ? turning : fix.to.switchOn && switching)
                  }
                  onClick={() => go(fix.to, g)}
                />
              ) : null
            }
          />
        </Wide>
      </div>
    );
  };

  return (
    <aside
      aria-label="Setup"
      data-testid="workflow-setup-panel"
      className="absolute top-0 right-0 bottom-0 z-30 flex flex-col"
      style={{ width: "min(520px, 100%)" }}
    >
      <Panel
        padding={false}
        spacing="p-0"
        className="dr-modal-surface flex flex-col h-full min-h-0"
      >
        <PanelHeader
          title="Setup"
          actions={
            <ButtonIcon3
              icon="xmark"
              ariaLabel="Close setup"
              onClick={onClose}
            />
          }
        />
        <div className="flex flex-col gap-4 p-5 flex-1 min-h-0 overflow-y-auto">
          <div data-testid="setup-summary">
            <Caption block>
              {!checked
                ? "Checking what each step's bot needs… "
                : total
                  ? `${total} to fix. Fixing one fixes it for every bot that needs it. `
                  : "Every bot has what it needs for its step. "}
              {checked && checking ? "Checking again… " : ""}
              Checked on its own when the workflow opens and whenever the team,
              its bots or their connections change.
            </Caption>
          </div>
          {error ? <Caption block>{error}</Caption> : null}
          {note ? <Caption block>{note}</Caption> : null}
          {off.length > 1 ? (
            <Card variant="outline" padding="px-4 py-2">
              <Wide>
                <ListRow
                  flush
                  className={ROW}
                  testId="setup-all-off"
                  leading={
                    <KindIcon
                      icon="xmark"
                      tile="var(--amber-soft)"
                      ink="var(--amber)"
                    />
                  }
                  title={`${off.length} bots are off`}
                  meta={namesText(off.map((b) => b.name))}
                  control={
                    <Button2
                      size="sm"
                      title="Turn all on"
                      disabled={switching}
                      onClick={() => switchOn(off.map((b) => b.id))}
                    />
                  }
                />
              </Wide>
            </Card>
          ) : null}
          {groups.length ? null : (
            <Caption block>
              Add a step: each step&apos;s bot shows here with what it needs.
            </Caption>
          )}
          {groups.map((g) => (
            <Card
              key={g.botId}
              variant="outline"
              padding="px-4 pt-3 pb-2"
              title={g.name}
              testId={`setup-group-${g.botId}`}
              actions={
                checked ? (
                  <StatusBadge
                    dot={false}
                    state={g.fails ? "warning" : "success"}
                    label={g.fails ? `${g.fails} to fix` : "Ready"}
                  />
                ) : null
              }
            >
              {g.items.length ? (
                g.items.map((it, i) => row(g, it, i))
              ) : (
                <Caption block>
                  {checked
                    ? "It needs nothing set up for its step."
                    : "Checking…"}
                </Caption>
              )}
            </Card>
          ))}
        </div>
      </Panel>
      <AllowCommands
        key={asking ? asking.botId : "none"}
        ask={asking}
        line={line}
        onClose={() => setAsking(null)}
        onAllow={allow}
        onRemoveStep={
          onRemoveStep
            ? (id) => {
                // The workflow shows what changed, with Undo.
                onClose();
                onRemoveStep(id);
              }
            : null
        }
      />
      <ConfirmationModal
        isOpen={askTurnOn}
        setIsOpen={(o) => !o && setAskTurnOn(false)}
        title="Turn on the package's commands?"
        confirmLabel="Turn them on"
        cancelLabel="Cancel"
        onConfirm={turnOn}
        onCancel={() => setAskTurnOn(false)}
      >
        <div className="flex flex-col gap-3">
          <Caption block>
            Dash will run these on this computer when their steps and checks
            run. Turn them on only if you trust the package they came with.
          </Caption>
          <div className="flex flex-col gap-3 max-h-80 overflow-y-auto">
            {offItems.map((i) => (
              <div key={i.owner} className="flex flex-col gap-1">
                <Caption block>{i.name}</Caption>
                {i.commands.map((c) => (
                  <code key={c} className="text-xs font-mono break-words">
                    {c}
                  </code>
                ))}
              </div>
            ))}
          </div>
        </div>
      </ConfirmationModal>
    </aside>
  );
}

export default SetupPanel;
