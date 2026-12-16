import { useCallback, useEffect, useRef, useState } from "react";
import {
  lastSetupCheck,
  onSetupChanged,
  rememberSetupCheck,
} from "../teamSetupStore";

function botsApi() {
  return typeof window !== "undefined" && window.mainApi
    ? window.mainApi.bots
    : null;
}

// Changes that come together (a bot's save, then its team's) check once.
export const SETTLE_MS = 400;

/**
 * useSetupCheck — a team's Check setup (`bots.checkSetup`) for the Workflow
 * and its Setup panel (DASH-337). It runs on its own, with no button: when
 * the Workflow opens, and again whenever the team's setup changes — a bot
 * or the team's settings saved (teamSetupStore's "change", which the
 * team's bots' saves raise too), a provider added
 * (`dash:provider-installed`), or Settings / Dashboard settings closed
 * (`dash:settings-closed`: the Setup panel's fixes send you there). A change while a check runs checks again
 * after it. The result is kept in teamSetupStore, so the header, the
 * banner, Resume, the Team page's dots and the panel read the same one.
 *
 * @param {string|number} workspaceId
 * @returns {{ check, checking, error, run: () => Promise<object|null> }}
 */
export function useSetupCheck(workspaceId) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(null);
  const [, setSeen] = useState(0);
  const alive = useRef(true);
  const busy = useRef(false);
  const again = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    const api = botsApi();
    if (workspaceId == null) return null;
    if (busy.current) {
      again.current = true;
      return null;
    }
    setError(null);
    if (!api || !api.checkSetup) {
      setError("This version of Dash can't check a setup yet.");
      return null;
    }
    busy.current = true;
    setChecking(true);
    let r = null;
    try {
      r = await api.checkSetup(workspaceId);
      rememberSetupCheck(workspaceId, r);
      if (alive.current) setError(r && r.error ? r.error : null);
    } catch (err) {
      if (alive.current)
        setError((err && err.message) || "Couldn't check the setup.");
    } finally {
      busy.current = false;
      if (alive.current) setChecking(false);
    }
    if (again.current && alive.current) {
      again.current = false;
      return run();
    }
    return r || null;
  }, [workspaceId]);

  useEffect(() => {
    if (workspaceId == null) return undefined;
    run();
    let timer = null;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => alive.current && run(), SETTLE_MS);
    };
    const off = onSetupChanged((id, what) => {
      if (id !== String(workspaceId)) return;
      // A kept check (ours, or the Team page's) only shows; a change checks.
      if (what === "check") setSeen((n) => n + 1);
      else soon();
    });
    window.addEventListener("dash:provider-installed", soon);
    window.addEventListener("dash:settings-closed", soon);
    return () => {
      window.removeEventListener("dash:settings-closed", soon);
      clearTimeout(timer);
      off();
      window.removeEventListener("dash:provider-installed", soon);
    };
  }, [workspaceId, run]);

  return { check: lastSetupCheck(workspaceId), checking, error, run };
}

export default useSetupCheck;
