import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Button3,
  ButtonIcon3,
  HelpTip,
  SectionLabel,
  SegmentedControl,
  StatusBadge,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection, OverflowMenu } from "./ManageLayout";
import { NameInPlace } from "./FolderDetail";
import { ThemePreview } from "./ThemePreview";
import { PublishThemeModal } from "../Settings/details/PublishThemeModal";
import { SettingsSaveBar } from "../Settings/SettingsSaveBar";
import { HexInput, Swatch } from "../Theme/NewTheme/NewThemeModal";
import { BASE_COLORS, GREY_COLORS } from "../Theme/NewTheme/newThemeDraft";
import { ThemeModel } from "../../Models/ThemeModel";
import { CHANNELS } from "../../utils/themeParts";
import { THEME_CHANNELS, themeColors } from "../../utils/themeStanding";

export const THEMES_NOTE =
  "Edit colours in place. A dashboard without its own theme uses the app theme.";

// How much of the theme's colour backgrounds, cards and panels take.
const STRENGTH_OPTIONS = [
  { value: "subtle", label: "Subtle" },
  { value: "balanced", label: "Balanced" },
  { value: "bold", label: "Bold" },
];
// The ⓘ beside Strength (John, 2026-12-20).
export const STRENGTH_HELP =
  "How much of the theme's primary colour tints backgrounds, cards, panels and lines. Subtle stays close to plain dark or light; Bold is strongly tinted. Buttons and links keep the accent colour either way.";
const strengthOf = (raw) =>
  STRENGTH_OPTIONS.some((o) => o.value === (raw && raw.strength))
    ? raw.strength
    : "balanced";
const VARIANTS = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A theme's swatch (the mockup): its four colours side by side in a square.
 * The colours are the theme's own (data), so they're inline.
 */
/**
 * A theme's four colours as shown: a ThemeModel theme's base shades (a
 * channel left unset still has the colour Dash gives it), else the raw
 * theme's own.
 */
export function shownColors(theme) {
  const cv = (theme && theme.dark && theme.dark.cssValue) || null;
  const raw = themeColors(theme);
  const out = {};
  for (const c of THEME_CHANNELS) {
    const v = (cv && cv[`bg-${c}-500`]) || raw[c];
    if (v) out[c] = v;
  }
  return out;
}

