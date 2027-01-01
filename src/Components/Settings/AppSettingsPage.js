import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { SubHeading, Switch } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection } from "../AppPages/ManageLayout";
import { RiskLabel, RiskWhy } from "./risk";
import { SettingsSaveBar } from "./SettingsSaveBar";
import { useSettingsDirty } from "./settingsLeaveGuard";

/**
 * The App settings pages (General, Account, Notifications, MCP Server, AI,
 * Privacy & Security, Profiles) on one flat pattern (DASH-305, the
 * "Settings › General (App)" mockup): the page title, then flat sections
 * with headings and a thin line between them. On/off settings are switch
 * rows, paths and actions are rows with a button on the right, and a page
 * that edits values has one Save / Discard in the Settings footer.
 */

/**
 * AppSettingsPage — the page's title, then its sections, scrolling under
 * the title. `drafts`: the page edits values, so it gets the one Save /
 * Discard (see useDraftPart). `boxed`: a long page, so each section's rows
 * sit in a box, as on Account & app (MCP Server, DASH-372).
 */
export const AppSettingsPage = ({
  title,
  testId,
  drafts = false,
  boxed = false,
  children,
}) => {
  const { strong } = useConfigTokens();
  const embedded = useContext(EmbeddedPage);
  const outerDrafts = useContext(DraftParts);
  // Part of a page that holds several (Account & app, DASH-317): its
  // sections go straight into that page, under its one title and its one
  // Save / Discard.
  if (embedded) {
    return (
      <div
        role="group"
        aria-label={title}
        data-testid={testId}
        className="flex flex-col min-w-0 pb-2"
      >
        <h2 className="text-base font-semibold pt-2 pb-1">{title}</h2>
        {children}
      </div>
    );
  }
  const body = (
    <section
      aria-label={title}
      data-testid={testId}
      className={`flex-1 min-h-0 min-w-0 overflow-y-auto ${boxed ? "px-7" : "px-6"} pt-5 pb-2 ${strong}`}
    >
      {/* The screen map's page heading (DASH-343): dash-react's SubHeading. */}
      <SubHeading as="h1" title={title} padding={false} className="mb-4" />
      <BoxedSections.Provider value={boxed}>{children}</BoxedSections.Provider>
    </section>
  );
  return drafts && !outerDrafts ? <PageDrafts>{body}</PageDrafts> : body;
};

/**
 * Inside it, an AppSettingsPage draws only its sections: a page made of
 * several (Account & app) gives the title and the Save / Discard.
 */
export const EmbeddedPage = createContext(false);

// Inside it, sections sit in boxes though the page stands alone (`boxed`).
const BoxedSections = createContext(false);

/**
 * A section: its heading, then its rows. On a long page (Account & app, MCP
 * Server) its rows sit in a bordered box under the heading, with no lines
 * between the sections (John, 2026-12-24); elsewhere it's flat with a thin
 * line above.
 */
export const SettingsSection = (props) => {
  const embedded = useContext(EmbeddedPage);
  const boxed = useContext(BoxedSections);
  return embedded || boxed ? (
    <BoxedSection {...props} />
  ) : (
    <DetailSection {...props} />
  );
};

const BoxedSection = ({
  title,
  help = null,
  action = null,
  testId,
  label,
  children,
}) => {
  const { muted } = useConfigTokens();
  return (
    <section
      aria-label={label || (typeof title === "string" ? title : undefined)}
      data-testid={testId}
      className="flex flex-col gap-2 pt-2 pb-4 min-w-0"
    >
      <div className="flex flex-col gap-0.5">
        <div className="flex flex-row items-center justify-between gap-3 min-w-0">
          <h3 className="text-sm font-semibold">{title}</h3>
          {action}
        </div>
        {help ? <span className={`text-xs ${muted}`}>{help}</span> : null}
      </div>
      {/* A border and no fill, as the check list's (bot-checks AC14). */}
      <div
        className="flex flex-col gap-3 px-4 py-3 min-w-0"
        style={{
          border: "1px solid var(--hairline-strong)",
          borderRadius: "var(--r-lg)",
        }}
      >
        {children}
      </div>
    </section>
  );
};

/**
 * A row: the label and a one-line explanation on the left, the control
 * (a switch, a button) on the right. Space sets rows apart; only sections
 * have a line (John, 2026-12-24).
 */
export const SettingRow = ({
  label,
  description = null,
  extra = null,
  risk = null,
  riskWhy = "",
  testId,
  children,
}) => {
  const { muted } = useConfigTokens();
  return (
    <div className="flex flex-row items-center gap-4 py-2" data-testid={testId}>
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="text-sm">
          {risk ? <RiskLabel level={risk}>{label}</RiskLabel> : label}
        </span>
        {description ? (
          <span className={`text-sm ${muted}`}>{description}</span>
        ) : null}
        <RiskWhy text={riskWhy} />
        {extra}
      </div>
      {children ? <div className="flex-shrink-0">{children}</div> : null}
    </div>
  );
};

