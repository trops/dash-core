/** A connection somebody published: set up from what came with the widget, or
 * from the registry when it's someone else's. */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("../Settings/connections/ConnectApp", () => ({
  __esModule: true,
  ConnectApp: ({ app }) => (
    <div role="dialog">
      {`${app.name} by ${app.maker} as ${app.mcp.type}: ${app.mcp.mcpConfig.registryId}`}
    </div>
  ),
}));

import { useConnectionSetup } from "./connectionSetup";

const setup = {
  id: "@bob/orders",
  name: "Orders",
  maker: "bob",
  tools: 2,
  mcpConfig: { transport: "stdio", registryId: "@bob/orders" },
  credentialSchema: {},
};
const need = {
  type: "orders",
  service: "orders",
  connector: "@bob/orders",
  named: "@bob/orders",
};
const Try = ({ need: n }) => {
  const s = useConnectionSetup(() => {});
  return (
    <div>
      <button onClick={() => s.setUp(n)}>Set up</button>
      {s.window}
    </div>
  );
};
const getPackage = jest.fn();
beforeEach(() => {
  getPackage.mockReset();
  window.mainApi = { registry: { getPackage } };
});
const BOBS = "Orders by bob as orders: @bob/orders";

it("from what its maker published with the widget", async () => {
  render(<Try need={{ ...need, setup }} />);
  fireEvent.click(screen.getByText("Set up"));
  expect(await screen.findByRole("dialog")).toHaveTextContent(BOBS);
  expect(getPackage).not.toHaveBeenCalled();
});

it("from the registry when the widget only names it", async () => {
  getPackage.mockResolvedValue({ type: "connection", setup });
  render(<Try need={need} />);
  fireEvent.click(screen.getByText("Set up"));
  expect(await screen.findByRole("dialog")).toHaveTextContent(BOBS);
  expect(getPackage).toHaveBeenCalledWith("@bob/orders");
});

it("not from a package that says it's another", async () => {
  getPackage.mockResolvedValue({ setup: { ...setup, id: "@eve/orders" } });
  render(<Try need={need} />);
  fireEvent.click(screen.getByText("Set up"));
  await waitFor(() => expect(getPackage).toHaveBeenCalled());
  expect(screen.queryByRole("dialog")).toBeNull();
});
