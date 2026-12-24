import React, { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon, StatusBadge } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { kindLabel, kindNote } from "./checkLibraryView";

/**
 * CheckParts — the pieces the checks library shows in Settings › Workflow
 * checks, Create › Making a check and a Workflow check step (DASH-350):
 * the check's mark, its kind line, what it runs, its inputs, "For: …",
 * and the library itself (useCheckLibrary).
 */

export const checkLibraryApi = () =>
  (typeof window !== "undefined" &&
    window.mainApi &&
    window.mainApi.checkLibrary) ||
  null;

/** A check's mark: a square outline with a tick (like SkillIcon). */
export const CheckIcon = ({ large = false }) => {
  const { muted, hairline } = useConfigTokens();
  const size = large
    ? "h-10 w-10 rounded-lg text-lg"
    : "h-6 w-6 rounded-md text-xs";
  return (
    <span
      aria-hidden="true"
      data-testid="check-icon"
      className={`flex-shrink-0 flex items-center justify-center border ${size} ${hairline} ${muted}`}
    >
      <FontAwesomeIcon icon="circle-check" />
    </span>
  );
};

/** Its kind and what a run costs ("Script · Free · instant · runs without AI"). */
export const KindLine = ({ check }) => {
  const { muted } = useConfigTokens();
  return (
    <span
      className="flex flex-row flex-wrap items-center gap-2"
      data-testid="check-kind-line"
    >
      <StatusBadge dot={false} size="xs" state="neutral">
        {kindLabel(check)}
      </StatusBadge>
      <span className={`text-xs ${muted}`}>{kindNote(check)}</span>
    </span>
  );
};

/** What a check runs: the rules (as bullets), the command, the code. */
export const Runs = ({ check }) => {
  const { hairline } = useConfigTokens();
  const lines = check.runs || [];
  const prose = check.kind === "rules" || check.kind === "bot";
  return (
    <pre
      data-testid="check-runs"
      className={`text-xs whitespace-pre-wrap rounded-lg border p-3 m-0 ${hairline} ${prose ? "font-sans" : "font-mono"}`}
    >
      {check.kind === "rules"
        ? lines.map((r) => `• ${r}`).join("\n")
        : lines.join("\n")}
    </pre>
  );
};

/** Its inputs: key, what it is, its default. Never vanishes. */
export const Inputs = ({ check }) => {
  const { muted, hairline } = useConfigTokens();
  const inputs = check.inputs || [];
  if (!inputs.length)
    return <span className={`text-sm ${muted}`}>It takes no inputs.</span>;
  return (
    <div data-testid="check-inputs">
      {inputs.map((i, n) => (
        <div
          key={i.key}
          className={`grid gap-3 py-2 text-sm ${n ? `border-t ${hairline}` : ""}`}
          style={{ gridTemplateColumns: "96px minmax(0,1fr) auto" }}
        >
          <span className="font-mono text-xs">{i.key}</span>
          <span>{i.label}</span>
          <span className={`text-xs ${muted}`}>
            {i.secret ? "secret" : i.default}
          </span>
        </div>
      ))}
    </div>
  );
};

/** "For: Code Factory — Fix DASH bugs, Coder's checks" (where a new check lands). */
export const ForPill = ({ text }) => {
  const { muted, strong, hairline } = useConfigTokens();
  if (!text) return null;
  return (
    <div>
      <span
        data-testid="check-for"
        className={`inline-block border rounded-full px-3 py-1 text-sm ${hairline}`}
      >
        <span className={muted}>For: </span>
        <span className={`font-semibold ${strong}`}>{text}</span>
      </span>
    </div>
  );
};

/**
 * The library: { checks, loaded, reload }. It follows changes made
 * anywhere (check-library-changed).
 */
export function useCheckLibrary() {
  const [checks, setChecks] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    const api = checkLibraryApi();
    if (!api) {
      setLoaded(true);
      return [];
    }
    let list = [];
    try {
      list = (await api.list()) || [];
    } catch (_e) {
      list = [];
    }
    setChecks(Array.isArray(list) ? list : []);
    setLoaded(true);
    return list;
  }, []);
  useEffect(() => {
    reload();
    const api = checkLibraryApi();
    const off =
      api && typeof api.onChanged === "function"
        ? api.onChanged(() => reload())
        : null;
    return () => {
      if (typeof off === "function") off();
    };
  }, [reload]);
  return { checks, loaded, reload };
}
