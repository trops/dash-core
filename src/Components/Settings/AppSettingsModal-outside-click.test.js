/**
 * @jest-environment jsdom
 *
 * A click outside Settings (or Escape) closes it through the unsaved
 * guard — except while a page's own dialog is open over it (Grant
 * manually, a confirm), whose click it is (DASH-295, DASH-305 review).
 */
import React from "react";
import { render, fireEvent, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

// The window's "click outside": the mock SettingsModal gets a button that
// does what dash-react's does (setIsOpen(false) when allowed).
jest.mock("@trops/dash-react", () => {
  const actual = jest.requireActual("@trops/dash-react");
  const R = jest.requireActual("react");
  const SettingsModal = ({ children, setIsOpen, closeOnOutsideClick = true }) =>
    R.createElement(
      "div",
      { role: "dialog", "data-testid": "settings-modal" },
      R.createElement(
        "button",
        {
          type: "button",
          onClick: () => closeOnOutsideClick && setIsOpen(false),
        },
        "click outside",
      ),
      children,
    );
  Object.assign(SettingsModal, actual.SettingsModal);
  return { ...actual, SettingsModal };
});
jest.mock("./sections/GeneralSection", () => ({
  GeneralSection: () => {
    const { useSettingsDirty } = jest.requireActual("./settingsLeaveGuard");
    const [dirty, setDirty] = jest.requireActual("react").useState(false);
    useSettingsDirty(dirty);
    const [dialog, setDialog] = jest.requireActual("react").useState(false);
    return (
      <div>
        <button onClick={() => setDirty(true)}>edit</button>
        <button onClick={() => setDialog(true)}>open dialog</button>
        {dialog ? <div role="dialog">Grant manually: w</div> : null}
      </div>
    );
  },
}));

// The other pages aren't what's tested here.
jest.mock("./sections/AccountSection", () => ({ AccountSection: () => null }));
jest.mock("./sections/NotificationsSection", () => ({
  NotificationsSection: () => null,
}));
jest.mock("./sections/McpServerSection", () => ({
  McpServerSection: () => null,
}));
jest.mock("./sections/AiAssistantSection", () => ({
  AiAssistantSection: () => null,
}));
jest.mock("./sections/PrivacySecuritySection", () => ({
  PrivacySecuritySection: () => null,
}));
jest.mock("./sections/ProfilesSection", () => ({
  ProfilesSection: () => null,
}));

import { AppSettingsModal, dialogOverPage } from "./AppSettingsModal";

function open() {
  const setIsOpen = jest.fn();
  render(
    <AppSettingsModal isOpen setIsOpen={setIsOpen} initialSection="general" />,
  );
  return setIsOpen;
}

test("a click outside closes Settings", () => {
  const setIsOpen = open();
  fireEvent.click(screen.getByText("click outside"));
  expect(setIsOpen).toHaveBeenCalledWith(false);
});

test("with unsaved changes, a click outside asks first", () => {
  const setIsOpen = open();
  fireEvent.click(screen.getByText("edit"));
  fireEvent.click(screen.getByText("click outside"));
  expect(setIsOpen).not.toHaveBeenCalled();
  expect(screen.getByTestId("confirmation-modal")).toHaveTextContent(
    "Discard unsaved changes?",
  );
});

test("while a page's dialog is open over it, Settings stays open", () => {
  const setIsOpen = open();
  fireEvent.click(screen.getByText("open dialog"));
  expect(dialogOverPage()).toBe(true);
  fireEvent.click(screen.getByText("click outside"));
  expect(setIsOpen).not.toHaveBeenCalled();
  expect(screen.getByText("Grant manually: w")).toBeInTheDocument();
});
