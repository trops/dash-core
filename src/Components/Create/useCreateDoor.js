import React, { useEffect, useRef, useState } from "react";
import { CreateWindow } from "./CreateWindow";

/**
 * useCreateDoor — DashboardStage's Create window (lead-workspace release 8):
 * what's open, `dash:open-create` heard, and the window drawn over
 * whatever opened it (Settings, the layout editor). `open(detail)` is also
 * what a `dash:open-workspace` with `making` or `cell` turns into. Drawn
 * last among the stage's windows, so it opens over Settings and the editor.
 *
 * @returns {{ open: (detail) => void, close: () => void, request,
 *   render: (props) => React.ReactNode }}
 */
export function useCreateDoor({ activePageRef = null } = {}) {
  const [request, setRequest] = useState(null);
  // An empty cell on the main grid is on the page being edited.
  const cellOf = (c) => {
    if (!c || c.gridItemId == null || !c.cellNumber) return null;
    const scope = c.scope || "main";
    const pageId =
      c.pageId != null
        ? c.pageId
        : scope === "main" && activePageRef
          ? activePageRef.current
          : null;
    return { ...c, scope, pageId };
  };
  const open = (d = {}) =>
    setRequest({
      making: d.making && typeof d.making === "object" ? d.making : null,
      cell: cellOf(d.cell),
      draft: typeof d.draft === "string" ? d.draft.slice(0, 4000) : "",
      // A door that brings words (even none yet: the Widget Builder's Ask
      // the Dash team) opens on Ask AI.
      way:
        d.way === "ai" || typeof d.draft === "string"
          ? "ai"
          : ["registry", "blank"].includes(d.way)
            ? d.way
            : null,
      onMade: typeof d.onMade === "function" ? d.onMade : null,
      // A Workflow check step's + New check (DASH-350): the check it makes.
      onCheckMade: typeof d.onCheckMade === "function" ? d.onCheckMade : null,
      // A registry bot to review (Dashboard settings › Team, DASH-334).
      registryRef:
        typeof d.registryRef === "string" && d.registryRef
          ? d.registryRef
          : null,
      seq: Date.now(),
    });
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const onOpen = (e) => openRef.current((e && e.detail) || {});
    window.addEventListener("dash:open-create", onOpen);
    return () => window.removeEventListener("dash:open-create", onOpen);
  }, []);
  const close = () => setRequest(null);
  const render = (props) =>
    request ? (
      <CreateWindow
        key={request.seq}
        request={request}
        onClose={close}
        {...props}
      />
    ) : null;
  return { open, close, request, render };
}

export default useCreateDoor;
