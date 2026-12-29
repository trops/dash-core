import { useState } from "react";
import { stepBuilderApi } from "./useStepBuilder";
import { asksOf } from "./testModel";

const errorOf = (e) => (e && e.message) || "It couldn't be tried.";

/**
 * Trying a job (bot-teams TEAM-018 AC40): what it's tried with, and what
 * each step did. A changed job or value keeps the answers but nothing more
 * is done for real until it's tested again (`stale`).
 */
export function useJobTest(job, settings) {
  const [given, setGiven] = useState({});
  const [ran, setRan] = useState(null); // { steps, key }
  const [busy, setBusy] = useState(null); // "all" | a step's name
  const [error, setError] = useState(null);
  const asks = asksOf(job, settings).map((a) => ({
    ...a,
    value: given[a.key] ?? a.value,
  }));
  const values = Object.fromEntries(asks.map((a) => [a.key, a.value]));
  const key = JSON.stringify([job, values]);
  const stale = !!ran && ran.key !== key;
  const ready = asks.every((a) => String(a.value).trim());

  const run = async (real = null) => {
    const api = stepBuilderApi();
    if (!api || busy || (real && stale)) return;
    setBusy(real || "all");
    setError(null);
    let r;
    try {
      r =
        (await api.test({
          job,
          values,
          steps: real && ran ? ran.steps : [],
          real,
        })) || {};
    } catch (e) {
      r = { error: errorOf(e) };
    }
    setBusy(null);
    if (r.steps) setRan({ steps: r.steps, key });
    else setError(r.error || errorOf());
  };

  return {
    asks,
    ready,
    setValue: (k, v) => setGiven((g) => ({ ...g, [k]: v })),
    steps: ran ? ran.steps : null,
    found: ran
      ? Object.fromEntries(
          ran.steps.filter((s) => "found" in s).map((s) => [s.name, s.found]),
        )
      : null,
    stale,
    busy,
    error,
    /** "Test it" / "Test again": from the start, holding back changes. */
    runAll: () => run(),
    doForReal: (name) => run(name),
    /** Opened with nothing left to fill in: tried right away. */
    start: () => {
      if (ready && (!ran || stale)) run();
    },
  };
}