export const ThemeSwatch = ({ theme, size = 22 }) => {
  const { hairline } = useConfigTokens();
  const cs = shownColors(theme);
  const stops = THEME_CHANNELS.map((c) => cs[c]).filter(Boolean);
  const step = stops.length ? 100 / stops.length : 100;
  return (
    <span
      aria-hidden="true"
      data-testid="theme-swatch"
      className={`block flex-shrink-0 border ${hairline} ${
        size > 30 ? "rounded-lg" : "rounded-md"
      }`}
      style={{
        width: size,
        height: size,
        background: stops.length
          ? `linear-gradient(90deg, ${stops
              .map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`)
              .join(", ")})`
          : undefined,
      }}
    />
  );
};

const draftOf = (raw) => {
  const r = raw || {};
  const d = { name: r.name || "", strength: strengthOf(r) };
  for (const c of THEME_CHANNELS) d[c] = r[c] || "";
  return d;
};
const sameDraft = (a, b) =>
  a.name === b.name &&
  a.strength === b.strength &&
  THEME_CHANNELS.every((c) => a[c] === b[c]);

/**
 * ThemeDetail — a theme on Settings › Themes (DASH-304, the mockup). A
 * header — its swatch, "Theme · <kind>", the name renamed in place, Use as
 * app theme (or an App theme badge) and a ··· menu (Change with AI,
 * Duplicate, Publish…, Delete theme…) — then flat sections:
 *
 *   Preview   Dark / Light, drawn in the theme's own colours (with edits)
 *   Palette   its four colours: click one to change it; Edit theme opens
 *             the full editor (every part)
 *   Strength  Subtle / Balanced / Bold
 *   Used by   the app and the dashboards that use it, each with Open
 *
 * The name, colours and strength are saved by the Settings window's one
 * Save / Discard.
 *
 * @param {(theme) => Promise} onSave   the whole raw theme to save
 * @param {(dirty: boolean) => void} onDirtyChange
 * @param {{ current }} controlRef  gets { save(), discard() } for the page
 */
export const ThemeDetail = ({
  row,
  rawTheme = null,
  kind = "yours",
  appVariant = "dark",
  appDashboards = 0,
  workspaces = [],
  appId = null,
  canPublish = false,
  banner = null,
  status = null,
  onSave,
  onUseAsApp = null,
  onChangeWithAi = null,
  onDuplicate = null,
  onRequestDelete = null,
  onEdit = null,
  onOpenWorkspace = null,
  onDirtyChange = null,
  controlRef = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const raw = rawTheme || row.theme || {};
  const saved = draftOf(raw);
  const savedKey = JSON.stringify(saved);
  const [baseline, setBaseline] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [variant, setVariant] = useState(appVariant || "dark");
  const [editing, setEditing] = useState(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const dirty = !sameDraft(draft, baseline);
  const editingRef = useRef(dirty);
  editingRef.current = dirty;
  // A save made here or elsewhere is the new baseline; unsaved edits stay.
  useEffect(() => {
    setBaseline(saved);
    if (!editingRef.current) setDraft(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const dirtyRef = useRef(onDirtyChange);
  dirtyRef.current = onDirtyChange;
  useEffect(() => {
    if (dirtyRef.current) dirtyRef.current(dirty);
  }, [dirty]);
  useEffect(
    () => () => {
      if (dirtyRef.current) dirtyRef.current(false);
    },
    [],
  );

  // The preview and palette show the edits before they're saved.
  const edited = useMemo(
    () => {
      const out = { ...raw, name: draft.name || raw.name };
      if (draft.strength !== strengthOf(raw) || raw.strength) {
        out.strength = draft.strength;
      }
      for (const c of THEME_CHANNELS) if (draft[c]) out[c] = draft[c];
      return out;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedKey, JSON.stringify(draft)],
  );
  const previewTheme = useMemo(() => {
    if (!dirty) return row.theme || {};
    try {
      return ThemeModel(edited);
    } catch (_e) {
      return row.theme || {};
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, edited, row.theme]);
  const colors = shownColors(previewTheme);

  const save = async () => {
    if (!onSave) return false;
    setSaving(true);
    try {
      await onSave({ ...edited, name: draft.name.trim() || raw.name });
      setBaseline(draft);
      setEditing(null);
      return true;
    } catch (_e) {
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => {
    setDraft(baseline);
    setEditing(null);
  };
  if (controlRef) controlRef.current = { save, discard };

  const setColor = (channel, hex) =>
    setDraft((d) => ({ ...d, [channel]: hex }));
  const editingChannel = CHANNELS.find((c) => c.key === editing) || null;

  // The header's other actions: Delete only when it isn't the app theme
  // (another becomes the app theme first); Publish only when it can.
  const actions = [
    onChangeWithAi
      ? {
          label: "Change with AI",
          icon: "wand-magic-sparkles",
          onClick: () => onChangeWithAi(row),
        }
      : null,
    onDuplicate
      ? {
          label: "Duplicate",
          icon: "clone",
          onClick: () => onDuplicate(row.key),
        }
      : null,
    canPublish
      ? {
          label: "Publish…",
          icon: "cloud-arrow-up",
          onClick: () => setPublishOpen(true),
        }
      : null,
    !row.isApp && onRequestDelete
      ? {
          label: "Delete theme…",
          icon: "trash-can",
          danger: true,
          onClick: () => onRequestDelete(row),
        }
      : null,
  ].filter(Boolean);

  const usedText = row.isApp
    ? appDashboards
      ? `The app, and ${plural(appDashboards, "dashboard")} that don't pick their own.`
      : "The app."
    : row.usedBy.length
      ? null
      : "Not used yet.";

  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid="theme-detail-body"
    >
      <div className="flex-1 min-h-0 overflow-y-auto px-7 pt-5 pb-2">
        {banner ? <div className="pb-3">{banner}</div> : null}
        <div
          className="flex flex-row items-center gap-3 pb-4 min-w-0"
          data-testid="theme-header"
        >
          <ThemeSwatch theme={previewTheme} size={40} />
          <div className="flex-1 min-w-0 flex flex-col">
            <SectionLabel text={`Theme · ${kind}`} />
            <NameInPlace
              ariaLabel="Theme name"
              value={draft.name}
              onChange={(v) => setDraft((d) => ({ ...d, name: v }))}
            />
          </div>
          {row.isApp ? (
            <span data-testid="app-theme-badge">
              <StatusBadge state="success" dot={false} label="App theme" />
            </span>
          ) : onUseAsApp ? (
            <Button
              title="Use as app theme"
              size="sm"
              onClick={() => onUseAsApp(row.key)}
            />
          ) : null}
          {/* 1–2 actions are icon buttons; ··· only for 3 or more. */}
          {actions.length >= 3 ? (
            <OverflowMenu items={actions} />
          ) : (
            actions.map((a) => (
              <ButtonIcon3
                key={a.label}
                icon={a.icon}
                ariaLabel={a.label}
                tooltip={a.label}
                danger={!!a.danger}
                className="h-8 w-8"
                onClick={a.onClick}
              />
            ))
          )}
        </div>
        {status ? (
          <span role="status" className={`block pb-3 text-sm ${muted}`}>
            {status}
          </span>
        ) : null}

        <DetailSection
          title="Preview"
          testId="theme-preview-section"
          action={
            <SegmentedControl
              ariaLabel="Preview variant"
              options={VARIANTS}
              value={variant}
              onChange={setVariant}
              size="xs"
            />
          }
        >
          <ThemePreview theme={previewTheme} variant={variant} />
        </DetailSection>

        <DetailSection
          title="Palette"
          testId="theme-palette"
          action={
            onEdit ? (
              <Button3
                title="Edit theme"
                size="sm"
                onClick={() => onEdit(row.key)}
              />
            ) : null
          }
        >
          <div className="flex flex-row flex-wrap gap-3.5">
            {CHANNELS.map((c) => (
              <div
                key={c.key}
                className="flex flex-col items-center gap-1.5 text-xs"
              >
                <Swatch
                  hex={colors[c.key]}
                  size="h-11 w-11"
                  label={`Change ${c.name}`}
                  selected={editing === c.key}
                  onClick={() => setEditing(editing === c.key ? null : c.key)}
                />
                <span>{c.name}</span>
              </div>
            ))}
          </div>
          {editingChannel ? (
            <div
              className={`flex flex-col gap-2 border-t pt-3 ${hairline}`}
              data-testid="color-edit"
            >
              <span className={`text-xs ${muted}`}>
                {`${editingChannel.name}: ${editingChannel.use}`}
              </span>
              <div className="flex flex-row flex-wrap gap-1.5">
                {(editingChannel.key === "neutral"
                  ? GREY_COLORS
                  : BASE_COLORS
                ).map((hex) => (
                  <Swatch
                    key={hex}
                    hex={hex}
                    selected={draft[editingChannel.key] === hex}
                    onClick={() => setColor(editingChannel.key, hex)}
                  />
                ))}
              </div>
              <HexInput
                key={editingChannel.key}
                initial={colors[editingChannel.key] || ""}
                onUse={(hex) => setColor(editingChannel.key, hex)}
              />
            </div>
          ) : (
            <span className={`text-xs ${muted}`}>
              Click a colour to change it.
            </span>
          )}
        </DetailSection>

        <DetailSection
          title={
            <span className="flex flex-row items-center gap-1.5">
              Strength
              <HelpTip title="Strength">{STRENGTH_HELP}</HelpTip>
            </span>
          }
          label="Strength"
          testId="theme-strength"
        >
          <span className="self-start">
            <SegmentedControl
              ariaLabel="Strength"
              options={STRENGTH_OPTIONS}
              value={draft.strength}
              onChange={(strength) => setDraft((d) => ({ ...d, strength }))}
              size="xs"
            />
          </span>
        </DetailSection>

        <DetailSection title="Used by" testId="theme-used-by">
          {usedText ? <span className="text-sm">{usedText}</span> : null}
          {row.usedBy.length ? (
            <div className="flex flex-col">
              {row.usedBy.map((u) => {
                const ws = workspaces.find((w) => w.id === u.workspaceId);
                return (
                  <div
                    key={u.workspaceId}
                    data-testid="theme-used-by-row"
                    className={`flex flex-row items-center gap-2.5 py-1.5 border-b text-sm ${hairline}`}
                  >
                    <span className="flex-1 min-w-0 truncate">
                      {u.workspaceName}
                    </span>
                    {ws && onOpenWorkspace ? (
                      <Button3
                        title="Open"
                        size="sm"
                        onClick={() => onOpenWorkspace(ws)}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </DetailSection>
      </div>
      <SettingsSaveBar
        note={THEMES_NOTE}
        dirty={dirty}
        saving={saving}
        canSave={!!draft.name.trim()}
        onSave={save}
        onDiscard={discard}
        testId="themes-save-bar"
        statusTestId="themes-changes"
      />
      {canPublish ? (
        <PublishThemeModal
          isOpen={publishOpen}
          setIsOpen={setPublishOpen}
          appId={appId}
          themeKey={row.key}
          themeName={row.name}
        />
      ) : null}
    </div>
  );
};

export default ThemeDetail;
