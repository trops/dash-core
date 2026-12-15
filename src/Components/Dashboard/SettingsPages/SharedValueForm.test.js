import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { SharedValueForm } from "./SharedValueForm";

// The Value box changes with the kind (John, 2026-12-15).
describe("SharedValueForm — Value", () => {
  const setup = () => {
    const onSave = jest.fn(async () => null);
    render(<SharedValueForm taken={[]} onSave={onSave} onCancel={() => {}} />);
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Inboxes" },
    });
    return onSave;
  };

  test("Text: a box; Add saves its value", async () => {
    const onSave = setup();
    expect(screen.queryByText("Choose…")).toBeNull();
    fireEvent.change(screen.getByLabelText("Inboxes"), {
      target: { value: "support" },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Add"));
    });
    expect(onSave.mock.calls[0][1].value).toBe("support");
  });

  test("Folder: a box and Choose…, which fills it from the folder picker", async () => {
    window.mainApi = {
      flows: { pickFolder: jest.fn(async () => ({ path: "/Users/me/Mail" })) },
    };
    const onSave = setup();
    fireEvent.change(screen.getByLabelText("Kind"), {
      target: { value: "folder" },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Choose…"));
    });
    expect(screen.getByLabelText("Inboxes").value).toBe("/Users/me/Mail");
    await act(async () => {
      fireEvent.click(screen.getByText("Add"));
    });
    expect(onSave.mock.calls[0][1].value).toBe("/Users/me/Mail");
    delete window.mainApi;
  });

  test("List: items as chips, added with Enter or Add item, removed with ✕", async () => {
    const onSave = setup();
    fireEvent.change(screen.getByLabelText("Kind"), {
      target: { value: "table" },
    });
    const box = screen.getByLabelText("Add an item to Inboxes");
    fireEvent.change(box, { target: { value: "support@acme.com" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.change(box, { target: { value: "Billing team" } });
    fireEvent.click(screen.getByText("Add item"));
    fireEvent.change(box, { target: { value: "spare" } });
    fireEvent.click(screen.getByText("Add item"));
    fireEvent.click(screen.getByLabelText("Remove spare"));
    await act(async () => {
      fireEvent.click(screen.getByText("Add"));
    });
    expect(onSave.mock.calls[0][1].value).toEqual([
      { key: "support@acme.com" },
      { key: "Billing team" },
    ]);
  });
});
