import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useJob } from "../../hooks/useJobs";
import {
  ASK_LEAD_EVENT,
  aboutJobText,
  jobQuestions,
  withJobNote,
} from "../Jobs/aboutJob";

/**
 * useAboutJob: the job the lead's panel is about, from the Jobs screen's
 * "Ask the lead" (lead-workspace PRD AC10d), until its ✕, or another lead
 * or dashboard. The job is read live, so its questions follow it.
 * @param {(detail) => void} onAsk  open the panel on that dashboard's lead
 * @returns {{ aboutJob: { text, questions, tell, clear }|null, clear }}
 */
export function useAboutJob(onAsk) {
  const [asked, setAsked] = useState(null);
  const { job: live } = useJob(asked ? asked.jobId : null);
  const onAskRef = useRef(onAsk);
  onAskRef.current = onAsk;
  useEffect(() => {
    const onEvent = (e) => {
      const d = (e && e.detail) || {};
      if (!d.jobId || !d.job) return;
      onAskRef.current(d);
      setAsked(d);
    };
    window.addEventListener(ASK_LEAD_EVENT, onEvent);
    return () => window.removeEventListener(ASK_LEAD_EVENT, onEvent);
  }, []);
  const clear = useCallback(() => setAsked(null), []);
  const job = asked
    ? live && live.id === asked.jobId
      ? live
      : asked.job
    : null;
  const aboutJob = useMemo(
    () =>
      job
        ? {
            text: aboutJobText(job),
            questions: jobQuestions(job),
            tell: (text) => withJobNote(text, job),
            clear,
          }
        : null,
    [job, clear],
  );
  return { aboutJob, clear };
}