/** An on/off setting: SettingRow with a Switch named by its label. */
export const SwitchRow = ({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  risk = null,
  riskWhy = "",
  testId,
}) => (
  <SettingRow
    label={label}
    description={description}
    risk={risk}
    riskWhy={riskWhy}
    testId={testId}
  >
    <Switch
      checked={!!checked}
      onChange={onChange}
      disabled={disabled}
      ariaLabel={typeof label === "string" ? label : undefined}
    />
  </SettingRow>
);

// ── One Save / Discard for the page ────────────────────────────────────

const DraftParts = createContext(null);

/**
 * The page's edits, from any of its parts: one Save / Discard in the
 * Settings footer, and the unsaved guard (closing Settings or going to
 * another page asks first). AppSettingsPage `drafts` wraps its page in
 * it; a page on ManageLayout's columns wraps itself.
 */
export const PageDrafts = ({ children, alwaysFooter = false }) => {
  // { [id]: { dirty, invalid } } — the parts' state; their save / discard
  // are in refs (new functions every render).
  const [marks, setMarks] = useState({});
  const parts = useRef({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const ctx = useMemo(
    () => ({
      attach: (id, ref) => {
        parts.current[id] = ref;
      },
      detach: (id) => {
        delete parts.current[id];
        setMarks((m) => {
          if (!(id in m)) return m;
          const next = { ...m };
          delete next[id];
          return next;
        });
      },
      mark: (id, dirty, invalid, shown) =>
        setMarks((m) =>
          m[id] &&
          m[id].dirty === dirty &&
          m[id].invalid === invalid &&
          m[id].shown === shown
            ? m
            : { ...m, [id]: { dirty, invalid, shown } },
        ),
    }),
    [],
  );

  const dirtyIds = Object.keys(marks).filter((id) => marks[id].dirty);
  const dirty = dirtyIds.length > 0;
  const invalid = dirtyIds.some((id) => marks[id].invalid);
  // Save / Discard only where something waits for them: a part on screen,
  // or unsaved edits (DASH-305 review).
  const showBar = dirty || Object.keys(marks).some((id) => marks[id].shown);
  useSettingsDirty(dirty);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      for (const id of dirtyIds) {
        const ref = parts.current[id];
        if (ref && ref.current && ref.current.save) await ref.current.save();
      }
    } catch (err) {
      setError((err && err.message) || "That didn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }, [dirtyIds]);

  const discard = () => {
    setError(null);
    Object.values(parts.current).forEach((ref) => {
      if (ref && ref.current && ref.current.discard) ref.current.discard();
    });
  };

  return (
    <DraftParts.Provider value={ctx}>
      {children}
      {showBar || alwaysFooter ? (
        <SettingsSaveBar
          note={
            error ? (
              <span role="alert" data-testid="settings-save-error">
                {error}
              </span>
            ) : null
          }
          dirty={dirty}
          saving={saving}
          canSave={!invalid}
          onSave={save}
          onDiscard={discard}
          always={alwaysFooter}
        />
      ) : null}
    </DraftParts.Provider>
  );
};

/**
 * A part of the page with edits waiting for the page's Save: `dirty`,
 * `invalid` (Save stays off), `shown` (false: off screen, so the footer's
 * Save / Discard show only while it has edits), `save()` (may throw: the
 * footer says so) and `discard()`. Outside an AppSettingsPage with drafts it does nothing.
 */
export function useDraftPart(
  id,
  { dirty, invalid = false, shown = true, save, discard },
) {
  const ctx = useContext(DraftParts);
  const ref = useRef(null);
  ref.current = { save, discard };
  useEffect(() => {
    if (!ctx) return undefined;
    ctx.attach(id, ref);
    return () => ctx.detach(id);
  }, [ctx, id]);
  useEffect(() => {
    if (ctx) ctx.mark(id, !!dirty, !!invalid, !!shown);
  }, [ctx, id, dirty, invalid, shown]);
}

/**
 * A draft of saved values: `value` is the saved values with the edits on
 * top; `set(key, v)` edits one; `dirty` when an edit differs from what's
 * saved; `reset()` drops the edits; `changes` the edited keys only.
 */
export function useDraft(saved) {
  const [edits, setEdits] = useState({});
  const base = saved || {};
  const changes = {};
  Object.keys(edits).forEach((k) => {
    if (edits[k] !== base[k]) changes[k] = edits[k];
  });
  return {
    value: { ...base, ...edits },
    changes,
    dirty: Object.keys(changes).length > 0,
    set: (key, v) => setEdits((e) => ({ ...e, [key]: v })),
    reset: () => setEdits({}),
  };
}

export default AppSettingsPage;
