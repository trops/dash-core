/**
 * @jest-environment jsdom
 *
 * OtherComputersSection — Settings › MCP Server › Other computers
 * (DASH-371): the switch, the address and certificate, the list and its
 * keys, and what it says when something is wrong.
 */

import React from "react";
import {
  render,
  screen,
  fireEvent,
  act,
  within,
  waitFor,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import {
  OtherComputersSection,
  useOtherComputers,
} from "./OtherComputersSection";

const HA = {
  id: "ha",
  name: "Home Assistant",
  address: "192.168.1.226",
  lastUsedAt: null,
};
const base = {
  on: true,
  running: true,
  listening: true,
  problem: null,
  moved: false,
  url: "https://192.168.1.31:3143/mcp",
  certificate: "-----BEGIN CERTIFICATE-----",
  computers: [HA],
};

const Host = () => <OtherComputersSection {...useOtherComputers()} />;

let api;
let copied;
async function show(state = {}) {
  let now = { ...base, ...state };
  const set = (next) => {
    now = { ...now, ...next };
    return Promise.resolve(now);
  };
  copied = [];
  // As in the real app: the page's own clipboard is refused (its permission
  // handler), the app's works.
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: () => Promise.reject(new Error("Write permission denied.")),
    },
  });
  api = {
    getOtherComputers: jest.fn(() => Promise.resolve(now)),
    setOtherComputersOn: jest.fn((on) => set({ on })),
    addOtherComputer: jest.fn(async (name, address) => ({
      ok: true,
      state: await set({
        computers: [...now.computers, { id: "n", name, address }],
      }),
    })),
    removeOtherComputer: jest.fn((id) =>
      set({ computers: now.computers.filter((c) => c.id !== id) }),
    ),
    newOtherComputerKey: jest.fn(() => set({})),
    getOtherComputerKey: jest.fn(() => Promise.resolve({ token: "the-key" })),
  };
  window.mainApi = {
    mcpDashServer: api,
    clipboard: {
      writeText: (t) => {
        copied.push(t);
        return Promise.resolve(true);
      },
    },
  };
  await act(async () => {
    render(<Host />);
  });
}
const click = (name) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const said = () => screen.getByTestId("other-computers-said");

afterEach(() => {
  delete window.mainApi;
});

