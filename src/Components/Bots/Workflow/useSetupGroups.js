import { useMemo } from "react";
import { offBotsOf, setupGroups } from "./setupPanelView";

/**
 * useSetupGroups — the Setup panel's groups, with whether each step's bot is
 * on. `needGroups` leaves that out: a dry run asks for what a step is
 * missing. `paused`: the whole team is, and has Resume for that.
 */
export function useSetupGroups({ check, line, status, paused, pausedIds }) {
  const needGroups = useMemo(
    () => setupGroups({ check, line, status }),
    [check, line, status],
  );
  const groups = useMemo(
    () =>
      paused ? needGroups : setupGroups({ check, line, status, pausedIds }),
    [check, line, status, paused, pausedIds, needGroups],
  );
  return { groups, needGroups, offCount: offBotsOf(groups).length };
}
