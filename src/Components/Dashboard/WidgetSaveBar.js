import React from "react";
import {
  Button,
  Button2,
  SettingsModal,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "./ConfigListRow";
import { fixFirstText, unsavedText } from "../../utils/userConfigValidation";

/**
 * A widget panel's Save bar: what's unsaved (or "Fix N settings first") at
 * the left, then Cancel and Save.
 *
 * - In the edit panel it shows once something changed or fails, small.
 * - In the widget window (`sheet`, DASH-332: the screen map's Widget
 *   Settings board) it's the window's own footer and always there: the
 *   note, then Discard and Save, which wait for a change.
 *
 * Save waits while a changed setting fails (`blocking`).
 */
export const WidgetSaveBar = ({
  sheet = false,
  changes = 0,
  blocking = 0,
  cancelTitle = "Cancel",
  onCancel,
  onSave,
}) => {
  const status = useStatusTokens();
  const { muted, hairline } = useConfigTokens();
  if (!sheet && changes === 0 && blocking === 0) return null;
  const note = (
    <span
      role="status"
      className={`flex-1 text-xs ${blocking ? status.error.icon : muted}`}
    >
      {blocking
        ? fixFirstText(blocking)
        : changes > 0
          ? unsavedText(changes)
          : "No unsaved changes"}
    </span>
  );
  if (sheet) {
    return (
      <div
        role="group"
        aria-label="Unsaved changes"
        data-testid="widget-save-bar"
        className="flex-shrink-0"
      >
        <SettingsModal.Footer note={note}>
          <Button2
            title={cancelTitle}
            onClick={onCancel}
            disabled={changes === 0}
          />
          <Button
            title="Save"
            onClick={onSave}
            disabled={blocking > 0 || changes === 0}
          />
        </SettingsModal.Footer>
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-label="Unsaved changes"
      data-testid="widget-save-bar"
      className={`flex-shrink-0 flex flex-row items-center gap-2 px-4 py-3 border-t ${hairline}`}
    >
      {note}
      <Button2 title={cancelTitle} size="sm" onClick={onCancel} />
      <Button title="Save" size="sm" onClick={onSave} disabled={blocking > 0} />
    </div>
  );
};

export default WidgetSaveBar;
