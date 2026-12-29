import { useState } from "react";
import { swapConnection } from "../Bots/helperJobs";
import {
  connectionsOf,
  freeName,
  jobProblem,
  newStep,
} from "../Bots/steps/stepModel";
import {
  stepBuilderApi,
  useActions,
  useTeamSettings,
} from "../Bots/steps/useStepBuilder";
import { useJobTest } from "../Bots/steps/useJobTest";

const BLANK = {
  name: "",
  server: "",
  job: { id: "job1", name: "", says: "", steps: [] },
};

/**
 * Making a No AI bot (bot-teams TEAM-018 AC38): what was said, the bot as it
 * stands and the screen it's on. Create keeps it, so choosing where the bot
 * goes doesn't lose it.
 *
 * @param {string|null} workspaceId  the dashboard it goes on, when known
 */
export function useNoAiBot(workspaceId) {
  const [screen, setScreen] = useState("describe");
  // Where Back goes from the test.
  const [from, setFrom] = useState(null);
  const [text, setText] = useState("");
  const [asked, setAsked] = useState([]);
  // The Dash Lead's answer when it wrote no steps: { needsAi } | { question }.
  const [reply, setReply] = useState(null);
  const [says, setSays] = useState("");
  const [bot, setBot] = useState(BLANK);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const settings = useTeamSettings(workspaceId);
  const { job, server } = bot;
  const known = useActions(
    [...new Set([server, ...connectionsOf(job)])].filter(Boolean),
  );
  const test = useJobTest(job, settings);

  const setJob = (next) => setBot((b) => ({ ...b, job: next }));

  /** The Dash Lead writes it, or changes what's there. */
  const write = async (words) => {
    const api = stepBuilderApi();
    if (!api || busy) return;
    const all = [...asked, words];
    setAsked(all);
    setText("");
    setBusy(true);
    setError(null);
    setReply(null);
    let r;
    try {
      r =
        (await api.draft(all[0], {
          changes: all.slice(1),
          current: job.steps.length ? { name: bot.name, job } : null,
          workspaceId,
        })) || {};
    } catch (e) {
      r = { error: (e && e.message) || "The Dash Lead couldn't write it." };
    }
    setBusy(false);
    if (r.draft) {
      const { draft } = r;
      setBot({
        name: draft.name,
        server: (draft.connections || [])[0] || "",
        job: draft.job,
      });
      setSays(draft.says || "");
      setOpen(null);
      setScreen("read");
    } else if (r.needsAi || r.question) {
      setReply(r);
    } else {
      // The words go back in the box, to send again.
      setAsked(asked);
      setText(words);
      setError(r.error || "The Dash Lead couldn't write it. Try again.");
    }
  };

  const go = (to) => {
    setError(null);
    if (to === "test") test.start();
    if (to === "test") setFrom(screen);
    setScreen(to);
  };

  return {
    ...{ screen, from, text, setText, asked, reply, says, bot, busy, error },
    ...{ open, setOpen, settings, known, test, setJob, write, go, setError },
    problem: !bot.name.trim()
      ? "Give it a name."
      : !job.name.trim()
        ? "Say what its first job is."
        : jobProblem(job, known.actions),
    setName: (name) => setBot((b) => ({ ...b, name })),
    /** Another connection: its steps move to it. */
    setServer: (to) =>
      setBot((b) => ({
        ...b,
        server: to,
        job: b.server && to ? swapConnection([b.job], b.server, to)[0] : b.job,
      })),
    addStep: (action) => {
      const step = newStep(server, action, job.steps);
      setJob({ ...job, steps: [...job.steps, step] });
      setOpen(step.name);
      setScreen("steps");
    },
    /** Said differently, from the start: the words come back to the box. */
    sayAgain: () => {
      setText(asked[0] || "");
      setAsked([]);
      setReply(null);
      setBot(BLANK);
      setScreen("describe");
    },
    /** What was asked, as one text, for a bot that uses AI. */
    words: asked.join("\n"),
    /** The bot, as it's saved. */
    record: () => ({
      name: bot.name.trim(),
      instructions: "",
      mcpServers: [...new Set([server, ...connectionsOf(job)])].filter(Boolean),
      jobs: [
        {
          ...job,
          id: /^job\d+$/.test(job.id)
            ? freeName(job.name, []).replace(/_/g, "-")
            : job.id,
          name: job.name.trim(),
        },
      ],
    }),
  };
}
