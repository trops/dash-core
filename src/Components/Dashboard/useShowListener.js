import { useEffect, useRef } from "react";
import { pageThatHears, SHOW_LISTENER } from "../../utils/showListener";

/**
 * Goes to the page whose widget listens to an event sent with `show: true`
 * (useWidgetEvents), for the dashboard that's open. Never while editing.
 */
export function useShowListener({ workspaceId, pages, pageId, editing, go }) {
  const now = useRef(null);
  now.current = { workspaceId, pages, pageId, editing, go };
  useEffect(() => {
    const onShow = (e) => {
      const at = now.current;
      const { workspaceId: of, event } = e.detail || {};
      if (at.editing || of == null || String(of) !== String(at.workspaceId))
        return;
      const to = pageThatHears(at.pages(), at.pageId, event);
      if (to) at.go(to);
    };
    window.addEventListener(SHOW_LISTENER, onShow);
    return () => window.removeEventListener(SHOW_LISTENER, onShow);
  }, []);
}
