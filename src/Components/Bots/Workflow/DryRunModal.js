import React, { useCallback, useMemo, useState } from "react";
import {
  Button,
  Button2,
  Caption,
  Checkbox,
  InputText,
  Modal,
  Panel,
  SelectInput,
  StatusBadge,
  SubHeading,
} from "@trops/dash-react";
import { openJob } from "../../Jobs/jobText";
import { Field } from "./WorkflowParts";
import {
  dryRunArgs,
  dryRunRows,
  initialAnswers,
  kindFor,
  kindOptions,
  optionChoices,
  startWhy,
} from "./dryRunView";

/**
 * DryRunModal — the Workflow's Dry run (DASH-349, bot-teams TEAM-018 AC14,
 * the owner's design): one centered window (dash-react Modal, like the
 * Create window), "Dry run · <workflow>".
 *
 * A bordered list of every step in order (bot steps, checks, stops), each
 * with a box, all on at first; an unchecked one is muted, "skipped". A bot
 * step whose bot needs setup (something a run-only value can't give) says
 * "Needs setup" and can't be included. Under each included bot step only
 * what this run needs: the first one's "What should it work on?" (Ticket
 * when its bot has a ticket source, Link, Text), the values its bot reads
 * (an empty one is a field here, for this run only; a set one shows its
 * value), and its "Approve plans"-style options. A later one "gets <the
 * bot before>'s handoff".
 *
 * Start dry run calls `bots.dryRun(workspaceId, { skip, input, values })`
 * (the engine keeps the answers on the team, `dryRun`, and they fill the
 * window next time), then closes and opens the Jobs page at its job.
 *
 * @param {{ id, name }} workspace
 * @param {string} wfName         the workflow's name
 * @param {object[]} steps        workflowModel.lineSteps
 * @param {object[]} groups       setupPanelView.setupGroups
 * @param {object} teamSettings   the team's settings (its kept `dryRun`)
 * @param {() => void} onClose
 */

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

const KIND_WORDS = { bot: "Bot", check: "Check", stop: "Stop for my OK" };

