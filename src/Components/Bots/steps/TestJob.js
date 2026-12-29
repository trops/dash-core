import React from "react";
import {
  Button2,
  Card,
  Caption,
  InputText,
  Tag,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { Field, Fields, LINE, Pick, StepHead } from "./StepEditor";
import { actionOf, kindOf, titleOf } from "./stepModel";
import { OUTCOMES, foundRows, sendRows } from "./testModel";

const Rows = ({ rows }) => {
  const { muted, strong } = useConfigTokens();
  return rows.map(([k, v], i) => (
    <div key={i} className="flex gap-3 px-4 py-2 text-sm" style={LINE}>
      <span className={`shrink-0 break-words ${muted}`} style={{ width: 118 }}>
        {k}
      </span>
      <span className={`min-w-0 break-words whitespace-pre-wrap ${strong}`}>
        {v}
      </span>
    </div>
  ));
};

/**
 * TestJob — a job tried a step at a time (bot-teams TEAM-018 AC40). What
 * only looks ran for real; what changes something shows exactly what it
 * would send, and waits for Do it for real.
 *
 * @param {object} test  useJobTest's
 */
export const TestJob = ({ job, actions, test }) => {
  const { muted } = useConfigTokens();
  const status = useStatusTokens();
  const byName = Object.fromEntries((test.steps || []).map((s) => [s.name, s]));
  return (
    <div className="flex flex-col gap-4" data-testid="test-job">
      <span className={`text-sm ${muted}`}>
        Steps that only look run for real. A step that changes something shows
        what it would do, and waits for you.
      </span>
      {test.asks.length ? (
        <Card variant="outline" title="Try it with" padding="px-4 py-3">
          <Fields>
            {test.asks.map((a) => (
              <Field key={a.key} label={a.label}>
                {a.options && a.options.length ? (
                  <div className="flex">
                    <Pick
                      width={240}
                      label={a.label}
                      value={a.value}
                      options={a.options.map((o) => ({ value: o, label: o }))}
                      onChange={(v) => test.setValue(a.key, v)}
                    />
                  </div>
                ) : (
                  <InputText
                    ariaLabel={a.label}
                    value={a.value}
                    onChange={(v) => test.setValue(a.key, v)}
                  />
                )}
              </Field>
            ))}
          </Fields>
        </Card>
      ) : null}
      {test.steps && test.stale ? (
        <Caption>
          You changed something. Test again to see what it does now.
        </Caption>
      ) : null}
      {job.steps.map((step, i) => {
        const got = byName[step.name];
        if (!got) return null;
        const o = OUTCOMES[got.status] || OUTCOMES.waits;
        const command = kindOf(step, actionOf(step, actions)).key === "command";
        const rows =
          got.status === "held"
            ? sendRows(got.sends)
            : got.reason && got.status !== "waits"
              ? [["Why", got.reason]]
              : "found" in got &&
                  (got.found !== null || got.status === "looked")
                ? foundRows(got.found)
                : [];
        return (
          <Card
            key={step.name}
            variant="outline"
            padding="p-0"
            testId={`tried-${i + 1}`}
          >
            <StepHead
              n={i + 1}
              icon={o.icon}
              title={titleOf(step, actionOf(step, actions))}
              sub={o.sub}
              right={
                got.status === "held" ? (
                  <Button2
                    size="sm"
                    title={
                      test.busy === step.name ? "Doing it…" : "Do it for real"
                    }
                    ariaLabel={`Do it for real: ${titleOf(step)}`}
                    disabled={!!test.busy || test.stale}
                    onClick={() => test.doForReal(step.name)}
                  />
                ) : o.tag ? (
                  <Tag text={o.tag} />
                ) : null
              }
            />
            <Rows
              rows={
                command && got.status === "done"
                  ? rows.map(([k, v]) => [k === "It found" ? "It said" : k, v])
                  : rows
              }
            />
          </Card>
        );
      })}
      {test.busy === "all" ? (
        <span className={`text-sm ${muted}`} role="status">
          Trying it…
        </span>
      ) : null}
      {test.error ? (
        <span className={`text-sm ${status.error.text}`} role="alert">
          {test.error}
        </span>
      ) : null}
    </div>
  );
};

/** "Test it" the first time, then "Test again". */
export const TestAgain = ({ test }) => (
  <Button2
    size="sm"
    title={test.steps ? "Test again" : "Test it"}
    disabled={!!test.busy || !test.ready}
    onClick={test.runAll}
  />
);

export default TestJob;
