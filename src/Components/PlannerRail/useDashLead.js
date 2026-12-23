import { useEffect, useState } from "react";

/** The Dash Lead's bot (the app's own, so not in `bots.list()`), or null. */
export function useDashLead() {
  const [lead, setLead] = useState(null);
  useEffect(() => {
    const api = window.mainApi && window.mainApi.bots;
    if (!api || !api.listDashTeam) return undefined;
    let live = true;
    Promise.resolve(api.listDashTeam())
      .then((team) => {
        const found = (team || []).find((b) => b && b.role === "dashlead");
        if (live) setLead(found || null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return lead;
}
