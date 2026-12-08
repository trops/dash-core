import React, { useEffect, useRef, useState } from "react";
import {
  Button3,
  ButtonIcon3,
  DropdownPanel,
  FontAwesomeIcon,
  InputText,
  SectionLabel,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { IconPicker } from "../Settings/details/IconPicker";
import { DetailSection } from "./ManageLayout";
import { SettingsSaveBar } from "../Settings/SettingsSaveBar";
import { folderIcon } from "../../utils/dashboardFolders";

/** The list's footer line on Settings › Dashboards (the mockup). */
export const DASHBOARDS_NOTE =
  "Click a folder to rename or delete it. Click a dashboard for its settings.";

/**
 * The 40px square in a detail header (the mockup): an outlined icon. With
 * `onClick` it's a button (a folder's: change its icon).
 */
export const HeaderIcon = ({ icon, onClick = null, label }) => {
  const { muted, hairline } = useConfigTokens();
  const cls = `flex-shrink-0 flex items-center justify-center h-10 w-10 rounded-lg border text-lg ${hairline} ${muted}`;
  return onClick ? (
    <button
      type="button"
      className={cls}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <FontAwesomeIcon icon={icon} />
    </button>
  ) : (
    <span aria-hidden="true" className={cls}>
      <FontAwesomeIcon icon={icon} />
    </span>
  );
};

/**
 * The name in a detail header, renamed in place (the mockup): it reads as
 * the title and is a field. Saved with the window's Save.
 */
export const NameInPlace = ({ value, onChange, ariaLabel, autoFocus }) => (
  <InputText
    ariaLabel={ariaLabel}
    value={value}
    onChange={onChange}
    title="Click to rename"
    autoFocus={autoFocus}
    // dash-react's heading field (DASH-284): no well, no edge until
    // hovered; focus keeps its ring.
    data-variant="heading"
    height="h-9"
    padding="px-1"
    inputClassName="text-xl font-semibold -ml-1"
  />
);

const draftOf = (folder) => ({
  name: (folder && folder.name) || "",
  icon: folderIcon(folder),
});

/**
 * FolderDetail — a folder on Settings › Dashboards (DASH-301, the mockup):
 * a header ("Folder", its name renamed in place, its icon — click it to
 * change it — and a trash icon), then "Dashboards in it", each with Open.
 * Deleting it keeps its dashboards: they move to Not in a folder. Edits
 * are saved by the Settings window's one Save / Discard.
 *
 * `isNew` is a folder being made (New folder): Save says Create.
 *
 * @param {(folder) => Promise} onSave   the folder to save
 * @param {(dirty: boolean) => void} onDirtyChange
 * @param {{ current }} controlRef  gets { save(), discard() } for the page
 */
export const FolderDetail = ({
  folder = null,
  isNew = false,
  dashboards = [],
  onSave,
  onDelete = null,
  onOpenDashboard = null,
  onCancelNew = null,
  onDirtyChange = null,
  controlRef = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const saved = draftOf(folder);
  const savedKey = `${saved.name}\n${saved.icon}`;
  const [baseline, setBaseline] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const [pickingIcon, setPickingIcon] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const dirty =
    isNew || draft.name !== baseline.name || draft.icon !== baseline.icon;
  const editing = useRef(dirty);
  editing.current = dirty;
  // A save made here or elsewhere is the new baseline; unsaved edits stay.
  useEffect(() => {
    setBaseline(saved);
    if (!editing.current) setDraft(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  // A new folder isn't "unsaved changes" until it has a name.
  const reported = isNew ? !!draft.name.trim() : dirty;
  useEffect(() => {
    if (dirtyRef.current) dirtyRef.current(reported);
  }, [reported]);
  useEffect(
    () => () => {
      if (dirtyRef.current) dirtyRef.current(false);
    },
    [],
  );

  const save = async () => {
    if (!draft.name.trim()) {
      setError("Give the folder a name.");
      return false;
    }
    setSaving(true);
    setError(null);
    // Older folders keep their icon in `folder`; it's saved as `icon` now.
    const { folder: _oldIcon, ...kept } = folder || {};
    const next = isNew
      ? { id: Date.now(), name: draft.name.trim(), icon: draft.icon }
      : { ...kept, name: draft.name.trim(), icon: draft.icon };
    try {
      await onSave(next);
      setBaseline({ ...draft, name: next.name });
      return true;
    } catch (_e) {
      setError("Couldn't save the folder. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(baseline);
    setError(null);
  };
  if (controlRef) controlRef.current = { save, discard };

  return (
    <div className="flex flex-col flex-1 min-h-0" data-testid="folder-detail">
      <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
        <div
          className="flex flex-row items-center gap-3 pb-4 min-w-0"
          data-testid="folder-header"
        >
          <div className="relative">
            <HeaderIcon
              icon={draft.icon}
              label="Change icon"
              onClick={() => setPickingIcon((v) => !v)}
            />
            <DropdownPanel
              isOpen={pickingIcon}
              onClose={() => setPickingIcon(false)}
              position="absolute left-0 top-full mt-1"
              align="left"
              width="w-96"
            >
              <div className="p-2" data-testid="folder-icon-picker">
                <IconPicker
                  selectedIcon={draft.icon}
                  onSelectIcon={(icon) => {
                    setDraft((d) => ({ ...d, icon }));
                    setPickingIcon(false);
                  }}
                  allWhenSearching
                  suggestedLimit={24}
                  gridClassName="grid grid-cols-8 gap-2"
                />
              </div>
            </DropdownPanel>
          </div>
          <div className="flex-1 min-w-0 flex flex-col">
            <SectionLabel text={isNew ? "New folder" : "Folder"} />
            <NameInPlace
              ariaLabel="Folder name"
              value={draft.name}
              autoFocus={isNew}
              onChange={(v) => setDraft((d) => ({ ...d, name: v }))}
            />
          </div>
          {!isNew && onDelete ? (
            <ButtonIcon3
              icon="trash"
              variant="outline"
              ariaLabel="Delete folder"
              tooltip="Delete folder"
              danger
              onClick={() => onDelete(folder)}
            />
          ) : null}
        </div>
        {error ? (
          <span
            role="alert"
            className={`block pb-3 text-sm ${status.error.icon}`}
          >
            {error}
          </span>
        ) : null}

        {isNew ? (
          <DetailSection title="Dashboards in it" testId="folder-dashboards">
            <span className={`text-sm ${muted}`}>
              Create it, then pick it as a dashboard&apos;s Folder.
            </span>
          </DetailSection>
        ) : (
          <DetailSection title="Dashboards in it" testId="folder-dashboards">
            {dashboards.length ? (
              <div className="flex flex-col">
                {dashboards.map((ws) => (
                  <div
                    key={ws.id}
                    data-testid="folder-dashboard-row"
                    className={`flex flex-row items-center gap-2.5 py-1.5 border-b text-sm ${hairline}`}
                  >
                    <span className="flex-1 min-w-0 truncate">
                      {ws.name || "Untitled"}
                    </span>
                    {onOpenDashboard ? (
                      <Button3
                        title="Open"
                        size="sm"
                        ariaLabel={`Open ${ws.name || "Untitled"}`}
                        onClick={() => onOpenDashboard(ws)}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <span className={`text-sm ${muted}`}>
                Nothing in it yet. Pick it as a dashboard&apos;s Folder, or drag
                a dashboard onto it.
              </span>
            )}
            <span className={`text-xs ${muted}`}>
              Deleting a folder keeps its dashboards; they move to Not in a
              folder.
            </span>
          </DetailSection>
        )}
      </div>
      <SettingsSaveBar
        note={DASHBOARDS_NOTE}
        dirty={reported}
        saving={saving}
        saveLabel={isNew ? "Create" : "Save"}
        canSave={!!draft.name.trim()}
        onSave={save}
        onDiscard={() => {
          discard();
          if (isNew && onCancelNew) onCancelNew();
        }}
        testId="dashboards-save-bar"
        statusTestId="dashboards-changes"
      />
    </div>
  );
};

export default FolderDetail;
