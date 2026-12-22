import React, { useEffect, useState } from "react";
import {
  Button2,
  Button3,
  ButtonIcon3,
  Caption,
  Card,
  FontAwesomeIcon,
  InputText,
  ListRow,
  SearchInput,
  SectionLabel,
  SegmentedControl,
  SelectInput,
  useDashTokens,
} from "@trops/dash-react";
import { DetailHead } from "./WorkflowParts";
import { KindLine } from "../../Checks/CheckParts";
import {
  CHECK_KIND,
  filterChecks,
  groupChecks,
  whatOf,
} from "../../Checks/checkLibraryView";

/** The picker's row words: Just made, came with, or its kind. */
function pickMeta(x, justMade) {
  if (justMade && x.id === justMade) return "Just made";
  if (x.came && x.came.workflow) return `came with ${x.came.workflow}`;
  if (x.source === "package") return (x.pkg && x.pkg.id) || CHECK_KIND.package;
  return CHECK_KIND[x.kind] || x.kind;
}

/**
 * Pick a check (screen map mark 95): the library with a search, grouped
 * Your checks · From packages · Built in, each with a count ("None yet."
 * when empty). The picked one shows what it checks, its kind and cost, and
 * its inputs, filled in for this step.
 */
export function CheckPicker({
  checks = [],
  picked = null,
  values = {},
  justMade = null,
  // A picked check that isn't on the step until its fields are filled in:
  // the labels still empty ([] = ready), or null when it's saved.
  missing = null,
  onPick,
  onValue,
  onFilled = () => {},
}) {
  const t = useDashTokens();
  const [query, setQuery] = useState("");
  // Just made: first, so it's seen (mark 96).
  const ordered = justMade
    ? [
        ...checks.filter((x) => x.id === justMade),
        ...checks.filter((x) => x.id !== justMade),
      ]
    : checks;
  const groups = groupChecks(filterChecks(ordered, query));
  const cur = checks.find((x) => x.id === picked) || null;
  return (
    <div className="flex flex-col gap-3" data-testid="check-picker">
      <div className="flex flex-col gap-2">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Find a check"
          ariaLabel="Find a check"
        />
        <Card variant="outline" padding="p-1">
          <div style={{ maxHeight: 268, overflow: "auto" }}>
            {groups.map((g) => (
              <div key={g.key} data-testid="check-picker-group">
                <div className="flex items-center justify-between px-2 pt-2 pb-0.5">
                  <SectionLabel text={g.label} />
                  <Caption>{g.items.length}</Caption>
                </div>
                {g.items.map((x) => (
                  <ListRow
                    key={x.id}
                    size="sm"
                    title={x.name}
                    meta={pickMeta(x, justMade)}
                    ariaLabel={x.name}
                    selected={x.id === picked}
                    onClick={() => onPick(x)}
                  />
                ))}
                {!g.items.length ? (
                  <div className="px-2 pb-1.5 pt-0.5">
                    <Caption block>
                      {query.trim() ? "None match." : "None yet."}
                    </Caption>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
      </div>
      {cur ? (
        <div className="flex flex-col gap-2" data-testid="check-picked">
          <span className={`text-sm ${t.text}`}>{whatOf(cur)}</span>
          <KindLine check={cur} />
          {(cur.inputs || []).map((i) => (
            <div key={i.key} className="flex flex-col gap-1">
              <span className={`text-xs font-semibold ${t.text}`}>
                {i.label}
              </span>
              <InputText
                ariaLabel={i.label}
                value={
                  values[i.key] !== undefined
                    ? String(values[i.key])
                    : i.default
                }
                onChange={(v) => onValue(i.key, v)}
                onBlur={onFilled}
                onKeyDown={(e) => e.key === "Enter" && onFilled()}
              />
            </div>
          ))}
          {missing ? (
            <span className={`text-xs ${t.text}`} role="status">
              {missing.length
                ? `Fill in ${missing.join(", ")} to add this check.`
                : "Press Enter to add this check."}
            </span>
          ) : null}
        </div>
      ) : (
        <Caption block>
          Pick one above. A check runs on this step&apos;s work before the job
          goes on.
        </Caption>
      )}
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
 * A check step's panel (bot-teams TEAM-018 AC15–AC16; screen map marks 95,
 * 96): "Step N" and its title with **+ New check** at the right (Create on
 * the check's ways, for this step), then **Pick a check** · **Run a
 * command** · **A bot's verdict**, **If it fails**, and ↑ ↓ / Remove step.
 */
export function CheckStepPanel({
  n,
  title,
  mode: startMode = "lib",
  checks = [],
  picked = null,
  values = {},
  justMade = null,
  missing = null,
  onFilled,
  command = "",
  reviewBotId = "",
  reviewBots = [],
  fail = "back",
  backTo = "",
  // Send back's To (CHK-006): its own bot, or another bot of the team.
  backOptions = null,
  backValue = "",
  onBackTo = null,
  canUp = false,
  canDown = false,
  onNewCheck,
  onPick,
  onValue,
  onCommand,
  onReviewer,
  onFail,
  onUp,
  onDown,
  onRemove,
}) {
  const [mode, setMode] = useState(startMode);
  const [cmd, setCmd] = useState(command);
  useEffect(() => setMode(startMode), [startMode]);
  useEffect(() => setCmd(command), [command]);
  return (
    <>
      <DetailHead
        kicker={`Step ${n}`}
        title={title}
        action={
          <Button2 size="sm" onClick={onNewCheck} ariaLabel="New check">
            <span className="flex items-center gap-1.5">
              <FontAwesomeIcon icon="plus" />
              New check
            </span>
          </Button2>
        }
      />
      <div data-testid="workflow-check-step" className="flex flex-col gap-3">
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
            picked={picked}
            values={values}
            justMade={justMade}
            missing={missing}
            onPick={onPick}
            onValue={onValue}
            onFilled={onFilled}
          />
        ) : null}
        {mode === "cmd" ? (
          <InputText
            ariaLabel="Command"
            value={cmd}
            onChange={setCmd}
            onBlur={() =>
              cmd.trim() && cmd !== command && onCommand(cmd.trim())
            }
            onKeyDown={(e) =>
              e.key === "Enter" && cmd.trim() && onCommand(cmd.trim())
            }
            placeholder="npm test"
            inputClassName="font-mono"
          />
        ) : null}
        {mode === "bot" ? (
          <div className="flex items-center gap-2">
            <SelectInput
              size="sm"
              ariaLabel="Bot"
              value={reviewBotId}
              placeholder="Pick a bot"
              options={reviewBots.map((b) => ({ value: b.id, label: b.name }))}
              onChange={(id) => id && onReviewer(id)}
            />
            <Caption>passes when it approves</Caption>
          </div>
        ) : null}
        <Card variant="outline" title="If it fails" padding="px-4 pt-2 pb-4">
          <div className="flex flex-col gap-3">
            <SegmentedControl
              ariaLabel="If it fails"
              size="sm"
              value={fail}
              onChange={onFail}
              options={FAILS}
            />
            {fail === "back" ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold">To</span>
                <SelectInput
                  size="sm"
                  ariaLabel="Send back to"
                  value={backOptions ? backValue : backTo}
                  options={backOptions || [{ value: backTo, label: backTo }]}
                  onChange={(v) => (onBackTo ? onBackTo(v) : null)}
                />
              </div>
            ) : null}
          </div>
        </Card>
      </div>
      <div
        className="flex items-center gap-2 pt-3"
        style={{ borderTop: "1px solid var(--hairline)" }}
      >
        <ButtonIcon3
          icon="arrow-up"
          variant="outline"
          size="sm"
          ariaLabel="Move up"
          disabled={!canUp}
          onClick={onUp}
        />
        <ButtonIcon3
          icon="arrow-down"
          variant="outline"
          size="sm"
          ariaLabel="Move down"
          disabled={!canDown}
          onClick={onDown}
        />
        <div className="flex-1" />
        <Button3
          title="Remove step"
          size="sm"
          danger="text"
          onClick={onRemove}
        />
      </div>
    </>
  );
}
