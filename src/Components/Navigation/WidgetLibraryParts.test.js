/**
 * The layout editor's Add tab parts (DASH-331, the Layout editor board):
 * a widget is a list row (its name, then its package), a group shows three
 * then "Show N more", and the filters are dash-react selects named Show,
 * Packages, Providers, Events and Handlers.
 */
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock(
  "react-dnd",
  () => ({ useDrag: () => [{ isDragging: false }, () => {}] }),
  { virtual: true },
);

const {
  WidgetGroup,
  WidgetFilterSelects,
  GROUP_PREVIEW,
} = require("./WidgetLibraryParts");

const item = (n) => ({
  key: `trops.pack.Widget${n}`,
  widget: { displayName: `Widget ${n}` },
});

describe("a group of widgets", () => {
  test("shows three, then Show N more lists the rest", () => {
    expect(GROUP_PREVIEW).toBe(3);
    render(
      <WidgetGroup label="Bots (built in)" items={[1, 2, 3, 4, 5].map(item)} />,
    );
    expect(screen.getByText("Bots (built in)")).toBeInTheDocument();
    expect(screen.getByText("Widget 3")).toBeInTheDocument();
    expect(screen.queryByText("Widget 4")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    expect(screen.getByText("Widget 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more$/ })).toBeNull();
  });

  test("a search or filter shows every match", () => {
    render(<WidgetGroup label="Mine" items={[1, 2, 3, 4].map(item)} showAll />);
    expect(screen.getByText("Widget 4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more$/ })).toBeNull();
  });

  test("with an empty cell picked, a row is a button that places it", () => {
    const onPick = jest.fn();
    render(<WidgetGroup label="Mine" items={[item(1)]} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: /Widget 1/ }));
    expect(onPick).toHaveBeenCalledWith("trops.pack.Widget1");
  });

  test("a row's second line is its package", () => {
    render(<WidgetGroup label="Mine" items={[item(1)]} />);
    expect(screen.getByText("@trops/pack")).toBeInTheDocument();
  });
});

describe("the filters", () => {
  test("Show, Packages, Providers, Events and Handlers set their filter", () => {
    const set = {};
    const setFilter = (name) => (v) => {
      set[name] = v;
    };
    render(
      <WidgetFilterSelects
        filters={{
          source: "all",
          group: "all",
          provider: "all",
          events: "all",
          handlers: "all",
        }}
        setFilter={setFilter}
        packages={["@trops/pack"]}
        providers={["slack"]}
      />,
    );
    const pick = (name, value) =>
      fireEvent.change(screen.getByRole("combobox", { name }), {
        target: { value },
      });
    pick("Show", "mine");
    pick("Packages", "@trops/pack");
    pick("Connections", "slack");
    pick("Events", "yes");
    pick("Handlers", "no");
    expect(set).toEqual({
      source: "mine",
      group: "@trops/pack",
      provider: "slack",
      events: "yes",
      handlers: "no",
    });
    expect(
      screen.getByRole("option", { name: "All Packages" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Events: Any" }),
    ).toBeInTheDocument();
  });
});
