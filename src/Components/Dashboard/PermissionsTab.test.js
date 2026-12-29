/**
 * PermissionsTab (Dashboard Config) — restyle slice 2: quiet buttons, and
 * "Revoke all" for the whole dashboard asks first (like the Bots view's
 * Delete) before revoking anything.
 */
import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { PermissionsTab } from "./PermissionsTab";
import { AppContext } from "../../Context/App/AppContext";

// The shared mock draws Button and Button2 alike; mark Button2 (the dark
// grey secondary button) so the window's Cancel can be told apart.
jest.mock("@trops/dash-react", () => {
  const actual = jest.requireActual("@trops/dash-react");
  const mockReact = jest.requireActual("react");
  return {
    ...actual,
    Button2: ({ title, children, onClick, disabled }) =>
      mockReact.createElement(
        "button",
        { onClick, disabled, "data-variant": "secondary" },
        children || title,
      ),
  };
});

const workspace = {
  id: 7,
  name: "Kitchen Sink",
  layout: [
    { id: 1, component: "trops.slack.SlackWidget", dashboardId: 7 },
    { id: 2, component: "trops.legacy.Legacy", dashboardId: 7 },
  ],
};

const row = {
  widgetId: "trops.slack.SlackWidget",
  hasManifest: true,
  declared: { servers: { slack: { tools: ["send_message"] } } },
  granted: { servers: { slack: { tools: ["send_message"] } } },
};

// No manifest, nothing found, nothing granted: shows "Grant manually".
const legacyRow = {
  widgetId: "trops.legacy.Legacy",
  hasManifest: false,
  declared: null,
  granted: null,
};

function setup() {
  const api = {
    listAll: jest.fn().mockResolvedValue([row, legacyRow]),
    revoke: jest.fn().mockResolvedValue(true),
    setGrant: jest.fn().mockResolvedValue(true),
  };
  // A catalog is available, but the window keeps its default hint.
  const getCatalog = jest.fn().mockResolvedValue({
    catalog: [{ name: "GitHub" }, { name: "Slack" }, { name: "Notion" }],
  });
  window.mainApi = { widgetMcp: api, mcp: { getCatalog } };
  render(
    <AppContext.Provider value={{ providers: {} }}>
      <PermissionsTab workspace={workspace} />
    </AppContext.Provider>,
  );
  return { api };
}

afterEach(() => {
  delete window.mainApi;
});

describe("PermissionsTab — Revoke all asks first", () => {
  it("shows a confirm; Cancel revokes nothing", async () => {
    const { api } = setup();
    fireEvent.click(
      within(await screen.findByTestId("permissions-revoke-all")).getByRole(
        "button",
      ),
    );
    const confirm = screen.getByTestId("permissions-revoke-all-confirm");
    expect(confirm).toHaveTextContent(
      "Revoke all permissions for this dashboard?",
    );
    expect(api.revoke).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByText("Cancel"));
    expect(screen.queryByTestId("permissions-revoke-all-confirm")).toBeNull();
    expect(api.revoke).not.toHaveBeenCalled();
  });

  it("Revoke in the confirm revokes every granted widget", async () => {
    const { api } = setup();
    fireEvent.click(
      within(await screen.findByTestId("permissions-revoke-all")).getByRole(
        "button",
      ),
    );
    fireEvent.click(
      within(screen.getByTestId("permissions-revoke-all-confirm")).getByText(
        "Revoke",
      ),
    );
    await waitFor(() =>
      expect(api.revoke).toHaveBeenCalledWith("trops.slack.SlackWidget"),
    );
  });
});

describe("PermissionsTab — Grant manually (DASH-295)", () => {
  it("opens the Grant manually window for that widget", async () => {
    setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "Grant manually" }),
    );
    expect(
      await screen.findByText("Grant manually: trops.legacy.Legacy"),
    ).toBeInTheDocument();
  });

  it("looks like the drawing: default hint, grey Cancel, centred", async () => {
    setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "Grant manually" }),
    );
    const title = await screen.findByText(
      "Grant manually: trops.legacy.Legacy",
    );
    // Let any catalog lookup settle before reading the hint.
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(
      screen.getByPlaceholderText("e.g. filesystem, github, slack"),
    ).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/GitHub, Slack, Notion/)).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );
    expect(screen.getByRole("button", { name: "Grant" })).not.toHaveAttribute(
      "data-variant",
    );
    expect(title.closest(".max-w-xl")).toHaveClass("mx-auto");
  });

  it("grants, reloads and closes the window", async () => {
    const { api } = setup();
    fireEvent.click(
      await screen.findByRole("button", { name: "Grant manually" }),
    );
    await screen.findByText("Grant manually: trops.legacy.Legacy");
    fireEvent.change(
      screen.getByPlaceholderText("e.g. filesystem, github, slack"),
      { target: { value: "filesystem" } },
    );
    fireEvent.change(
      screen.getByPlaceholderText("e.g. read_file, list_directory"),
      { target: { value: "read_file" } },
    );
    expect(api.listAll).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Grant" }));
    await waitFor(() =>
      expect(api.setGrant).toHaveBeenCalledWith(
        "trops.legacy.Legacy",
        expect.objectContaining({
          grantOrigin: "manual",
          servers: {
            filesystem: {
              tools: ["read_file"],
              readPaths: [],
              writePaths: [],
            },
          },
        }),
      ),
    );
    await waitFor(() => expect(api.listAll).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.queryByText("Grant manually: trops.legacy.Legacy"),
      ).toBeNull(),
    );
  });
});
