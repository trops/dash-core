/** Add, change and remove a model server by its URL (DASH-360). */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AppContext } from "../../../Context/App/AppContext";
import { OwnModelWindow } from "./OwnModelWindow";
import { useAiProviders } from "./useAiProviders";

const HOME = {
  id: "aip_1",
  type: "own-model",
  name: "Homelab",
  hasKey: false,
  usedBy: [],
  config: {
    baseURL: "http://192.168.1.40:11434",
    server: "ollama",
    models: [
      {
        value: "qwen3:32b",
        label: "qwen3:32b",
        can: { tools: true, images: false },
        contextLength: 32768,
      },
      {
        value: "gemma3:27b",
        label: "gemma3:27b",
        can: { tools: false, images: true },
        contextLength: null,
      },
    ],
  },
};

let saved;
let api;
let onClose;
beforeEach(() => {
  saved = [];
  onClose = jest.fn();
  api = {
    list: jest.fn(async () => ({ ok: true, providers: saved })),
    add: jest.fn(async () => {
      saved = [HOME];
      return { ok: true, provider: HOME };
    }),
    update: jest.fn(async () => ({ ok: true, provider: HOME })),
    refresh: jest.fn(async () => ({ ok: true, provider: HOME })),
    remove: jest.fn(async () => ({ ok: true })),
  };
  window.mainApi = { aiProviders: api };
});
afterEach(() => delete window.mainApi);

const Host = ({ server }) => (
  <OwnModelWindow
    server={server}
    actions={useAiProviders()}
    onClose={onClose}
  />
);
const open = async (server = null) => {
  if (server) saved = [server];
  render(
    <AppContext.Provider value={{ credentials: { appId: "app" } }}>
      <Host server={server} />
    </AppContext.Provider>,
  );
  await waitFor(() => expect(api.list).toHaveBeenCalled());
};
const type = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name) => fireEvent.click(screen.getByRole("button", { name }));

it("connects by URL and shows the models it found", async () => {
  await open();
  expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
  type("Its URL", "192.168.1.40:11434");
  press("Connect");
  expect(await screen.findByText("2 models found")).toBeInTheDocument();
  expect(api.add).toHaveBeenCalledWith("app", {
    type: "own-model",
    name: "Homelab",
    baseURL: "192.168.1.40:11434",
  });
  expect(screen.getByText("Connected · Ollama")).toBeInTheDocument();
  expect(screen.getByText("Uses tools · 32k context")).toBeInTheDocument();
  expect(
    screen.getByText("Reads pictures · can't use tools"),
  ).toBeInTheDocument();
  // Nothing changed since: Save only closes.
  press("Save");
  expect(onClose).toHaveBeenCalled();
  expect(api.update).not.toHaveBeenCalled();
});

it("says why it can't connect, and keeps what was typed", async () => {
  api.add.mockResolvedValue({
    ok: false,
    code: "unreachable",
    error: "Dash can't reach 10.0.0.9.",
  });
  await open();
  type("Its URL", "10.0.0.9");
  type("Its key (optional)", "sk-1");
  expect(screen.getByText(/travels unprotected/)).toBeInTheDocument();
  press("Connect");
  expect(await screen.findByRole("alert")).toHaveTextContent("can't reach");
  expect(api.add.mock.calls[0][1].apiKey).toBe("sk-1");
  expect(screen.getByLabelText("Its URL")).toHaveValue("10.0.0.9");
  expect(onClose).not.toHaveBeenCalled();
});

it("changes only what was changed", async () => {
  await open({ ...HOME, hasKey: true });
  expect(await screen.findByText("Connected · Ollama")).toBeInTheDocument();
  expect(api.refresh).toHaveBeenCalledWith("app", "aip_1");
  type("Name", "Garage");
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(api.update).toHaveBeenCalledWith("app", "aip_1", { name: "Garage" });
});

it("takes a saved key off", async () => {
  await open({ ...HOME, hasKey: true });
  press("Remove key");
  press("Save");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(api.update).toHaveBeenCalledWith("app", "aip_1", { apiKey: "" });
});

it("says when the machine is off, and still shows its last models", async () => {
  api.refresh.mockResolvedValue({
    ok: false,
    code: "unreachable",
    error: "Dash can't reach 192.168.1.40:11434.",
  });
  await open(HOME);
  expect(
    await screen.findByText("Can't be reached · Ollama"),
  ).toBeInTheDocument();
  expect(screen.getByText("qwen3:32b")).toBeInTheDocument();
});

it("won't remove one in use, and names what uses it", async () => {
  api.remove.mockResolvedValue({
    ok: false,
    code: "in-use",
    error: '"Homelab" is still in use.',
    usedBy: [
      { kind: "bot", name: "Coder" },
      { kind: "lead", name: "Lead" },
    ],
  });
  await open(HOME);
  press("Remove");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Homelab is in use by Coder, Lead.",
  );
  expect(onClose).not.toHaveBeenCalled();
  api.remove.mockResolvedValue({ ok: true });
  press("Remove");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});
