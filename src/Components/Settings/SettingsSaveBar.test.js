import React from "react";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { SettingsFooterSlot, SettingsSaveBar } from "./SettingsSaveBar";

// The window's footer node the bar portals into.
function InSettings({ children }) {
  const [node, setNode] = React.useState(null);
  return (
    <div>
      <div ref={setNode} data-testid="footer" />
      {node ? (
        <SettingsFooterSlot.Provider value={{ actions: node, note: null }}>
          {children}
        </SettingsFooterSlot.Provider>
      ) : null}
    </div>
  );
}

test("in Settings, nothing to save draws no footer", () => {
  render(
    <InSettings>
      <SettingsSaveBar onSave={() => {}} onDiscard={() => {}} />
    </InSettings>,
  );
  expect(screen.queryByText("No unsaved changes")).toBeNull();
});

test("always: the footer shows greyed with nothing to save (AI models, DASH-343)", () => {
  render(
    <InSettings>
      <SettingsSaveBar always onSave={() => {}} onDiscard={() => {}} />
    </InSettings>,
  );
  expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("canDiscard: Discard leaves an edit with nothing changed", () => {
  const onDiscard = jest.fn();
  render(
    <SettingsSaveBar dirty={false} canDiscard onDiscard={onDiscard} always />,
  );
  const btn = screen.getByRole("button", { name: "Discard" });
  expect(btn).toBeEnabled();
  btn.click();
  expect(onDiscard).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("without canDiscard, Discard waits for a change", () => {
  render(<SettingsSaveBar dirty={false} onDiscard={() => {}} always />);
  expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
});