export function DryRunModal({
  workspace,
  wfName,
  steps = [],
  groups = [],
  teamSettings = null,
  onClose,
}) {
  const workspaceId = workspace ? workspace.id : null;
  const kept = useMemo(() => initialAnswers(teamSettings), [teamSettings]);
  const [skip, setSkip] = useState(() => new Set(kept.skip));
  const [text, setText] = useState(kept.input.text);
  const [kind, setKind] = useState(kept.input.kind);
  const [values, setValues] = useState(kept.values);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);

  const rows = useMemo(
    () => dryRunRows({ steps, groups, skip, teamSettings }),
    [steps, groups, skip, teamSettings],
  );
  const firstRow = rows.find((r) => r.first) || null;
  const inputKind = kindFor(kind, !!(firstRow && firstRow.hasTicket));
  const input = { kind: inputKind, text };
  const why = startWhy(rows, input);
  const included = rows.filter((r) => r.included).length;

  const toggle = (id, on) =>
    setSkip((cur) => {
      const next = new Set(cur);
      if (on) next.delete(id);
      else next.add(id);
      return next;
    });
  const setValue = (name, v) => setValues((cur) => ({ ...cur, [name]: v }));

  const start = async () => {
    if (why || starting) return;
    const api = botsApi();
    if (!api || !api.dryRun) {
      setError("This version of Dash can't do a dry run yet.");
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const r = await api.dryRun(
        workspaceId,
        dryRunArgs(rows, { input, values }),
      );
      if (!r || r.error) {
        setError((r && r.error) || "The dry run didn't start.");
        return;
      }
      onClose();
      if (r.jobId) openJob(r.jobId);
    } catch (e) {
      setError((e && e.message) || "The dry run didn't start.");
    } finally {
      setStarting(false);
    }
  };

  const needs = (r) => (
    <div
      className="flex flex-col gap-3 pt-1 pb-1"
      style={{ paddingLeft: 30 }}
      data-testid={`dry-run-needs-${r.id}`}
    >
      {r.first ? (
        <Field label="What should it work on?">
          <div className="flex items-center gap-2">
            <div style={{ width: 120 }} className="shrink-0">
              <SelectInput
                size="sm"
                ariaLabel="What it works on"
                value={inputKind}
                onChange={(v) => setKind(v)}
                options={kindOptions(r.hasTicket)}
              />
            </div>
            <div className="flex-1 min-w-0">
              <InputText
                ariaLabel="What should it work on?"
                height="h-8"
                padding="px-2.5 py-1.5"
                value={text}
                placeholder={
                  inputKind === "ticket"
                    ? "DASH-12"
                    : inputKind === "link"
                      ? "https://…"
                      : "What it should do"
                }
                onChange={(v) => setText(v)}
              />
            </div>
          </div>
        </Field>
      ) : r.from ? (
        <Caption block>Gets {r.from}&apos;s handoff.</Caption>
      ) : null}
      {r.settings.map((s) =>
        s.empty ? (
          <Field key={s.name} label={s.label}>
            <InputText
              ariaLabel={s.label}
              height="h-8"
              padding="px-2.5 py-1.5"
              value={typeof values[s.name] === "string" ? values[s.name] : ""}
              placeholder="For this run only"
              onChange={(v) => setValue(s.name, v)}
            />
          </Field>
        ) : (
          <div
            key={s.name}
            className="flex items-baseline gap-2 text-sm"
            data-testid={`dry-run-value-${r.id}-${s.name}`}
          >
            <span className="font-semibold text-xs">{s.label}</span>
            <Caption>{s.value || "Set"}</Caption>
          </div>
        ),
      )}
      {r.options.map((o) => {
        const on =
          typeof values[o.name] === "boolean" ? values[o.name] : o.value;
        return (
          <Field key={o.name} label={o.label}>
            <div style={{ width: 160 }}>
              <SelectInput
                size="sm"
                ariaLabel={o.label}
                value={on ? "on" : "off"}
                onChange={(v) => setValue(o.name, v === "on")}
                options={optionChoices(o)}
              />
            </div>
          </Field>
        );
      })}
    </div>
  );

  return (
    <Modal
      isOpen
      setIsOpen={(o) => !o && onClose()}
      width="w-[min(720px,calc(100vw-32px))]"
      height="h-auto"
    >
      <Panel
        padding={false}
        spacing="p-0"
        className="dr-modal-surface flex flex-col min-h-0"
      >
        <div
          className="flex flex-col"
          data-testid="dry-run"
          style={{ maxHeight: "calc(100vh - 64px)" }}
        >
          <div className="flex flex-col gap-1 px-6 pt-5 pb-4">
            <SubHeading padding={false} title={`Dry run · ${wfName}`} />
            <Caption block>
              Pick the steps to run and give each one what it needs. Nothing
              leaves this computer: comments, pushes, PRs and merges are skipped
              and shown in the job.
            </Caption>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-4">
            <div
              className="rounded-md"
              style={{ border: "1px solid var(--hairline)" }}
              role="list"
              aria-label="Steps"
            >
              {rows.map((r, i) => (
                <div
                  key={r.id}
                  role="listitem"
                  data-testid={`dry-run-step-${r.id}`}
                  data-included={r.included ? "true" : "false"}
                  // A check or a stop sits under its bot, with no number (AC18).
                  className={`flex flex-col gap-2 pr-4 ${r.n ? "pl-4 py-3" : "pl-10 py-2"}`}
                  style={{
                    borderTop: i ? "1px solid var(--hairline)" : undefined,
                  }}
                >
                  <div
                    className="flex items-center gap-2.5"
                    style={{ opacity: r.included ? 1 : 0.55 }}
                  >
                    <Checkbox
                      ariaLabel={
                        r.n ? `Run step ${r.n}: ${r.name}` : `Run ${r.name}`
                      }
                      checked={r.included}
                      disabled={r.locked}
                      onChange={(on) => toggle(r.id, !!on)}
                    />
                    <span className="text-sm font-semibold flex-1 min-w-0 truncate">
                      {r.n ? `${r.n}. ` : ""}
                      {r.name}
                    </span>
                    <Caption>{KIND_WORDS[r.kind] || ""}</Caption>
                    {r.needsSetup ? (
                      <StatusBadge
                        dot={false}
                        state="warning"
                        label="Needs setup"
                      />
                    ) : !r.included ? (
                      <Caption>skipped</Caption>
                    ) : null}
                  </div>
                  {r.kind === "bot" && r.included ? needs(r) : null}
                </div>
              ))}
            </div>
          </div>
          <div
            className="flex flex-wrap items-center gap-3 px-6 py-3"
            style={{ borderTop: "1px solid var(--hairline)" }}
          >
            <div className="flex-1 min-w-0 flex flex-col">
              <Caption block>
                {included} of {rows.length} steps · your answers are kept for
                next time
              </Caption>
              {error ? (
                <Caption block className="dr-role-danger">
                  {error}
                </Caption>
              ) : why ? (
                <Caption block>{why}.</Caption>
              ) : null}
            </div>
            <Button2 title="Cancel" onClick={onClose} />
            <Button
              title={starting ? "Starting…" : "Start dry run"}
              disabled={!!why || starting}
              tooltip={why || undefined}
              onClick={start}
            />
          </div>
        </div>
      </Panel>
    </Modal>
  );
}

/**
 * The Workflow's Dry run window as its header opens it: { open, modal }.
 * Open reads the team's settings fresh (the last dry run kept new answers,
 * and they fill the window); `onClosed` runs when it closes.
 */
export function useDryRun(workspace, wfName, steps, groups, onClosed) {
  const [settings, setSettings] = useState(null); // open while set
  const workspaceId = workspace ? workspace.id : null;
  const open = useCallback(async () => {
    const b = botsApi();
    const s =
      b && b.getTeamSettings && workspaceId != null
        ? await Promise.resolve(b.getTeamSettings(workspaceId)).catch(
            () => null,
          )
        : null;
    setSettings(s || {});
  }, [workspaceId]);
  const modal = settings ? (
    <DryRunModal
      workspace={workspace}
      wfName={wfName}
      steps={steps}
      groups={groups}
      teamSettings={settings}
      onClose={() => {
        setSettings(null);
        if (onClosed) onClosed();
      }}
    />
  ) : null;
  return { open, modal };
}

export default DryRunModal;