describe("OtherComputersSection", () => {
  it("isn't shown in an app that can't do it yet", async () => {
    window.mainApi = { mcpDashServer: {} };
    await act(async () => {
      render(<Host />);
    });
    expect(screen.queryByTestId("other-computers")).toBeNull();
  });

  it("off: only the switch, and turning it on applies at once", async () => {
    await show({ on: false });
    const sw = screen.getByRole("switch", {
      name: "Let other computers connect",
    });
    expect(sw).not.toBeChecked();
    expect(screen.queryByText("Certificate")).toBeNull();
    expect(screen.queryByText("Home Assistant")).toBeNull();
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(api.setOtherComputersOn).toHaveBeenCalledWith(true);
    expect(screen.getByText("Home Assistant")).toBeInTheDocument();
    expect(said()).toHaveTextContent("Only the computers listed can connect");
  });

  it("copies the address, the certificate and a computer's key", async () => {
    await show();
    await click("Copy address for other computers");
    await click("Copy certificate for other computers");
    await click("Copy key for Home Assistant");
    expect(copied).toEqual([base.url, base.certificate, "the-key"]);
    expect(api.getOtherComputerKey).toHaveBeenCalledWith("ha");
    // The key is never put on screen.
    expect(document.body.textContent).not.toContain("the-key");
    expect(said()).toHaveTextContent("Key for Home Assistant copied.");
  });

  it("says so when a key can't be copied", async () => {
    await show();
    api.getOtherComputerKey.mockResolvedValue({ token: null });
    await click("Copy key for Home Assistant");
    expect(copied).toEqual([]);
    expect(said()).toHaveTextContent("Couldn't copy it. Try again.");
  });

  it("adds a computer", async () => {
    await show({ computers: [] });
    expect(screen.getByText(/nothing can connect/)).toBeInTheDocument();
    await click("+ Add a computer");
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "AI server" },
    });
    fireEvent.change(screen.getByLabelText("IP address"), {
      target: { value: "192.168.1.238" },
    });
    await click("Add computer");
    expect(api.addOtherComputer).toHaveBeenCalledWith(
      "AI server",
      "192.168.1.238",
    );
    expect(screen.queryByTestId("other-computers-form")).toBeNull();
    const row = screen.getByTestId("other-computer-192.168.1.238");
    expect(within(row).getByText(/Never used/)).toBeInTheDocument();
    expect(said()).toHaveTextContent("Copy its key");
  });

  it("keeps the form, and says why, when one can't be added", async () => {
    await show();
    api.addOtherComputer.mockResolvedValue({
      ok: false,
      field: "address",
      error: "Use an address on your own network.",
      state: base,
    });
    await click("+ Add a computer");
    await click("Add computer");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Use an address on your own network.",
    );
    // It can be tried again, or left.
    expect(screen.getByRole("button", { name: "Add computer" })).toBeEnabled();
    await click("Cancel");
    expect(screen.queryByTestId("other-computers-form")).toBeNull();
  });

  it("gives a new key and removes a computer", async () => {
    await show();
    await click("New key for Home Assistant");
    expect(api.newOtherComputerKey).toHaveBeenCalledWith("ha");
    expect(said()).toHaveTextContent("Its old key no longer works.");
    await click("Remove Home Assistant");
    expect(api.removeOtherComputer).toHaveBeenCalledWith("ha");
    expect(said()).toHaveTextContent("can no longer connect");
    expect(screen.queryByTestId("other-computer-192.168.1.226")).toBeNull();
  });

  it("a double-click on Remove removes one computer", async () => {
    await show({
      computers: [HA, { id: "ai", name: "AI", address: "10.0.0.2" }],
    });
    await click("Remove Home Assistant");
    await click("Remove AI");
    expect(api.removeOtherComputer).toHaveBeenCalledTimes(1);
  });

  it("a new key clears Copied!, which was about the old one", async () => {
    await show();
    await click("Copy key for Home Assistant");
    const copy = () =>
      screen.getByRole("button", { name: "Copy key for Home Assistant" });
    expect(copy()).toHaveTextContent("Copied!");
    await click("New key for Home Assistant");
    expect(copy()).toHaveTextContent("Copy key");
    expect(said()).toHaveTextContent("Copy the new one");
  });

  it("the keyboard goes to the form, and back after", async () => {
    await show();
    await click("+ Add a computer");
    expect(screen.getByLabelText("Name")).toHaveFocus();
    await click("Cancel");
    expect(
      screen.getByRole("button", { name: "+ Add a computer" }),
    ).toHaveFocus();
  });

  it("a change that failed says so and leaves the list as it was", async () => {
    await show();
    api.removeOtherComputer.mockRejectedValue(new Error("x"));
    await click("Remove Home Assistant");
    expect(said()).toHaveTextContent("Couldn't remove it. Try again.");
    expect(screen.getByText("Home Assistant")).toBeInTheDocument();
  });

  it.each([
    [{ problem: "port", listening: false }, /another app is using port 3143/],
    [{ problem: "network", url: null }, /isn't on a home network/],
    [{ problem: "failed" }, /Turn this off and on again/],
    [{ moved: true }, /This computer's address changed/],
  ])("warns: %p", async (state, text) => {
    await show(state);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("says the MCP server has to run", async () => {
    await show({ running: false, listening: false });
    expect(screen.getByText(/The MCP server is stopped/)).toBeInTheDocument();
  });

  it("shows what changed elsewhere", async () => {
    jest.useFakeTimers();
    try {
      await show();
      api.getOtherComputers.mockResolvedValue({
        ...base,
        computers: [{ ...HA, lastUsedAt: new Date().toISOString() }],
      });
      await act(async () => {
        jest.advanceTimersByTime(3100);
      });
      await waitFor(() =>
        expect(screen.getByText(/Last used just now/)).toBeInTheDocument(),
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
