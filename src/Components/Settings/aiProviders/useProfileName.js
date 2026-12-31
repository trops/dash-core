import { useEffect, useState } from "react";

/** The name of the provider profile a bot uses (DASH-369), or null. */
export function useProfileName(bot) {
  const id = (bot && bot.aiProfile) || null;
  const [found, setFound] = useState(null);
  useEffect(() => {
    const api = window.mainApi && window.mainApi.bots;
    if (!id || !api || !api.getSettings) return undefined;
    let live = true;
    const load = () =>
      Promise.resolve(api.getSettings())
        .then((s) => {
          const all = (s && s.aiResolved && s.aiResolved.profiles) || [];
          if (live) setFound(all.find((p) => p.id === id) || null);
        })
        .catch(() => {});
    load();
    // Renamed in Settings › AI models.
    window.addEventListener("dash:settings-closed", load);
    return () => {
      live = false;
      window.removeEventListener("dash:settings-closed", load);
    };
  }, [id]);
  return found && found.id === id ? found.name : null;
}
