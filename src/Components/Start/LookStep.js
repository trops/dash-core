import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Button2,
  Card,
  FontAwesomeIcon,
  SegmentedControl,
  ThemeContext,
  useStatusTokens,
} from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { openCreate } from "../../utils/openCreate";
import { browseRegistry } from "./browseRegistry";

/** The registry's themes offered here; `colors` is their picture. */
export const THEMES = [
  {
    name: "Evergreen Pine",
    ref: "trops/evergreen-pine",
    colors: ["#10b981", "#14b8a6", "#84cc16"],
  },
  {
    name: "Nordic Frost",
    ref: "trops/nordic-frost",
    colors: ["#0ea5e9", "#64748b", "#3b82f6"],
  },
  {
    name: "Dracula Night",
    ref: "trops/dracula-night",
    colors: ["#a855f7", "#ec4899", "#06b6d4"],
  },
  {
    name: "Copper Canyon",
    ref: "trops/copper-canyon",
    colors: ["#f97316", "#f59e0b", "#ef4444"],
  },
];

const keyNamed = (themes, name) =>
  Object.keys(themes || {}).find((k) => (themes[k] || {}).name === name) ||
  null;

/**
 * LookStep — step 1: light or dark, and a theme from the registry installed
 * and used in one click. One installed from the registry or made with Create
 * your own is used too.
 *
 * @param {React.ReactNode} head  the heading, on the same line as the buttons
 */
export const LookStep = ({ head }) => {
  const {
    themeVariant,
    changeThemeVariant,
    changeThemesForApplication,
    rawThemes,
    currentThemeKey,
  } = useContext(ThemeContext) || {};
  const { credentials, changeApplicationTheme } = useContext(AppContext) || {};
  const status = useStatusTokens();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  // Whatever theme is installed or made from here is the one they want.
  const before = useRef(null);
  useEffect(() => {
    if (!before.current) return;
    const added = Object.keys(rawThemes || {}).find(
      (k) => !before.current.includes(k),
    );
    if (!added) return;
    before.current = null;
    changeApplicationTheme(added);
  }, [rawThemes, changeApplicationTheme]);
  const noteThemes = () => {
    before.current = Object.keys(rawThemes || {});
  };

  const use = async ({ name, ref }) => {
    if (busy) return;
    setError(null);
    before.current = null;
    const have = keyNamed(rawThemes, name);
    if (have) {
      changeApplicationTheme(have);
      return;
    }
    setBusy(name);
    try {
      const res = await window.mainApi.themes.installThemeFromRegistry(
        credentials && credentials.appId,
        ref,
      );
      if (!res || !res.success)
        throw new Error((res && res.error) || "no reason");
      changeThemesForApplication(res.themes);
      changeApplicationTheme(res.themeKey);
    } catch (e) {
      console.warn("[LookStep] theme not installed:", e);
      setError(
        `${name} couldn't be downloaded. Check your internet connection and try again.`,
      );
    } finally {
      setBusy(null);
    }
  };
  const current = ((rawThemes || {})[currentThemeKey] || {}).name;

  return (
    <>
      <div className="ds-line-head">
        {head}
        <div className="ds-acts">
          <Button2
            title="Browse the registry"
            onClick={() => {
              noteThemes();
              browseRegistry("theme");
            }}
          />
          <Button2
            title="Create your own"
            onClick={() => {
              noteThemes();
              openCreate({ making: { kind: "theme", from: "start" } });
            }}
          />
        </div>
      </div>
      <div className="ds-looks">
        <SegmentedControl
          ariaLabel="Light or dark"
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          value={themeVariant}
          onChange={changeThemeVariant}
        />
        {THEMES.map((t) => (
          <Card
            key={t.ref}
            padding="p-0"
            // Card has no aria-pressed, so its name says which one is used.
            ariaLabel={
              current === t.name ? `${t.name}, in use` : `Use ${t.name}`
            }
            onClick={() => use(t)}
          >
            <div className="ds-theme" data-used={current === t.name}>
              <div className="ds-swatch" aria-hidden="true">
                {t.colors.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </div>
              <span>
                {current === t.name ? (
                  <FontAwesomeIcon icon="check" className="h-3 w-3 mr-1.5" />
                ) : null}
                {busy === t.name ? "Getting it…" : t.name}
              </span>
            </div>
          </Card>
        ))}
      </div>
      {error ? (
        <p role="alert" className={`mt-2 text-sm ${status.error.text}`}>
          {error}
        </p>
      ) : null}
    </>
  );
};
