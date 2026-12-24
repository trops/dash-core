/**
 * The Create window opened from another window can be typed in: it's drawn
 * inside that window. Side by side, the one behind took the focus back the
 * moment its box was clicked (John, 2026-12-24: + New skill in a bot's
 * window).
 */
import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Modal } from "@trops/dash-react";
import {
  CreateHostProvider,
  UnhostedCreate,
  useHostedCreate,
} from "./createHost";

let mounts = 0;
const Create = () => {
  React.useEffect(() => {
    mounts += 1;
  }, []);
  return (
    <Modal isOpen setIsOpen={() => {}}>
      <button type="button">Back</button>
      <textarea aria-label="Ask" />
    </Modal>
  );
};

const Host = ({ name, children = null, hosts = true }) => {
  const create = useHostedCreate(hosts);
  return (
    <Modal isOpen setIsOpen={() => {}}>
      <button type="button">{name}</button>
      {children}
      <div data-testid={`in-${name}`}>{create ? "create" : "nothing"}</div>
      {create}
    </Modal>
  );
};

const app = (windows, node) => (
  <CreateHostProvider node={node}>
    {windows}
    <UnhostedCreate />
  </CreateHostProvider>
);
const settle = () => act(async () => {});

beforeEach(() => {
  mounts = 0;
});

it("the box keeps the focus over the window it was opened from", async () => {
  const bot = <Host name="bot" />;
  const { rerender } = render(app(bot, null));
  await settle();
  rerender(app(bot, <Create />));
  await settle();
  const box = screen.getByLabelText("Ask");
  act(() => box.focus());
  expect(box).toHaveFocus();
  expect(screen.getByTestId("in-bot")).toHaveTextContent("create");
});

it("goes in the front window, also when both opened at once", async () => {
  const both = (
    <Host name="settings">
      <Host name="bot" />
    </Host>
  );
  const { rerender } = render(app(both, null));
  await settle();
  rerender(app(both, <Create />));
  await settle();
  expect(screen.getByTestId("in-bot")).toHaveTextContent("create");
  expect(screen.getByTestId("in-settings")).toHaveTextContent("nothing");
  expect(screen.getAllByLabelText("Ask")).toHaveLength(1);
});

it("a window opened later doesn't take it: what was typed stays", async () => {
  const { rerender } = render(app(null, <Create />));
  await settle();
  fireEvent.change(screen.getByLabelText("Ask"), { target: { value: "hi" } });
  rerender(app(<Host name="bot" />, <Create />));
  await settle();
  expect(screen.getByLabelText("Ask")).toHaveValue("hi");
  expect(mounts).toBe(1);
});

it("still shows when its window closes, and goes when it's closed", async () => {
  const { rerender } = render(app(<Host name="bot" />, null));
  await settle();
  rerender(app(<Host name="bot" />, <Create />));
  await settle();
  rerender(app(null, <Create />));
  await settle();
  expect(screen.getAllByLabelText("Ask")).toHaveLength(1);
  rerender(app(null, null));
  await settle();
  expect(screen.queryByLabelText("Ask")).toBeNull();
});

it("a window that isn't showing never holds it", async () => {
  const shut = <Host name="bot" hosts={false} />;
  const { rerender } = render(app(shut, null));
  await settle();
  rerender(app(shut, <Create />));
  await settle();
  expect(screen.getByTestId("in-bot")).toHaveTextContent("nothing");
  expect(screen.getAllByLabelText("Ask")).toHaveLength(1);
});
