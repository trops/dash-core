import React, { useEffect, useMemo, useRef, useState } from "react";
import { ComponentManager } from "../../../ComponentManager";
import { registryInstallArgs } from "../../../hooks/useRegistrySearch";
import { withPlaceLayout } from "../WidgetSheet";
import { AddGallery } from "./AddGallery";
import { AddConfigure } from "./AddConfigure";
import { installedKeyFor, placeWidget, withListen } from "./addFlows";
import { previewGhost, useOpenPicker } from "./addFlowStore";

/** The shown page as a workspace, and where it lives on the dashboard. */
export function pageOf(dashboard, pageId) {
  if (!dashboard) return null;
  const pages = dashboard.pages || [];
  if (!pages.length) {
    return {
      workspace: { ...dashboard, layout: dashboard.layout || [] },
      where: { root: true },
    };
  }
  const page =
    pages.find((p) => p && String(p.id) === String(pageId)) || pages[0];
  return {
    workspace: { ...dashboard, layout: page.layout || [] },
    where: { pageId: page.id },
  };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * useAddFlows — the add flows for DashboardStage (DASH-315): the gallery
 * and the Try step, opened by `dash:add-widget` ({ workspaceId, open:
 * "gallery" | "configure" | "install", query?, tab?, cell?, widgetKey?,
 * settings?, registry? }) from an empty cell's picker, the lead's
 * suggestions and the gallery itself. Add places the widget on the shown
 * page and saves the dashboard straight away, as the widget menu's Remove
 * does.
 *
 * @returns {{ addInPlace: object|null, modals: React.ReactNode }}
 *   addInPlace: AddInPlaceContext's value (null while editing)
 */
export function useAddFlows({
  dashboard,
  pageId,
  enabled,
  canSave,
  save,
  openProviders,
}) {
  const [flow, setFlow] = useState(null);
  const [, setOpenPicker] = useOpenPicker();
  const ref = useRef(null);
  ref.current = { dashboard, enabled };
  useEffect(() => {
    const on = (e) => {
      const d = (e && e.detail) || {};
      const { dashboard: ws, enabled: on } = ref.current;
      if (!on || !ws) return;
      if (d.workspaceId != null && String(d.workspaceId) !== String(ws.id))
        return;
      if (d.open === "gallery") {
        setFlow({
          kind: "gallery",
          query: d.query || "",
          tab: d.tab || "widgets",
          cell: d.cell || null,
          seq: Date.now(),
        });
      } else if (d.open === "configure" && d.widgetKey) {
        setFlow({
          kind: "configure",
          widgetKey: d.widgetKey,
          cell: d.cell || null,
          settings: d.settings || null,
          seq: Date.now(),
        });
      } else if (d.open === "install" && d.registry) {
        installAndTry(d.registry, d.cell || null);
      }
    };
    window.addEventListener("dash:add-widget", on);
    return () => window.removeEventListener("dash:add-widget", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Another dashboard, or edit mode: the flows close.
  const shownId = dashboard ? dashboard.id : null;
  useEffect(() => {
    setFlow(null);
  }, [shownId, enabled]);

  const notify = (type, title, message = "") =>
    window.dispatchEvent(
      new CustomEvent("dash:notify", {
        detail: { type, title, message, duration: 6000 },
      }),
    );

  // Install and try: install its package, then Try with your data.
  async function installAndTry(registryWidget, cell) {
    const api = window.mainApi && window.mainApi.widgets;
    if (!api || !api.install) return;
    const { scopedId, resolvedUrl } = registryInstallArgs(registryWidget);
    try {
      await api.install(scopedId, resolvedUrl);
    } catch (err) {
      notify(
        "error",
        `Couldn't install ${registryWidget.name || scopedId}`,
        (err && err.message) || "",
      );
      return;
    }
    // Its widgets register a moment after the install.
    for (let i = 0; i < 20; i++) {
      const key = installedKeyFor(
        ComponentManager.map(),
        registryWidget,
        scopedId,
      );
      if (key) {
        setFlow({ kind: "configure", widgetKey: key, cell, seq: Date.now() });
        return;
      }
      await wait(250);
    }
    notify("warning", `Installed ${registryWidget.name || scopedId}`);
  }

  const page = useMemo(() => pageOf(dashboard, pageId), [dashboard, pageId]);

  const add = (o) => {
    if (!page || !canSave) return;
    const placed = placeWidget(page.workspace, {
      ...o,
      dashboardId: dashboard.id,
    });
    if (!placed) {
      notify(
        "error",
        "Couldn't add it",
        "The dashboard has no grid to put it in.",
      );
      return;
    }
    const ws = o.listen
      ? withListen(placed.workspace, placed.item, o.listen)
      : placed.workspace;
    setFlow(null);
    setOpenPicker(null);
    previewGhost.set(null);
    save(withPlaceLayout(dashboard, page.where, ws));
  };

  const close = () => {
    setFlow(null);
    setOpenPicker(null);
  };

  let modals = null;
  if (flow && enabled && dashboard && flow.kind === "gallery") {
    modals = (
      <AddGallery
        key={flow.seq}
        dashboard={dashboard}
        request={flow}
        onAdd={(widgetKey, cell) =>
          setFlow({
            kind: "configure",
            widgetKey,
            cell,
            from: flow,
            seq: Date.now(),
          })
        }
        onInstall={(w, cell) => installAndTry(w, cell)}
        onConnect={() => openProviders()}
        onBuild={(text, cell) => {
          close();
          window.dispatchEvent(
            new CustomEvent("dash:open-workspace", {
              detail: cell
                ? { cell: { ...cell, workspaceId: dashboard.id }, draft: text }
                : {
                    key: "role:dashlead",
                    making: {
                      kind: "widget",
                      target: {
                        id: String(dashboard.id),
                        name: dashboard.name || "",
                      },
                    },
                    draft: text,
                  },
            }),
          );
        }}
        onDescribeBot={() => {
          close();
          window.dispatchEvent(
            new CustomEvent("dash:open-workspace", {
              detail: {
                key: "role:dashlead",
                making: {
                  kind: "bot",
                  target: {
                    id: String(dashboard.id),
                    name: dashboard.name || "",
                  },
                },
                way: "ai",
              },
            }),
          );
        }}
        onClose={close}
      />
    );
  } else if (
    flow &&
    enabled &&
    dashboard &&
    flow.kind === "configure" &&
    page
  ) {
    modals = (
      <AddConfigure
        key={flow.seq}
        dashboard={dashboard}
        page={page.workspace}
        request={flow}
        onAdd={add}
        onBack={() =>
          setFlow({
            ...(flow.from || { kind: "gallery", query: "", tab: "widgets" }),
            kind: "gallery",
            cell: flow.cell,
            seq: Date.now(),
          })
        }
        onClose={close}
        onConnect={() => openProviders()}
      />
    );
  }

  const addInPlace = useMemo(
    () =>
      enabled && dashboard ? { workspaceId: dashboard.id, dashboard } : null,
    [enabled, dashboard],
  );
  return { addInPlace, modals };
}

export default useAddFlows;
