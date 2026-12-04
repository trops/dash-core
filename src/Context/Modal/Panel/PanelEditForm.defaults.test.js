/**
 * The settings form offers a revised widget's new default for a setting
 * the user changed (DASH-181): Use the new one / Keep mine.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { PanelEditForm } from "./PanelEditForm";

const USER_CONFIG = {
  buttonLabel: {
    type: "text",
    displayName: "Button label",
    defaultValue: "Add factory-dash",
  },
  title: { type: "text", displayName: "Title", defaultValue: "Tickets" },
};
const CHANGE = {
  key: "buttonLabel",
  label: "Button label",
  value: "Ship it",
  from: "Send to Lead",
  to: "Add factory-dash",
};

test("offered under its field, answered either way", () => {
  const onUseDefault = jest.fn();
  render(
    <PanelEditForm
      userConfig={USER_CONFIG}
      userPrefs={{ buttonLabel: "Ship it", title: "Tickets" }}
      onFieldChange={jest.fn()}
      defaultChanges={[CHANGE]}
      onUseDefault={onUseDefault}
    />,
  );
  const offer = screen.getByTestId("default-change-buttonLabel");
  expect(offer).toHaveTextContent(
    "Your Button label is still 'Ship it'; the new default is 'Add factory-dash'.",
  );
  expect(screen.queryByTestId("default-change-title")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Use the new one" }));
  expect(onUseDefault).toHaveBeenCalledWith(CHANGE, true);
  fireEvent.click(screen.getByRole("button", { name: "Keep mine" }));
  expect(onUseDefault).toHaveBeenCalledWith(CHANGE, false);
});

test("no handler, no offer", () => {
  render(
    <PanelEditForm
      userConfig={USER_CONFIG}
      userPrefs={{}}
      onFieldChange={jest.fn()}
      defaultChanges={[CHANGE]}
    />,
  );
  expect(
    screen.queryByTestId("default-change-buttonLabel"),
  ).not.toBeInTheDocument();
});
