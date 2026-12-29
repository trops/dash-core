import { useMemo, useState } from "react";
import { stepsText } from "../stepsView";

/**
 * A helper's jobs as its form edits them (bot-teams TEAM-018 AC35): each
 * job's steps as JSON text, read back as it's typed. `jobs` is null for a
 * bot that isn't a helper; `error` says which job's steps can't be read.
 */
export function useHelperJobs(from) {
  const [kept, setKept] = useState(() =>
    from && Array.isArray(from.jobs) ? from.jobs : null,
  );
  // { [jobId]: its steps as typed }
  const [texts, setTexts] = useState({});
  const read = useMemo(() => {
    let error = null;
    const jobs =
      kept &&
      kept.map((j) => {
        if (texts[j.id] === undefined) return j;
        try {
          const steps = JSON.parse(texts[j.id].trim() || "[]");
          if (Array.isArray(steps)) return { ...j, steps };
          throw new Error("they must be a list: [ { … } ]");
        } catch (e) {
          error = error || `"${j.name || "New job"}": its steps: ${e.message}`;
          return j;
        }
      });
    return { jobs, error };
  }, [kept, texts]);
  return {
    ...read,
    setJobs: (jobs) => {
      setKept(jobs);
      setTexts({});
    },
    changeJob: (id, patch) =>
      setKept((l) => l.map((j) => (j.id === id ? { ...j, ...patch } : j))),
    /** The step editor's job, whole: what was typed as code goes. */
    setJob: (job) => {
      setKept((l) => l.map((j) => (j.id === job.id ? job : j)));
      setTexts(({ [job.id]: _typed, ...rest }) => rest);
    },
    stepsOf: (job) => texts[job.id] ?? stepsText(job.steps),
    setSteps: (id, text) => setTexts((t) => ({ ...t, [id]: text })),
    // What its form's snapshot compares.
    typed: { kept, texts },
  };
}
