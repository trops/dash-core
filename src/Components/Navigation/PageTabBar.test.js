/**
 * PageTabBar in the layout editor (DASH-331, the Layout editor board): with
 * one page it's just "+ Add page" on its own row (no tab strip, no
 * divider); with more pages it's today's tab strip, Add page included.
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";

jest.mock("react-dnd", () => ({ useDrop: () => [{ over: false }, () => {}] }), {
  virtual: true,
});

const { PageTabBar } = require("./PageTabBar");

const one = [{ id: "p1", name: "Home", order: 0 }];
const two = [...one, { id: "p2", name: "Page 2", order: 1 }];

describe("PageTabBar — the layout editor", () => {
  test("one page: Add page on its own row, no tab strip or divider", () => {
    const onAddPage = jest.fn();
    const { container } = render(
      <PageTabBar
        pages={one}
        activePageId="p1"
        editMode
        onAddPage={onAddPage}
      />,
    );
    expect(container.firstChild.className).not.toMatch(/dr-tabs|border-b/);
    expect(screen.queryByText("Home")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add page/ }));
    expect(onAddPage).toHaveBeenCalled();
  });

  test("more pages: the tab strip, with Add page", () => {
    const { container } = render(
      <PageTabBar
        pages={two}
        activePageId="p1"
        editMode
        onAddPage={jest.fn()}
      />,
    );
    expect(container.firstChild.className).toMatch(/dr-tabs/);
    expect(screen.getByText("Page 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Add page/ }),
    ).toBeInTheDocument();
  });

  test("viewing one page draws nothing", () => {
    const { container } = render(
      <PageTabBar pages={one} activePageId="p1" onAddPage={jest.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });
});
