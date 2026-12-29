import { useCallback, useEffect, useRef, useState } from "react";
import { teamSettings } from "./testModel";

export const stepBuilderApi = () =>
  (typeof window !== "undefined" &&
    window.mainApi &&
    window.mainApi.stepBuilder) ||
  null;

/**
 * What each connection can do: { actions: { [name]: actions }, errors,
 * loading, retry }. Each is looked up once; `retry` asks a failed one again.
 */
export function useActions(connections) {
  const [actions, setActions] = useState({});
  const [errors, setErrors] = useState({});
  const [asking, setAsking] = useState([]);
  const asked = useRef(new Set());
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const look = useCallback(async (name) => {
    const api = stepBuilderApi();
    if (!api || !name || asked.current.has(name)) return;
    asked.current.add(name);
    setAsking((l) => [...l, name]);
    let r;
    try {
      r = (await api.actions(name)) || {};
    } catch (e) {
      r = { error: (e && e.message) || `${name} didn't start.` };
    }
    if (gone.current) return;
    setAsking((l) => l.filter((x) => x !== name));
    if (r.actions) setActions((a) => ({ ...a, [name]: r.actions }));
    setErrors(({ [name]: _was, ...rest }) =>
      r.actions
        ? rest
        : { ...rest, [name]: r.error || `${name} didn't start.` },
    );
  }, []);
  const key = connections.join("\n");
  useEffect(() => {
    key.split("\n").filter(Boolean).forEach(look);
  }, [key, look]);
  const retry = (name) => {
    asked.current.delete(name);
    look(name);
  };
  return { actions, errors, loading: asking.length > 0, retry };
}

/** A team's settings, to fill blanks and a test: teamSettings' rows. */
export function useTeamSettings(workspaceId) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const bots = window.mainApi && window.mainApi.bots;
    if (!bots || !bots.getTeamValues || workspaceId == null) {
      setRows([]);
      return undefined;
    }
    let gone = false;
    Promise.resolve(bots.getTeamValues(String(workspaceId)))
      .then((t) => {
        if (!gone) setRows(teamSettings(t));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [workspaceId]);
  return rows;
}
