/**
 * PublishWidgetModal — a widget that uses a connection only its maker has:
 * the connection goes out with it, or the publish stops and says why.
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("../../../hooks/useRegistryAuthGate", () => ({
  useRegistryAuthGate: () => ({
    ensureAuthed: async () => true,
    authGate: null,
  }),
}));

import { PublishWidgetModal } from "./PublishWidgetModal";

const ORDERS = {
  id: "@trops/orders",
  name: "Orders",
  runs: "npx @trops/orders-mcp",
  asks: ["API Key", "Store"],
  tools: 4,
};

function setup({ connections = [ORDERS], publish }) {
  const publishWidget = jest.fn(async (_app, _id, options) =>
    options.preview
      ? { success: true, preview: true, connections, connectionProblems: [] }
      : publish,
  );
  window.mainApi = {
    registry: {
      publishWidget,
      inspectWidgetPackage: async () => ({ success: true }),
    },
    registryAuth: {
      getStatus: async () => ({ authenticated: true }),
      getProfile: async () => ({ username: "trops", displayName: "T" }),
    },
    publisherKey: { describe: async () => ({ fingerprint: "abcd1234" }) },
  };
  const setIsOpen = jest.fn();
  render(
    <PublishWidgetModal
      isOpen
      setIsOpen={setIsOpen}
      appId="app"
      widget={{ name: "@trops/order-list", version: "1.0.0" }}
    />,
  );
  return { publishWidget, setIsOpen };
}

const publishButton = async () => {
  const all = await screen.findAllByRole("button", { name: /^Publish/ });
  return all[all.length - 1];
};

it("shows what goes out with it, and what doesn't", async () => {
  setup({});
  const part = await screen.findByTestId("own-connections");
  expect(part).toHaveTextContent("Your connection, published with it");
  expect(part).toHaveTextContent("@trops/orders");
  expect(part).toHaveTextContent("API Key and Store");
  expect(part).toHaveTextContent("What you filled in isn't published");
});

it("has nothing to say when every connection is one Dash knows", async () => {
  const { publishWidget } = setup({ connections: [] });
  await waitFor(() => expect(publishWidget).toHaveBeenCalled());
  expect(screen.queryByTestId("own-connections")).toBeNull();
});

it("says the connection went out", async () => {
  setup({
    publish: { success: true, newVersion: "1.0.1", connections: [ORDERS] },
  });
  await screen.findByTestId("own-connections");
  fireEvent.click(await publishButton());
  expect(
    await screen.findByText(/Published your connection/),
  ).toHaveTextContent("Published your connection @trops/orders");
});

it("one nobody else can run stops it: no way to publish anyway", async () => {
  const { setIsOpen } = setup({
    publish: {
      success: false,
      blocked: "connection",
      connectionProblems: [{ name: "Orders", text: "Only on your Mac." }],
    },
  });
  await screen.findByTestId("own-connections");
  fireEvent.click(await publishButton());
  expect(
    await screen.findByText("This widget can't be published yet"),
  ).toBeInTheDocument();
  expect(screen.getByText("Only on your Mac.")).toBeInTheDocument();
  expect(screen.queryByText(/anyway/i)).toBeNull();

  fireEvent.click(screen.getByText("Go back"));
  fireEvent.click(await publishButton());
  const opened = jest.fn();
  window.addEventListener("dash:open-page", opened, { once: true });
  fireEvent.click(await screen.findByText("Open Connections"));
  expect(opened.mock.calls[0][0].detail).toEqual({
    page: "providers",
    providerName: "Orders",
  });
  expect(setIsOpen).toHaveBeenCalledWith(false);
});
