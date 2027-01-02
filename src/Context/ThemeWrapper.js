import React, { useState, useEffect, useContext, useMemo } from "react";
import { AppContext } from "../Context";
import { ThemeContext } from "@trops/dash-react"; // Use ThemeContext from dash-react, not local
import { ThemeModel } from "../Models";
import { useAppThemeParts } from "../Components/Theme/ThemePartsStyle";

/**
 * themes
 *
 * This will move into the filesystem as a configuration file
 * The user may also "create new" theme by filling in the color details
 */
const themes = {
  "theme-1": {
    name: "Default 1",
    primary: "gray",
    secondary: "indigo",
    tertiary: "blue",
    shadeBackgroundFrom: 600,
    shadeBorderFrom: 600,
    shadeTextFrom: 100,
    dark: {},
    light: {},
  },
  "theme-2": {
    name: "Default 2",
    primary: "gray",
    secondary: "slate",
    tertiary: "orange",
    shadeBackgroundFrom: 200,
    shadeBorderFrom: 300,
    shadeTextFrom: 700,
    dark: {},
    light: {},
  },
};

export const ThemeWrapper = ({
  theme = null,
  dashApi,
  credentials,
  children,
}) => {
  // changeApplicationTheme will save this to the settings config
  const { changeApplicationTheme, saveThemeVariant, settings } =
    useContext(AppContext);

  const [chosenTheme, setChosenTheme] = useState(theme);
  const [themeName, setThemeName] = useState(null);
  const [themeVariant, setThemeVariant] = useState("dark");
  const [themesForApplication, setThemesForApplication] = useState(null);
  const [rawThemes, setRawThemes] = useState({});

  const [splashDone, setSplashDone] = useState(false);

  // Minimum splash screen display time
  useEffect(() => {
    const timer = setTimeout(() => setSplashDone(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  // console.log("THEME WRAPPER ", chosenTheme, dashApi, credentials);

  useEffect(() => {
    // If the user has provided a theme as a override,
    // we can skip loading the themes...

    // console.log(
    //     "THEME WRAPPER ",
    //     chosenTheme,
    //     dashApi,
    //     credentials,
    //     themesForApplication
    // );

    if (chosenTheme === null) {
      if (theme !== null) {
        const defaultTheme = ThemeModel(theme);
        setThemeVariant(() => "dark");
        setChosenTheme(() => defaultTheme);
      } else {
        console.log("THEME IS NULL");
        // if the themes for application is null...
        // we have to load the themes...
        if (themesForApplication === null) {
          // finally
          console.log("load the themes");
          loadThemes();
        } else {
          console.log("THEME HERE");
          const themeKeyDefault =
            themesForApplication !== null
              ? Object.keys(themesForApplication)[0]
              : "theme-1";
          const defaultTheme = ThemeModel(
            themesForApplication !== null
              ? themesForApplication[themeKeyDefault]
              : themes[themeKeyDefault],
          );
          setThemeVariant(() => settings?.themeVariant || "dark");
          setChosenTheme(() => defaultTheme);
        }
      }
    } else {
      // we have a theme chosen but need to load the application themes overall...
      if (themesForApplication === null) loadThemes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenTheme]);

  // When settings loads (async) after themes are already set,
  // correct the active theme to match the user's saved preference.
  useEffect(() => {
    const savedThemeKey = settings?.theme;
    if (
      savedThemeKey &&
      savedThemeKey !== themeName &&
      themesForApplication &&
      savedThemeKey in themesForApplication
    ) {
      console.log(
        `[ThemeWrapper] Settings loaded with saved theme: ${savedThemeKey}, correcting from: ${themeName}`,
      );
      const themeData = themesForApplication[savedThemeKey];
      setChosenTheme(() => themeData);
      setThemeName(() => savedThemeKey);
    }
  }, [settings?.theme, themesForApplication, themeName]);

  // Light or dark, as it was left.
  const savedVariant = settings?.themeVariant;
  useEffect(() => {
    if (savedVariant === "light" || savedVariant === "dark")
      setThemeVariant(savedVariant);
  }, [savedVariant]);

  /**
   * loadThemes
   * Load in the themes for this application
   */
  function loadThemes() {
    console.log("load themes", dashApi, credentials);
    if (dashApi && credentials) {
      dashApi.listThemes(
        credentials.appId,
        handleLoadThemesComplete,
        handleLoadThemesError,
      );
    }
  }

  /**
   * handleLoadThemesComplete
   * Load in the themes saved to the configuration, if no themes
   * exist, then use the default themes provided.
   * @param {*} e
   * @param {*} message
   */
  function handleLoadThemesComplete(e, message) {
    console.log("themes complete", e, message);
    if ("themes" in message) {
      console.log("we have some themes in the message", message["themes"]);
      checkThemes(message["themes"]);
      // if (theme === null) {
      //     changeCurrentTheme(Object.keys(message["themes"])[0]);
      // }
    }
  }

  function checkThemes(themesToCheck) {
    try {
      let themesChecked = {};
      let rawThemes = {};

      console.log("themes to check ", themesToCheck);

      if (themesToCheck !== null) {
        if (Object.keys(themesToCheck).length === 0) {
          console.log(
            "[ThemeWrapper] No themes loaded, using defaults and saving them...",
          );

          // Use the default themes and process them with ThemeModel
          Object.keys(themes).forEach((themeKey) => {
            const themeObject = ThemeModel(themes[themeKey]);
            rawThemes[themeKey] = themes[themeKey];
            themesChecked[themeKey] = themeObject;

            console.log(`[ThemeWrapper] Generated default theme: ${themeKey}`, {
              hasLightVariant: "light" in themeObject,
              hasDarkVariant: "dark" in themeObject,
              sampleTextColors: themeObject["dark"]
                ? Object.keys(themeObject["dark"])
                    .filter((k) => k.startsWith("text-"))
                    .slice(0, 5)
                : [],
            });
          });

          setThemesForApplication(() => themesChecked);
          setRawThemes(() => rawThemes);

          // Set the saved theme (or first theme) as active
          if (!chosenTheme && Object.keys(themesChecked).length > 0) {
            const savedThemeKey = settings?.theme;
            const activeKey =
              savedThemeKey && savedThemeKey in themesChecked
                ? savedThemeKey
                : Object.keys(themesChecked)[0];
            const activeTheme = themesChecked[activeKey];
            console.log(
              `[ThemeWrapper] Setting default theme as active: ${activeKey}`,
            );
            setChosenTheme(() => activeTheme);
            setThemeName(() => activeKey);
          }

          // Save the default themes to the file system for next time
          if (dashApi && credentials && credentials.appId) {
            Object.keys(themes).forEach((themeKey) => {
              dashApi.saveTheme(
                credentials.appId,
                themeKey,
                themes[themeKey],
                () =>
                  console.log(
                    `[ThemeWrapper] Saved default theme: ${themeKey}`,
                  ),
                (error) =>
                  console.error(
                    `[ThemeWrapper] Error saving theme ${themeKey}:`,
                    error,
                  ),
              );
            });
          }
        } else {
          console.log(
            `[ThemeWrapper] Loading ${
              Object.keys(themesToCheck).length
            } saved themes...`,
          );

          // let's make sure all of the information is there!
          Object.keys(themesToCheck).forEach((themeKey) => {
            const themeObject = ThemeModel(themesToCheck[themeKey]);
            rawThemes[themeKey] = themesToCheck[themeKey];
            themesChecked[themeKey] = themeObject;

            console.log(`[ThemeWrapper] Loaded theme: ${themeKey}`, {
              hasLightVariant: "light" in themeObject,
              hasDarkVariant: "dark" in themeObject,
              sampleTextColors: themeObject["dark"]
                ? Object.keys(themeObject["dark"])
                    .filter((k) => k.startsWith("text-"))
                    .slice(0, 5)
                : [],
            });
          });

          // console.log('themes to check AFTER had keys', themesChecked);

          // now let's add our default themes as well
          // if ('theme-1' in themesChecked === false) {
          //     themesChecked['theme-1'] = ThemeModel(themes['theme-1']);
          // }
          // if ('theme-2' in themesChecked === false) {
          //     themesChecked['theme-2'] = ThemeModel(themes['theme-2']);
          // }

          console.log("themes complete checked ", themesChecked, chosenTheme);
          setThemesForApplication(() => themesChecked);
          setRawThemes(() => rawThemes);

          // Set the saved theme (or first theme) as active
          if (!chosenTheme && Object.keys(themesChecked).length > 0) {
            const savedThemeKey = settings?.theme;
            const activeKey =
              savedThemeKey && savedThemeKey in themesChecked
                ? savedThemeKey
                : Object.keys(themesChecked)[0];
            const activeTheme = themesChecked[activeKey];
            console.log(
              `[ThemeWrapper] Setting loaded theme as active: ${activeKey}`,
            );
            setChosenTheme(() => activeTheme);
            setThemeName(() => activeKey);
          } else if (
            themeName &&
            themeName in themesChecked &&
            JSON.stringify(themesChecked[themeName]) !==
              JSON.stringify(chosenTheme)
          ) {
            // The active theme was saved with a change (its Strength, say):
            // use the new version now, not after a restart.
            setChosenTheme(() => themesChecked[themeName]);
          }
        }
      }
    } catch (e) {
      console.log("themes check error ", e);
    }
  }

  function handleLoadThemesError(e, message) {
    console.log("error loading themes ", e, message);
    setThemesForApplication(null);
  }

  const changeCurrentTheme = (themeKey) => {
    if (rawThemes !== null) {
      const themeData = ThemeModel(rawThemes[themeKey]);
      if (themeKey !== null) {
        setChosenTheme(() => themeData);
        setThemeName(() => themeKey);
        changeApplicationTheme(themeKey);
      }
    }
  };

  const changeThemesForApplication = (themes) => {
    checkThemes(themes);
  };

  const changeThemeVariant = (variant) => {
    setThemeVariant(() => variant);
    if (saveThemeVariant) saveThemeVariant(variant);
  };

  // Memoize the context value to prevent unnecessary re-renders
  // and ensure consistent state across all consumers
  const contextValue = useMemo(() => {
    try {
      const themeValue =
        chosenTheme !== null
          ? themeVariant in chosenTheme
            ? chosenTheme[themeVariant]
            : null
          : null;

      return {
        currentTheme: themeValue,
        currentThemeKey: themeName,
        theme: themeValue,
        themeKey: themeName,
        themeVariant,
        changeCurrentTheme,
        changeThemeVariant,
        changeThemesForApplication,
        loadThemes,
        themes: themesForApplication,
        rawThemes,
      };
    } catch (e) {
      console.log(e);
      return {
        currentTheme: null,
        currentThemeKey: null,
        theme: null,
        themeKey: null,
        themeVariant: "dark",
        changeCurrentTheme,
        changeThemeVariant,
        changeThemesForApplication,
        loadThemes,
        themes: null,
        rawThemes: {},
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenTheme, themeVariant, themeName, themesForApplication, rawThemes]);

  // Broadcast the app-level theme to a SEPARATE global so
  // components rendered OUTSIDE the React theme tree
  // (WidgetBuilderModal, AppUpdatesModal — they live as siblings
  // of DashboardStage in dash-electron's Dash.js render) can fall
  // back to it when no dashboard-specific override is in play.
  //
  // We can't share the same global with DashboardThemeProvider's
  // per-workspace broadcast because React commits child effects
  // BEFORE parent effects — ThemeWrapper would always run last
  // and silently overwrite the workspace theme. Two separate
  // globals avoid the race: consumers read
  // `__dashThemeContext` (workspace) first, fall back to
  // `__dashAppThemeContext` (app-level) when no workspace is open.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    if (contextValue?.currentTheme) {
      window.__dashAppThemeContext = contextValue;
      window.dispatchEvent(new Event("dash:theme-changed"));
    }
  }, [contextValue]);

  // A theme saved in the main process (a Dash team plan, lead-workspace
  // theme round): reload the list so it shows on the Themes page and can
  // be applied. The ref keeps the listener on the latest loadThemes.
  const loadThemesRef = React.useRef(null);
  loadThemesRef.current = loadThemes;
  useEffect(() => {
    if (typeof window === "undefined" || !window.mainApi?.on) return undefined;
    const id = window.mainApi.on("themes:changed", () =>
      loadThemesRef.current?.(),
    );
    return () => window.mainApi?.removeListener?.("themes:changed", id);
  }, []);

  // The parts the app theme changed (Edit theme), app-wide.
  useAppThemeParts(chosenTheme?.[themeVariant] || null);

  // Write the active theme's CSS custom properties to :root so any
  // hex-channel tokens (`bg-[var(--primary-700)]` etc. emitted by
  // ThemeModel) resolve app-wide. Without this, saving a hex theme
  // would leave every theme class unresolved and the app would
  // render unthemed.
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const root = document.documentElement;
    const cssVars = chosenTheme?.[themeVariant]?.cssVars;
    const written = [];
    const write = () => {
      if (!cssVars || typeof cssVars !== "object") return;
      for (const [name, value] of Object.entries(cssVars)) {
        root.style.setProperty(name, value);
        if (!written.includes(name)) written.push(name);
      }
    };
    write();
    // Something that wrote its own values here for a while (the theme
    // editor's live preview) took them off: put the app theme's back.
    window.addEventListener("dash:theme-vars-restore", write);
    // Expose the active light/dark variant as a data attribute so the
    // design system (dash-electron's design.css `[data-mode="light"]`
    // block) can flip its surface/text tokens to match. Nothing else
    // keys off this today, so it's purely additive.
    const prevMode = root.getAttribute("data-mode");
    root.setAttribute("data-mode", themeVariant);
    // The code editors (dash-react's CodeEditorInline) read this one; without
    // it their text takes the computer's light or dark, not Dash's.
    root.setAttribute("data-color-mode", themeVariant);
    return () => {
      window.removeEventListener("dash:theme-vars-restore", write);
      for (const name of written) {
        root.style.removeProperty(name);
      }
      if (prevMode === null) {
        root.removeAttribute("data-mode");
      } else {
        root.setAttribute("data-mode", prevMode);
      }
      root.removeAttribute("data-color-mode");
    };
  }, [chosenTheme, themeVariant]);

  // Don't render children until theme is loaded AND splash screen minimum time has passed
  // The splash has no background of its own: the app's (body) shows
  // through, so the screen is one colour while it loads — a fill of its
  // own showed as a mismatched block whenever part of it repainted late.
  // Just the wordmark — no progress bar.
  if (!chosenTheme || !splashDone) {
    return (
      <div className="flex items-center justify-center w-screen h-screen">
        <span className="text-white text-2xl font-bold tracking-tight opacity-80">
          Dash.
        </span>
      </div>
    );
  }

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};
