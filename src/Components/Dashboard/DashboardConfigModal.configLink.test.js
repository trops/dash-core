/**
 * Dashboard settings opened from Settings › Providers' Used by › Open
 * (DASH-342): the window takes configLink once as it opens — its page
 * (Providers) and the service shown first — and clears it, so the next
 * opening starts as usual.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { DashboardConfigModal } from "./DashboardConfigModal";
import { configLink } from "./configLink";

jest.mock("../../ComponentManager", () => ({
  ComponentManager: {
    config: jest.fn().mockReturnValue(null),
    resolve: jest.fn(() => null),
  },
}));

const widget = (id, component) => ({
  id,
  uuidString: `w-${id}`,
  component,
  dashboardId: 1,
  selectedProviders: {},
});

const open = (props = {}) =>
  render(
    <DashboardConfigModal
      isOpen
      setIsOpen={() => {}}
      workspace={{
        id: 1,
        name: "D",
        layout: [widget(1, "trops.slack.Slack"), widget(2, "trops.gh.PRs")],
      }}
      appProviders={{
        Slack: { type: "slack" },
        trops: { type: "github", isDefaultForType: true },
      }}
      providersLoaded
      getWidgetRequirements={(c) => [
        { type: /slack/.test(c) ? "slack" : "github", required: true },
      ]}
      getWidgetConfig={() => null}
      onSaveBindings={() => {}}
      onSaveListeners={() => {}}
      initialTab="general"
      {...props}
    />,
  );

const shown = () =>
  screen
    .getByLabelText(/^Provider for every .* widget$/)
    .getAttribute("aria-label");

afterEach(() => {
  configLink.tab = null;
  configLink.providerType = null;
});

describe("Dashboard settings and configLink (DASH-342)", () => {
  it("opens at the link's page and service, then clears the link", () => {
    configLink.tab = "providers";
    configLink.providerType = "github";
    open();
    expect(shown()).toBe("Provider for every github widget");
    expect(configLink).toEqual({ tab: null, providerType: null });
  });

  it("with no link, opens on its own first page", () => {
    open();
    expect(
      screen.queryByLabelText(/^Provider for every .* widget$/),
    ).toBeNull();
  });
});
