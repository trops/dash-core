/**
 * useWidgetSwap.js — swaps the selected widget for another while the
 * dashboard is edited (layout-builder-hybrid PRD, US-013). Everything is
 * staged like any other edit: Save keeps it, Cancel puts it back.
 */
import { useContext, useEffect, useMemo, useState } from "react";
import { AppContext } from "../../Context/App/AppContext";
import { ComponentManager } from "../../ComponentManager";
import { pickWidgetDisplayName } from "../../utils/widgetIdentity";
import { refreshCopy } from "../../utils/refreshCopyDefaults";
import { reconcileWorkspaceAfterLayoutChange } from "../../utils/workspaceReconciliation";
import { swapConnections } from "../../utils/swapConnections";
import {
  MAIN,
  SIDEBAR,
  itemAt,
  pickFor,
  pickOptions,
  swapWidget,
  undoSwap,
  widgetLinks,
} from "../../utils/widgetSwap";

const configOf = (item) =>
  item && item.component ? ComponentManager.config(item.component, item) : null;
const NO_LINKS = { sends: [], hears: [], total: 0 };

/** Where the selected widget is: a page's id, "main" or "sidebar". */
export function placeOf(selection, workspace, pageId) {
  if (selection && selection.scope === "sidebar") return SIDEBAR;
  return ((workspace && workspace.pages) || []).length ? pageId : MAIN;
}

/**
 * @param {object} args
 *   workspace, selection, pageId (the page shown), bots (its team)
 *   editing   false once the edit ends: the swaps made in it are forgotten
 *   stage(ws) stages an edit of the whole dashboard
 *   select(fn) changes the selection
 */
export function useWidgetSwap({
  workspace,
  selection,
  pageId,
  bots,
  editing,
  stage: stageEdit,
  select,
}) {
  const stage = (ws) => stageEdit(reconcileWorkspaceAfterLayoutChange(ws));
  // The last swap of each widget in this edit, by place and item id.
  const [records, setRecords] = useState({});
  useEffect(() => {
    if (!editing) setRecords({});
  }, [editing]);

  const isWidget = !!editing && !!selection && selection.kind === "widget";
  const place = placeOf(selection, workspace, pageId);
  const item = isWidget
    ? itemAt(workspace, place, selection.uuid ?? selection.id)
    : null;
  const key = item ? `${place}|${item.id}` : null;
  const links = useMemo(
    () =>
      item ? widgetLinks(workspace, { place, item, configOf, bots }) : NO_LINKS,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspace, place, item, bots],
  );

  const { providers: appProviders, providersLoaded } =
    useContext(AppContext) || {};
  const choosing = !!item && !!selection.swap;
  const connections = useMemo(
    () =>
      swapConnections({
        workspace,
        item: choosing ? item : null,
        configOf,
        appProviders,
        providersLoaded,
      }),
    [workspace, item, choosing, appProviders, providersLoaded],
  );

  const nameOf = (x) => {
    // A receiver ({ place, id }) or an item.
    const it =
      x && x.place !== undefined ? itemAt(workspace, x.place, x.id) : x;
    return it ? pickWidgetDisplayName(it, configOf(it)) : "";
  };
  const setRecord = (record) =>
    setRecords((all) => ({ ...all, [key]: record }));

  const swapTo = (component) => {
    const config = ComponentManager.config(component);
    if (!item || !config) return false;
    const done = swapWidget(workspace, {
      place,
      id: item.id,
      component,
      config,
      links,
      packageId: config._sourcePackage || config.packageId || null,
      refresh: (it) => refreshCopy(it, configOf),
    });
    if (!done) return false;
    stage(done.workspace);
    setRecord({ ...done.record, was: nameOf(item) });
    select((sel) =>
      sel
        ? { ...sel, uuid: done.record.uuid, swap: false, openTab: "widget" }
        : sel,
    );
    return true;
  };

  const record = key ? records[key] : null;
  // Gone once the widget here is another again (a Change, or a new swap).
  const live = record && item && item.component === record.to ? record : null;

  return {
    choosing,
    links,
    connections,
    component: item ? item.component : null,
    open: () => select((sel) => (sel ? { ...sel, swap: true } : sel)),
    keep: () => select((sel) => (sel ? { ...sel, swap: false } : sel)),
    swapTo,
    made: live
      ? {
          record: live,
          was: live.was,
          nameOf,
          options: (lost) => pickOptions(workspace, live, lost, configOf),
          onPick: (rowKey, option) => {
            const next = pickFor(workspace, live, rowKey, option);
            stage(next.workspace);
            setRecord(next.record);
          },
          onUndo: () => {
            const next = undoSwap(workspace, live);
            setRecord(null);
            if (!next) return;
            stage(next);
            select((sel) => (sel ? { ...sel, uuid: live.before.uuid } : sel));
          },
        }
      : null,
  };
}
