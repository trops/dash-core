/**
 * Settings › Account (DASH-305): flat sections; the display name and a
 * package's details wait for the page's one Save; Sign In / Sign Out,
 * Manage access and Delete are row actions.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AccountSection, WHY_SIGN_IN } from "./AccountSection";
import { SettingsLeaveGuard } from "../settingsLeaveGuard";

const profile = {
  username: "jo",
  displayName: "Jo",
  createdAt: "2026-01-15T00:00:00Z",
};
const packages = [
  {
    scope: "trops",
    name: "notes",
    displayName: "Notes",
    version: "1.2.0",
    visibility: "public",
    description: "Take notes",
  },
  { scope: "trops", name: "secret", visibility: "private" },
];

beforeEach(() => {
  window.mainApi = {
    registryAuth: {
      getPackages: jest.fn().mockResolvedValue({ packages }),
      updateProfile: jest.fn().mockResolvedValue({ ok: true }),
      updatePackage: jest.fn().mockResolvedValue({ ok: true }),
      deletePackage: jest.fn().mockResolvedValue({ success: true }),
    },
    shell: { openExternal: jest.fn() },
  };
});
afterEach(() => {
  delete window.mainApi;
});

function renderSignedIn(props = {}, setDirty = null) {
  const p = {
    authStatus: "authenticated",
    authProfile: profile,
    onSignOut: jest.fn(),
    onProfileUpdated: jest.fn(),
    ...props,
  };
  render(
    <SettingsLeaveGuard.Provider value={{ setDirty }}>
      <AccountSection {...p} />
    </SettingsLeaveGuard.Provider>,
  );
  return p;
}

test("signed out: says no account is needed, and the ⓘ says why to sign in (John, 2027-01-01)", () => {
  render(<AccountSection authStatus="idle" onSignIn={jest.fn()} />);
  expect(
    screen.getByText("You can use Dash without an account."),
  ).toBeInTheDocument();
  expect(screen.queryByText(WHY_SIGN_IN[0])).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "About Why sign in" }));
  for (const line of WHY_SIGN_IN) {
    expect(screen.getByText(line)).toBeInTheDocument();
  }
});

test("signed out: the page title and Sign In", () => {
  const onSignIn = jest.fn();
  render(<AccountSection authStatus="unauthenticated" onSignIn={onSignIn} />);
  expect(
    screen.getByRole("heading", { level: 1, name: "Account" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Not signed in")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));
  expect(onSignIn).toHaveBeenCalled();
  // Nothing waits for Save when signed out.
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByText("No unsaved changes")).toBeNull();
});

test("an open package's details: Hide closes them; with edits, only Save / Discard", async () => {
  renderSignedIn();
  fireEvent.click(await screen.findByRole("button", { name: "Edit Notes" }));
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  fireEvent.change(screen.getByRole("textbox", { name: "Category" }), {
    target: { value: "Tools" },
  });
  expect(screen.queryByRole("button", { name: "Hide Notes" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  await waitFor(() =>
    expect(screen.queryByTestId("account-package-editor")).toBeNull(),
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit Notes" }));
  fireEvent.click(screen.getByRole("button", { name: "Hide Notes" }));
  expect(screen.queryByTestId("account-package-editor")).toBeNull();
});

test("signed in: Profile and Published packages, flat", async () => {
  const p = renderSignedIn();
  expect(screen.getByRole("region", { name: "Profile" })).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Published packages" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/@jo/)).toBeInTheDocument();
  expect(await screen.findByText("Notes")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));
  expect(p.onSignOut).toHaveBeenCalled();
});

test("the display name waits for Save", async () => {
  const setDirty = jest.fn();
  const p = renderSignedIn({}, setDirty);
  await screen.findByText("Notes");
  fireEvent.change(screen.getByRole("textbox", { name: "Display name" }), {
    target: { value: "Jo B" },
  });
  expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  expect(setDirty).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(window.mainApi.registryAuth.updateProfile).toHaveBeenCalledWith({
      displayName: "Jo B",
    }),
  );
  await waitFor(() => expect(p.onProfileUpdated).toHaveBeenCalled());
});

test("Discard puts the display name back", async () => {
  renderSignedIn();
  await screen.findByText("Notes");
  const field = screen.getByRole("textbox", { name: "Display name" });
  fireEvent.change(field, { target: { value: "Someone" } });
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  expect(screen.getByRole("textbox", { name: "Display name" })).toHaveValue(
    "Jo",
  );
});

test("a package's Edit opens its details; Save saves them", async () => {
  renderSignedIn();
  fireEvent.click(await screen.findByRole("button", { name: "Edit Notes" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
    target: { value: "Better notes" },
  });
  // Another package can't be opened over unsaved edits.
  expect(screen.getByRole("button", { name: "Edit secret" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(window.mainApi.registryAuth.updatePackage).toHaveBeenCalledWith(
      "trops",
      "notes",
      expect.objectContaining({ description: "Better notes" }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByTestId("account-package-editor")).toBeNull(),
  );
});

test("Delete package asks, then deletes it", async () => {
  renderSignedIn();
  fireEvent.click(await screen.findByRole("button", { name: "Edit Notes" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete package" }));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await waitFor(() =>
    expect(window.mainApi.registryAuth.deletePackage).toHaveBeenCalledWith(
      "trops",
      "notes",
    ),
  );
  await waitFor(() => expect(screen.queryByText("Notes")).toBeNull());
});

test("a private package's Manage access opens its page", async () => {
  renderSignedIn();
  fireEvent.click(await screen.findByRole("button", { name: "Manage access" }));
  expect(window.mainApi.shell.openExternal).toHaveBeenCalledWith(
    expect.stringContaining("/package/trops/secret/access"),
  );
});

test("a package's Visibility has an ⓘ that says what it does", async () => {
  renderSignedIn();
  fireEvent.click(await screen.findByRole("button", { name: "Edit Notes" }));
  fireEvent.click(screen.getByRole("button", { name: "About Visibility" }));
  expect(screen.getByRole("note")).toHaveTextContent("the registry hides it");
});
