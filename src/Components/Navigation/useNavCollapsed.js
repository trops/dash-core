import { useEffect, useRef, useState } from "react";

/**
 * Whether the left nav is narrow (John, 2027-01-01): a dashboard is like a
 * full-screen app, so opening one from the home screen narrows the nav, and
 * going home opens it again. Between, it stays as the user puts it, also from
 * one dashboard to the next.
 *
 * @param {*} shownId  the dashboard shown; null on the home screen
 * @returns {[boolean, function]}
 */
export function useNavCollapsed(shownId) {
  const inDashboard = shownId !== null && shownId !== undefined;
  const [collapsed, setCollapsed] = useState(inDashboard);
  const was = useRef(inDashboard);
  useEffect(() => {
    if (was.current === inDashboard) return;
    was.current = inDashboard;
    setCollapsed(inDashboard);
  }, [inDashboard]);
  return [collapsed, setCollapsed];
}
