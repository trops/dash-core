import { useEffect, useRef } from "react";

/**
 * Says when Settings or Dashboard settings close (DASH-337): a
 * `dash:settings-closed` window event, so a screen that sent you there to
 * fix something (the Workflow's Setup panel) checks again.
 * @param {boolean} open  either of them is open
 */
export function useSettingsClosedSignal(open) {
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !open && typeof window !== "undefined")
      window.dispatchEvent(new CustomEvent("dash:settings-closed"));
    was.current = !!open;
  }, [open]);
}

export default useSettingsClosedSignal;
