import React, { useState, useContext, useEffect, useRef } from "react";
import {
  Button,
  Panel,
  Modal,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { AppContext } from "../../Context/App/AppContext";
import { ThemeModel } from "../../Models/ThemeModel";
import { deepCopy } from "@trops/dash-react";

import PanelThemePicker from "./Panel/PanelThemePicker";
import PanelThemeStudio from "./Studio/PanelThemeStudio";
import { ThemeQuickCreate, ThemeNewChooser } from "./Wizard";
import { DiscoverThemesDetail } from "../Settings/details/DiscoverThemesDetail";
import { editorThemeKey } from "./editorThemeKey";

export const ThemeManagerModal = ({
  open,
  setIsOpen,
  startInCreate = false,
  // Open on this theme (Themes page › Edit theme); else the app theme.
  initialThemeKey = null,
  // Open the new-theme screen on this unsaved theme (a theme made from a
  // description, create-entry phase 5c) — nothing is saved until Create
  // Theme.
  initialTheme = null,
  // Edit opens the Edit theme window on the theme (else the old studio).
  onEditTheme = null,
}) => {
  const {
    changeThemesForApplication,
    rawThemes,
    themes,
    changeCurrentTheme,
    changeThemeVariant,
    currentTheme,
  } = useContext(ThemeContext);
  const { dashApi, credentials, settings } = useContext(AppContext);

  const [themeSelected, setThemeSelected] = useState(null);
  const [rawThemeSelected, setRawThemeSelected] = useState(null);
  const [themeKeySelected, setThemeKeySelected] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isChoosingMode, setIsChoosingMode] = useState(false);
  // `startInCreate` should auto-open the chooser ONCE per modal open. Without
  // this guard the effect re-fires after a theme is created (themes change →
  // isCreating flips false) and bounces the user back to the chooser.
  const startInCreateHandledRef = useRef(false);
  // The same, once per open, for initialTheme.
  const initialThemeHandledRef = useRef(false);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState(null);
  const [wizardName, setWizardName] = useState("");
  const [wizardMethod, setWizardMethod] = useState(null);
  const [wizardTheme, setWizardTheme] = useState(null);
  const [, updateState] = React.useState();
  const forceUpdate = React.useCallback(() => updateState({}), []);

  const footerStyles = getStylesForItem(
    themeObjects.PANEL_FOOTER,
    currentTheme,
    {},
  );

  useEffect(() => {
    if (open === false) {
      setThemeSelected(null);
      setRawThemeSelected(null);
      setThemeKeySelected(null);
      setIsCreating(false);
      setIsChoosingMode(false);
      setIsSearching(false);
      setSelectedMethod(null);
      startInCreateHandledRef.current = false;
      initialThemeHandledRef.current = false;
    } else {
      if (themeKeySelected === null && themes) {
        const themeKeyTemp = editorThemeKey({
          initialThemeKey,
          settings,
          themes,
        });

        const themeModel = ThemeModel(rawThemes[themeKeyTemp]);

        setThemeKeySelected(() => themeKeyTemp);
        setThemeSelected(() => themeModel);
        setRawThemeSelected(() => rawThemes[themeKeyTemp]);
      }
      if (initialTheme && !initialThemeHandledRef.current) {
        initialThemeHandledRef.current = true;
        setIsChoosingMode(false);
        setIsSearching(false);
        setIsEditing(false);
        setIsCreating(true);
        setSelectedMethod("ai");
        setWizardName(initialTheme.name || "");
        setWizardTheme(initialTheme);
      } else if (
        startInCreate &&
        !startInCreateHandledRef.current &&
        !isChoosingMode &&
        !isCreating
      ) {
        startInCreateHandledRef.current = true;
        setIsChoosingMode(true);
        setIsCreating(false);
        setIsSearching(false);
        setIsEditing(false);
        setSelectedMethod(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    themes,
    rawThemes,
    settings,
    themeKeySelected,
    startInCreate,
    initialThemeKey,
    initialTheme,
  ]);

  function handleThemeSelected(themeUpdated, themeKey) {
    let newRawThemeSelected = deepCopy(rawThemeSelected);
    if (newRawThemeSelected !== null) {
      Object.keys(themeUpdated).forEach((k) => {
        newRawThemeSelected[k] = themeUpdated[k];
      });
    } else {
      newRawThemeSelected = deepCopy(themeUpdated);
    }

    setRawThemeSelected(() => newRawThemeSelected);

    const newTheme = ThemeModel(deepCopy(newRawThemeSelected));

    setThemeKeySelected(() => themeKey);
    setThemeSelected(() => newTheme);
    forceUpdate();
  }

  function handleStartCreateTheme() {
    setIsChoosingMode(true);
    setIsCreating(false);
    setIsSearching(false);
    setIsEditing(false);
    setSelectedMethod(null);
  }

  function handleSelectMethod(method) {
    setIsChoosingMode(false);
    setIsCreating(true);
    setSelectedMethod(method);
    setWizardName("");
    setWizardMethod(null);
    setWizardTheme(null);
  }

  function handleChooseSearch() {
    setIsChoosingMode(false);
    setIsSearching(true);
  }

  function handleBackFromSearch() {
    setIsSearching(false);
    setIsChoosingMode(true);
  }

  async function handleUrlExtract(url) {
    return new Promise((resolve, reject) => {
      dashApi.extractThemeFromUrl(
        url,
        (e, result) => resolve(result),
        (e, err) => reject(err),
      );
    });
  }

  async function handleUrlMapToTheme(palette, roleAssignments) {
    const overrides = {};
    for (const [role, index] of Object.entries(roleAssignments)) {
      if (palette[index]) {
        overrides[role] = palette[index].hex;
      }
    }
    return new Promise((resolve, reject) => {
      dashApi.mapPaletteToTheme(
        palette,
        overrides,
        (e, result) => resolve(result?.theme || result),
        (e, err) => reject(err),
      );
    });
  }

  function handleWizardComplete() {
    if (!wizardTheme || !wizardName.trim()) return;
    const key = wizardTheme.id || `theme-${Date.now()}`;
    const finalTheme = { ...wizardTheme, id: key, name: wizardName.trim() };

    if (dashApi) {
      dashApi.saveTheme(
        credentials.appId,
        key,
        finalTheme,
        (e, message) => {
          changeThemesForApplication(message["themes"]);
          setIsCreating(false);
          setIsEditing(false);
          setSelectedMethod(null);
          const newThemes = message["themes"];
          if (newThemes && newThemes[key]) {
            // Saved themes come back raw; the editor reads the model's
            // per-variant colours (empty boxes otherwise).
            setThemeKeySelected(key);
            setThemeSelected(ThemeModel(finalTheme));
            setRawThemeSelected(finalTheme);
          }
        },
        handleSaveThemeError,
      );
    }
  }

  function handleCancelCreate() {
    setIsCreating(false);
    setIsChoosingMode(false);
    setIsSearching(false);
    setSelectedMethod(null);
  }

  function handleSaveTheme() {
    if (themeKeySelected !== null && rawThemeSelected !== null) {
      if (dashApi) {
        dashApi.saveTheme(
          credentials.appId,
          themeKeySelected,
          rawThemeSelected,
          handleSaveThemeComplete,
          handleSaveThemeError,
        );
      }
    }
    setIsEditing(false);
  }

  function handleSaveThemeComplete(e, message) {
    changeThemesForApplication(message["themes"]);
    setIsEditing(false);
  }

  function handleSaveThemeError(e, message) {
    console.error("Theme save error:", e, message);
  }

  function handleDeleteTheme() {
    if (!themeKeySelected || !dashApi || !credentials) return;

    // Can't delete if only one theme
    const themeKeys = themes ? Object.keys(themes) : [];
    if (themeKeys.length <= 1) return;

    dashApi.deleteTheme(
      credentials.appId,
      themeKeySelected,
      (e, message) => {
        if (message && message.themes) {
          changeThemesForApplication(message.themes);
        }
        // Select first remaining theme
        const remainingKeys = Object.keys(message.themes || {});
        if (remainingKeys.length > 0) {
          handleChooseTheme(remainingKeys[0]);
        } else {
          setThemeSelected(null);
          setThemeKeySelected(null);
          setRawThemeSelected(null);
        }
      },
      (e, err) => {
        console.error("Error deleting theme:", err);
      },
    );
  }

  function handleChooseTheme(themeKey) {
    setThemeSelected(() => themes[themeKey]);
    setThemeKeySelected(() => themeKey);
    setRawThemeSelected(() => rawThemes[themeKey]);
  }

  // Describe it (theme round, frame 44): the Dash Lead makes it with the
  // user, in a new conversation; this window closes.
  function handleDescribe() {
    setIsOpen(false);
    window.dispatchEvent(
      new CustomEvent("dash:open-workspace", {
        detail: {
          key: "role:dashlead",
          making: { kind: "theme", from: "themes" },
          way: "ai",
        },
      }),
    );
  }

  function handleActivateTheme() {
    changeCurrentTheme(themeKeySelected);
    setIsOpen(false);
    setThemeSelected(null);
    setIsEditing(false);
  }

  const isInWizardFlow = isCreating || isChoosingMode || isSearching;

  return (
    <Modal
      isOpen={open}
      setIsOpen={setIsOpen}
      width={"w-11/12"}
      height="h-5/6"
      padding={false}
    >
      <Panel padding={false}>
        <div className={`flex flex-col w-full h-full overflow-clip`}>
          <div className="flex flex-row w-full flex-1 min-h-0 overflow-clip">
            <div className="flex flex-row w-full h-full overflow-clip">
              {themeSelected && isEditing === false && (
                <PanelThemePicker
                  theme={themeSelected}
                  themeKey={themeKeySelected}
                  onUpdate={handleThemeSelected}
                  onCreateNew={handleStartCreateTheme}
                  onChooseTheme={handleChooseTheme}
                  onChangeVariant={changeThemeVariant}
                  rawTheme={rawThemeSelected}
                  wizardContent={
                    isChoosingMode ? (
                      <ThemeNewChooser
                        onSearchThemes={handleChooseSearch}
                        onSelectMethod={handleSelectMethod}
                        onDescribe={handleDescribe}
                      />
                    ) : isSearching ? (
                      <DiscoverThemesDetail
                        onBack={handleBackFromSearch}
                        appId={credentials?.appId}
                        onInstallComplete={() => {
                          if (dashApi && credentials?.appId) {
                            dashApi.listThemes(
                              credentials.appId,
                              (e, message) => {
                                if (message && message.themes) {
                                  changeThemesForApplication(message.themes);
                                }
                              },
                            );
                          }
                        }}
                      />
                    ) : isCreating ? (
                      <ThemeQuickCreate
                        wizardName={wizardName}
                        setWizardName={setWizardName}
                        wizardMethod={wizardMethod}
                        setWizardMethod={setWizardMethod}
                        wizardTheme={wizardTheme}
                        setWizardTheme={setWizardTheme}
                        onComplete={handleWizardComplete}
                        onExtract={handleUrlExtract}
                        onMapToTheme={handleUrlMapToTheme}
                        initialMethod={selectedMethod}
                        seedTheme={
                          selectedMethod === "ai" ? initialTheme : null
                        }
                      />
                    ) : null
                  }
                />
              )}
              {!isCreating && themeSelected && isEditing === true && (
                <PanelThemeStudio
                  theme={themeSelected}
                  themeKey={themeKeySelected}
                  onUpdate={handleThemeSelected}
                  rawTheme={rawThemeSelected}
                />
              )}
            </div>
          </div>
          <div
            className={`flex flex-row p-2 rounded-br rounded-bl border-t justify-between items-center ${
              footerStyles.backgroundColor || ""
            } ${footerStyles.borderColor || ""}`}
          >
            {themeSelected !== null && (
              <div className="flex flex-row">
                <div className={`flex flex-col font-bold text-xl px-2`}>
                  {themeSelected !== null ? themeSelected["name"] : ""}
                  <span className="text-xs opacity-40">{themeKeySelected}</span>
                </div>
              </div>
            )}
            {isInWizardFlow && (
              <div className="flex flex-row space-x-2">
                <Button onClick={handleCancelCreate} title="Cancel" />
              </div>
            )}
            {!isInWizardFlow && isEditing === false && (
              <div className="flex flex-row space-x-2">
                <Button onClick={() => setIsOpen(false)} title="Cancel" />
                {themeSelected !== null && (
                  <Button onClick={handleDeleteTheme} title="Delete" />
                )}
                {themeSelected !== null && (
                  <Button
                    onClick={() =>
                      onEditTheme
                        ? onEditTheme(themeKeySelected)
                        : setIsEditing(true)
                    }
                    title="Edit"
                  />
                )}
                {themeSelected !== null && (
                  <Button onClick={handleActivateTheme} title="Activate" />
                )}
              </div>
            )}
            {!isInWizardFlow && isEditing === true && (
              <div className="flex flex-row space-x-2">
                <Button onClick={() => setIsEditing(false)} title="Cancel" />
                <Button
                  onClick={() => handleSaveTheme(themeKeySelected)}
                  title="Save Changes"
                />
              </div>
            )}
          </div>
        </div>
      </Panel>
    </Modal>
  );
};
