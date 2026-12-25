import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { AppContext } from "../../Context/App/AppContext";
import { ConnectionNote, NeededConnector } from "./ConnectionNote";

const OC = "@oomol-lab/open-connector/algolia";
const need = { type: "algolia", tools: ["list_indices"], connector: OC };
const api = (more) => ({
  type: "algolia",
  providerClass: "mcp",
  connector: { id: OC },
  toolNames: ["list_indices", "search"],
  allowedTools: null,
  mcpConfig: { transport: "openconnector" },
  ...more,
});
const show = (providers, name, dashApi = {}) => {
  const value = {
    providers,
    dashApi,
    credentials: { appId: "app" },
    refreshProviders: jest.fn(),
  };
  const ui = (v) => (
    <AppContext.Provider value={v}>
      <ConnectionNote need={need} name={name} />
    </AppContext.Provider>
  );
  const r = render(ui(value));
  return { value, again: (p) => r.rerender(ui({ ...value, providers: p })) };
};

test("says nothing when the pick works", () => {
  show({ API: api() }, "API");
  expect(screen.queryByTestId("connection-tool-off")).toBeNull();
  expect(screen.queryByTestId("connection-none")).toBeNull();
});

test("Turn it on allows the tool on the connection, keeping the others", () => {
  const saveProvider = jest.fn((_a, _n, _d, done) => done({}, {}));
  const { value, again } = show(
    { API: api({ allowedTools: ["search"] }) },
    "API",
    { saveProvider },
  );
  expect(screen.getByText("list_indices")).toBeTruthy();
  fireEvent.click(screen.getByText("Turn it on"));
  expect(saveProvider.mock.calls[0].slice(0, 2)).toEqual(["app", "API"]);
  expect(saveProvider.mock.calls[0][2].allowedTools).toEqual([
    "search",
    "list_indices",
  ]);
  expect(value.refreshProviders).toHaveBeenCalled();
  again({ API: api({ allowedTools: ["search", "list_indices"] }) });
  expect(screen.getByRole("status").textContent).toMatch(/Tool turned on/);
});

test("a save that failed says so", () => {
  show({ API: api({ allowedTools: [] }) }, "API", {
    saveProvider: (_a, _n, _d, done) =>
      done({}, { error: true, message: "no" }),
  });
  fireEvent.click(screen.getByText("Turn it on"));
  expect(screen.getByRole("alert").textContent).toBe("Couldn't turn it on: no");
});

test("none has the tool: names it", () => {
  show({ API: api({ toolNames: ["search"] }) }, null);
  expect(screen.getByTestId("connection-none").textContent).toMatch(
    /None of your Algolia connections have the tool this widget needs:list_indices/,
  );
});

test("none is the connector it was built for", () => {
  show({ Mine: api({ connector: { id: "own" } }) }, null);
  expect(screen.getByTestId("connection-none").textContent).toMatch(
    /None of your Algolia connections are the one this widget was built for/,
  );
});

test("says which connector it needs", () => {
  render(<NeededConnector need={need} />);
  expect(screen.getByTestId("needs-connector").textContent).toBe(`Needs ${OC}`);
});
