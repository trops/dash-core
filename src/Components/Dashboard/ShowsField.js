import React, { useEffect, useState } from "react";
import { FormField, SelectInput } from "@trops/dash-react";
import {
  linkResults,
  resultsBotOf,
  showsOptions,
} from "../../utils/resultsLink";

/** This dashboard's bots (bots.list, those on its team); [] meanwhile. */
export function useDashboardBots(workspaceId) {
  const [bots, setBots] = useState([]);
  useEffect(() => {
    const api = typeof window !== "undefined" && window.mainApi?.bots;
    if (!api || !api.list || workspaceId == null) return undefined;
    let alive = true;
    Promise.resolve(api.list())
      .then((list) => {
        if (!alive) return;
        setBots(
          (Array.isArray(list) ? list : []).filter(
            (b) =>
              b &&
              b.workspaceId != null &&
              String(b.workspaceId) === String(workspaceId),
          ),
        );
      })
      .catch(() => alive && setBots([]));
    return () => {
      alive = false;
    };
  }, [workspaceId]);
  return bots;
}

/**
 * Settings › **Shows** (DASH-332, call 3 A): which bot's result the widget
 * shows, e.g. "Mail summarizer's result", or "Nothing yet". It's the
 * widget's showResult listener — the same link Dashboard settings › Wiring
 * lists (utils/resultsLink.js) — so it waits for Save like every widget
 * edit (`onUpdate(item, workspace)`).
 *
 * @param {object} item       the widget's layout item
 * @param {object} workspace  its page's workspace
 * @param {(item: object, workspace: object) => void} onUpdate
 */
export const ShowsField = ({ item, workspace, onUpdate }) => {
  const bots = useDashboardBots(workspace ? workspace.id : null);
  if (!item || !workspace) return null;
  const current = resultsBotOf(item) || "";
  const options = showsOptions(bots);
  // A bot that's no longer on the team still shows as picked.
  if (current && !options.some((o) => o.value === current)) {
    options.unshift({ value: current, label: "A bot not on this dashboard" });
  }
  const pick = (value) => {
    if ((value || "") === current) return;
    const bot = value ? bots.find((b) => String(b.id) === value) : null;
    if (value && !bot) return;
    const next = linkResults(workspace, item, bot);
    if (onUpdate) onUpdate(next.item, next.workspace);
  };
  return (
    <div className="flex flex-col gap-1" data-setting="shows">
      <FormField label="Shows">
        <SelectInput
          ariaLabel="Shows"
          value={current}
          onChange={pick}
          options={options}
        />
      </FormField>
    </div>
  );
};

export default ShowsField;
