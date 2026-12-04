/**
 * useMcpProvider calls through the widget's bound api (DASH-82): the
 * per-mount proxy MountTokenWrapper puts on WidgetContext adds the mount
 * token, so the main-process gate knows which placed copy is calling and
 * uses that copy's grant. Before, every call went through the app-wide
 * dashApi with no token, and all copies of a widget shared one grant.
 */
import React from "react";
import { render, act } from "@testing-library/react";
import { AppContext } from "../Context/App/AppContext";
import { WorkspaceContext } from "../Context/WorkspaceContext";
import { WidgetContext } from "../Context/WidgetContext";
import { useMcpProvider } from "./useMcpProvider";
import { makeBoundApi } from "../Api/makeBoundApi";

const PROVIDERS = {
  Notes: { type: "notes", providerClass: "mcp", mcpConfig: { command: "x" } },
};
const WIDGET = {
  name: "ai-built.notesfolder.NotesFolder",
  uuid: "1795112505506-ai-built.notesfolder.NotesFolder-3",
  selectedProviders: { notes: "Notes" },
};

function setup({ api = null, internal = false } = {}) {
  const dashApi = {
    mcpCallTool: jest.fn((server, tool, args, allowed, onSuccess) => {
      onSuccess(null, { result: { content: [] } });
      return true;
    }),
  };
  let hook = null;
  const Probe = () => {
    hook = useMcpProvider("notes", { autoConnect: false, internal });
    return null;
  };
  render(
    <AppContext.Provider value={{ dashApi, providers: PROVIDERS }}>
      <WorkspaceContext.Provider value={{ workspaceData: { id: 7 } }}>
        <WidgetContext.Provider value={{ widgetData: WIDGET, api }}>
          <Probe />
        </WidgetContext.Provider>
      </WorkspaceContext.Provider>
    </AppContext.Provider>,
  );
  return { dashApi, call: (...a) => hook.callTool(...a) };
}

beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore();
});

test("a placed widget's call carries its mount token (slot 7)", async () => {
  const rawCallTool = jest.fn().mockResolvedValue({ content: [] });
  const api = makeBoundApi({ mcp: { callTool: rawCallTool } }, "tok-123");
  const { dashApi, call } = setup({ api });
  await act(async () => {
    await call("read_file", { path: "Woodworking/Cart.md" });
  });
  expect(dashApi.mcpCallTool).not.toHaveBeenCalled();
  expect(rawCallTool).toHaveBeenCalledWith(
    "Notes",
    "read_file",
    { path: "Woodworking/Cart.md" },
    null,
    "ai-built.notesfolder.NotesFolder",
    7,
    "tok-123",
  );
});

test("its failure still rejects the call", async () => {
  const rawCallTool = jest.fn().mockRejectedValue(new Error("denied"));
  const api = makeBoundApi({ mcp: { callTool: rawCallTool } }, "tok-123");
  const { call } = setup({ api });
  await act(async () => {
    await expect(call("read_file", { path: "x" })).rejects.toThrow("denied");
  });
});

test("not mounted yet (no bound api) or Dash's own call: the app-wide api", async () => {
  const first = setup({ api: null });
  await act(async () => {
    await first.call("read_file", { path: "x" });
  });
  expect(first.dashApi.mcpCallTool).toHaveBeenCalledTimes(1);

  const rawCallTool = jest.fn().mockResolvedValue({ content: [] });
  const api = makeBoundApi({ mcp: { callTool: rawCallTool } }, "tok-123");
  const internal = setup({ api, internal: true });
  await act(async () => {
    await internal.call("read_file", { path: "x" });
  });
  expect(internal.dashApi.mcpCallTool).toHaveBeenCalledTimes(1);
  expect(rawCallTool).not.toHaveBeenCalled();
});
