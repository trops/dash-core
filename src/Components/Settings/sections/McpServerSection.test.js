/**
 * @jest-environment jsdom
 *
 * McpServerSection — a failed start (port in use) keeps its error on
 * screen through the status poll, and a port typed while the server is
 * stopped is the one the next start uses (QA 2026-10-22). Flat sections
 * with Start / Stop and Copy as row buttons (DASH-305).
 */

import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";

// The task passphrase has its own tests (TaskPassphraseSection.test.js).
jest.mock("./TaskPassphraseSection", () => ({
  TaskPassphraseSection: () => null,
}));
jest.mock("./McpTeamsSection", () => ({
  McpTeamsSection: () => null,
}));
// And the tools' switches (McpToolsSection.test.js).
jest.mock("./McpToolsSection", () => ({
  McpToolsSection: () => null,
}));

import { McpServerSection } from "./McpServerSection";

const stopped = {
  running: false,
  enabled: false,
  port: 3141,
  connectionCount: 0,
  uptime: 0,
  toolCount: 0,
  resourceCount: 0,
};

function installApi(startServer) {
  const getStatus = jest.fn().mockResolvedValue(stopped);
  window.mainApi = {
    mcpDashServer: {
      getStatus,
      getToken: jest.fn().mockResolvedValue("tok"),
      startServer,
      stopServer: jest.fn().mockResolvedValue({ success: true }),
    },
  };
  return getStatus;
}

async function renderSection() {
  render(<McpServerSection />);
  await screen.findByText("Port");
}

afterEach(() => {
  jest.useRealTimers();
  delete window.mainApi;
});

describe("McpServerSection", () => {
  it("is a page of its own: one title, its sections in boxes (DASH-372)", async () => {
    installApi(jest.fn());
    await renderSection();
    expect(
      screen.getByRole("heading", { level: 1, name: "MCP Server" }),
    ).toBeInTheDocument();
    for (const id of ["mcp-server", "mcp-auth"]) {
      expect(screen.getByTestId(id).lastChild).toHaveStyle({
        borderRadius: "var(--r-lg)",
      });
    }
  });

  it("keeps a failed start's error through the status poll", async () => {
    jest.useFakeTimers();
    const startServer = jest.fn().mockResolvedValue({
      success: false,
      error: "Port 3141 is already in use",
    });
    const getStatus = installApi(startServer);
    await renderSection();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start server" }));
    });
    expect(screen.getByText("Port 3141 is already in use")).toBeInTheDocument();

    const polls = getStatus.mock.calls.length;
    await act(async () => {
      jest.advanceTimersByTime(3100);
    });
    expect(getStatus.mock.calls.length).toBeGreaterThan(polls);
    expect(screen.getByText("Port 3141 is already in use")).toBeInTheDocument();
  });

  it("starts on a port typed while the server is stopped", async () => {
    const startServer = jest.fn().mockResolvedValue({ success: true });
    installApi(startServer);
    await renderSection();

    const input = screen.getByRole("textbox", { name: "Port" });
    fireEvent.change(input, { target: { value: "3150" } });
    fireEvent.blur(input);
    expect(screen.getByDisplayValue("3150")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start server" }));
    });
    expect(startServer).toHaveBeenCalledWith(3150);
  });

  it("shows the page's sections, the status and the token's Copy", async () => {
    const startServer = jest.fn();
    installApi(startServer);
    await renderSection();
    expect(
      screen.getByRole("heading", { level: 1, name: "MCP Server" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Server" })).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Authentication" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(await screen.findByText("tok")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeEnabled();
  });

  it("a running server: Stop server, its info and Connect an app", async () => {
    installApi(jest.fn());
    window.mainApi.mcpDashServer.getStatus.mockResolvedValue({
      ...stopped,
      running: true,
      enabled: true,
      connectionCount: 2,
    });
    await renderSection();
    expect(await screen.findByText("Running")).toBeInTheDocument();
    expect(screen.getByText("Connections")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop server" }));
    expect(window.mainApi.mcpDashServer.stopServer).toHaveBeenCalled();
    expect(
      await screen.findByRole("region", { name: "Connect an app" }),
    ).toBeInTheDocument();
    // What any app needs, the token not put on screen here.
    expect(
      screen.getByRole("button", { name: "Copy address" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("mcp-connect-token")).toHaveTextContent(
      /^TokenBearer •+tokCopy$/,
    );
    expect(screen.getByTestId("mcp-setup-most-apps")).toBeInTheDocument();
    expect(screen.getByTestId("mcp-setup-claude-code")).toBeInTheDocument();
  });

  it("the certificate: what it is, Show in Finder, and Copy says Copied", async () => {
    installApi(jest.fn());
    const api = window.mainApi.mcpDashServer;
    const now = await api.getStatus();
    api.getStatus.mockResolvedValue({
      ...now,
      running: true,
      enabled: true,
      certPath: "/data/certs/cert.pem",
    });
    const showItemInFolder = jest.fn();
    const writeText = jest.fn(async () => true);
    window.mainApi.shell = { showItemInFolder };
    window.mainApi.clipboard = { writeText };
    await renderSection();
    const row = await screen.findByTestId("mcp-connect-certificate");
    expect(row).toHaveTextContent("Dash made this for you");
    fireEvent.click(screen.getByRole("button", { name: "Show in Finder" }));
    expect(showItemInFolder).toHaveBeenCalledWith("/data/certs/cert.pem");
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Copy certificate to trust" }),
      );
    });
    expect(writeText).toHaveBeenCalledWith("/data/certs/cert.pem");
    expect(row).toHaveTextContent(/Copied$/);
  });

  it("says who can reach the server, following Other computers", async () => {
    installApi(jest.fn());
    const api = window.mainApi.mcpDashServer;
    api.getStatus.mockResolvedValue({ ...stopped, running: true });
    const others = { running: true, computers: [], url: null };
    api.getOtherComputers = jest
      .fn()
      .mockResolvedValue({ ...others, on: false });
    api.setOtherComputersOn = jest
      .fn()
      .mockResolvedValue({ ...others, on: true });
    await renderSection();
    expect(
      await screen.findByText(/its server is only open to this computer\.$/),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("switch", { name: "Let other computers connect" }),
      );
    });
    expect(
      screen.getByText(/the ones you allow under Other computers\.$/),
    ).toBeInTheDocument();
  });
});
