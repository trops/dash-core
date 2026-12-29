/**
 * A widget keeps the same connection between redraws (mcp-providers PRD,
 * 2026-12-29). callTool used to be a new function whenever Dash redrew the
 * widget, so a widget that reads in an effect asked its service again each
 * time: about 200 identical calls in one burst, until Jira refused.
 */
import React, { useEffect } from "react";
import { render, act } from "@testing-library/react";
import { AppContext } from "../Context/App/AppContext";
import { WorkspaceContext } from "../Context/WorkspaceContext";
import { WidgetContext } from "../Context/WidgetContext";
import { useMcpProvider } from "./useMcpProvider";

const notes = (allowedTools) => ({
  type: "notes",
  providerClass: "mcp",
  mcpConfig: { command: "x" },
  allowedTools,
});

// Every redraw hands the widget new objects, as Dash does.
function Screen({ dashApi, pick = "Notes", dashboard = 7, allowed }) {
  return (
    <AppContext.Provider
      value={{
        dashApi,
        providers: { Notes: notes(allowed), Work: notes(allowed) },
      }}
    >
      <WorkspaceContext.Provider value={{ workspaceData: { id: dashboard } }}>
        <WidgetContext.Provider
          value={{
            widgetData: {
              name: "ai-built.notes.Notes",
              uuid: "w1",
              selectedProviders: { notes: pick },
              providers: [
                {
                  type: "notes",
                  providerClass: "mcp",
                  allowedTools: ["read", "write"],
                },
              ],
            },
            api: null,
          }}
        >
          <Reader />
        </WidgetContext.Provider>
      </WorkspaceContext.Provider>
    </AppContext.Provider>
  );
}
let write;
function Reader() {
  const { callTool } = useMcpProvider("notes", { autoConnect: false });
  write = () => callTool("write", {});
  useEffect(() => {
    callTool("read", {}).catch(() => {});
  }, [callTool]);
  return null;
}

let dashApi;
const asked = () => dashApi.mcpCallTool.mock.calls.map((c) => [c[0], c[6]]);
beforeEach(() => {
  jest.spyOn(console, "log").mockImplementation(() => {});
  dashApi = {
    mcpCallTool: jest.fn((_s, _t, _a, _allowed, done) =>
      done(null, { result: { content: [] } }),
    ),
  };
});
afterEach(() => console.log.mockRestore());

const show = async (screen, props) => {
  await act(async () => {
    const el = <Screen dashApi={dashApi} allowed={["read"]} {...props} />;
    if (screen) screen.rerender(el);
    else screen = render(el);
  });
  return screen;
};

test("redraws don't make a widget read again", async () => {
  const screen = await show();
  for (let i = 0; i < 5; i += 1) await show(screen);
  expect(asked()).toEqual([["Notes", 7]]);
});

test("another connection or dashboard does", async () => {
  const screen = await show();
  await show(screen, { pick: "Work" });
  await show(screen, { pick: "Work", dashboard: 8 });
  expect(asked()).toEqual([
    ["Notes", 7],
    ["Work", 7],
    ["Work", 8],
  ]);
});

test("a tool turned on or off later still counts", async () => {
  const screen = await show();
  await expect(write()).rejects.toThrow(/not allowed/);
  await show(screen, { allowed: ["read", "write"] });
  await act(async () => {
    await write();
  });
  expect(dashApi.mcpCallTool.mock.calls.at(-1)[1]).toBe("write");
});
