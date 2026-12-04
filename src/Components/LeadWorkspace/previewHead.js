/**
 * previewHead.js — what the live preview says the widget is (DASH-256).
 *
 * A change to a widget the user has, made in place, updates that widget
 * everywhere it's used: the preview mustn't call it a new widget that's
 * "not in your widgets yet". A new widget, or a change saved as a new one,
 * keeps the new-widget words.
 *
 * @param {object|null} change  the plan's widgetChange ({ mode, displayName })
 * @returns {{ sub: string, approveLabel: string, cellLabel: string }}
 */
export function previewHead(change) {
  if (change && change.mode === "update") {
    return {
      sub: "Update to your widget · goes in everywhere it's used when you say it looks good",
      approveLabel: "Looks good — update it everywhere",
      cellLabel: "your dashboards",
    };
  }
  return {
    sub: "New widget · not in your widgets yet",
    approveLabel: "Looks good — add it to my widgets",
    cellLabel: "your widgets",
  };
}

export default previewHead;
