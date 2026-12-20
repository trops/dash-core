import React, { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { Button, Button2, SettingsModal } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

/**
 * Where a Settings page's Save / Discard goes (DASH-298): the Settings
 * window (AppSettingsModal) has one footer, and a page on the columns
 * layout puts its note and its buttons in it, beside Done, instead of a
 * second bar of its own. The window provides `{ note, actions }`, the two
 * DOM nodes of its footer (null until they're drawn).
 */
export const SettingsFooterSlot = createContext(null);

/**
 * SettingsSaveBar — a page's one Save / Discard (DASH-297, DASH-298): "No
 * unsaved changes" / "Unsaved changes", Discard and Save, with a note at
 * the left. In Settings it goes in the window's footer; anywhere else (a
 * dialog, a test) it's its own SettingsModal.Footer at the foot of the page.
 *
 * @param {node}     note       the line at the left
 * @param {boolean}  dirty
 * @param {boolean}  saving
 * @param {() => *}  onSave
 * @param {() => *}  onDiscard
 * @param {string}   saveLabel  "Save" (or "Create" for a new one)
 * @param {boolean}  canSave    false keeps Save off even when dirty
 * @param {boolean}  canDiscard Discard on even with no changes: it leaves
 *   an edit opened with nothing changed (default: only when dirty)
 * @param {string}   testId     the bar's data-testid
 * @param {string}   statusTestId  the "Unsaved changes" line's
 * @param {boolean}  always     in Settings, show the footer with nothing
 *   to save too (a board that draws it greyed: AI models, DASH-343)
 */
export const SettingsSaveBar = ({
  note = null,
  dirty = false,
  saving = false,
  onSave,
  onDiscard,
  canDiscard = null,
  saveLabel = "Save",
  canSave = true,
  testId = "settings-save-bar",
  statusTestId = "settings-changes",
  always = false,
}) => {
  const slot = useContext(SettingsFooterSlot);
  const { strong, muted } = useConfigTokens();
  const actions = (
    <span className="flex flex-row items-center gap-2" data-testid={testId}>
      <span
        className={`text-sm ${dirty ? strong : muted}`}
        data-testid={statusTestId}
        role="status"
      >
        {dirty ? "Unsaved changes" : "No unsaved changes"}
      </span>
      <Button2
        title="Discard"
        disabled={!(canDiscard == null ? dirty : canDiscard || dirty) || saving}
        onClick={onDiscard}
      />
      <Button
        title={saving ? "Saving…" : saveLabel}
        disabled={!dirty || saving || !canSave}
        onClick={onSave}
      />
    </span>
  );
  if (slot) {
    // In Settings: its footer, once it's drawn — only while there's
    // something to save or say (the Library board has no footer, DASH-317).
    if (!always && !dirty && !saving && !note) return null;
    return (
      <>
        {slot.actions ? createPortal(actions, slot.actions) : null}
        {slot.note && note ? createPortal(note, slot.note) : null}
      </>
    );
  }
  return (
    <SettingsModal.Footer padding="px-7 py-3" note={note}>
      {actions}
    </SettingsModal.Footer>
  );
};

export default SettingsSaveBar;
