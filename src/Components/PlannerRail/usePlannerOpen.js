import { useEffect, useState } from "react";

const OPEN_KEY = "dash:plannerRail:open";

function readOpen() {
  try {
    return window.localStorage.getItem(OPEN_KEY) === "1";
  } catch (_e) {
    return false;
  }
}

/** Whether the Planner rail is open, kept per device (DASH-291). */
export function usePlannerOpen() {
  const [open, setOpen] = useState(readOpen);
  useEffect(() => {
    try {
      window.localStorage.setItem(OPEN_KEY, open ? "1" : "0");
    } catch (_e) {
      // private window: it just isn't remembered
    }
  }, [open]);
  return [open, setOpen];
}

/** The window's width, live. */
export function useWindowWidth() {
  const [w, setW] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1600,
  );
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

/** The rail's width: 400, narrower in a small window (never under 320). */
export function railWidth(windowWidth) {
  return Math.round(Math.min(400, Math.max(320, windowWidth * 0.32)));
}

/**
 * A clicked OS notification (mainApi.bots.takeOpenRequest, moved from
 * dash-electron's AssistantDock): `onRequest({ botId })` — a window
 * reopened for the click takes it once mounted; an open one is told.
 */
export function useNotificationRequests(onRequest) {
  useEffect(() => {
    const b =
      typeof window !== "undefined" && window.mainApi
        ? window.mainApi.bots
        : null;
    if (!b || typeof b.takeOpenRequest !== "function") return undefined;
    let alive = true;
    const take = async () => {
      try {
        const req = await b.takeOpenRequest();
        if (req && alive) onRequest({ botId: req.botId || null });
      } catch (_e) {
        // Nothing to open.
      }
    };
    take();
    const id = b.onOpenRequest ? b.onOpenRequest(take) : null;
    return () => {
      alive = false;
      if (id != null && b.removeListener) b.removeListener(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
