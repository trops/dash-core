import React from "react";
import "@testing-library/jest-dom";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { SwapNotice, SwapWidget } from "./SwapWidget";
import { fitText, replacedText } from "./swapText";

const mockMap = {};
jest.mock("../../ComponentManager", () => ({
  ComponentManager: { map: () => mockMap, config: (k) => mockMap[k] || null },
}));
jest.mock("../../Context", () => ({
  ThemeContext: require("react").createContext({ currentTheme: {} }),
}));
jest.mock("../../hooks/useWidgetRegistryVersion", () => ({
  useWidgetRegistryVersion: () => 0,
}));
let mockRegistry;
jest.mock("../../hooks/useRegistrySearch", () => ({
  useRegistrySearch: () => mockRegistry,
  registryInstallArgs: (w) => ({
    scopedId: `@${w.packageScope}/${w.packageName}`,
    resolvedUrl: "https://example.test/p.zip",
  }),
}));
jest.mock("../Navigation/WidgetSidebar", () => ({
  sidebarWidgets: (map) =>
    Object.entries(map).map(([key, widget]) => ({ key, widget })),
}));
jest.mock("../Navigation/WidgetLibraryParts", () => ({
  widgetTitle: (key, w) => w.title || key,
}));
jest.mock("../Registry/RegistryAuthModal", () => ({
  RegistryAuthModal: ({ isOpen }) => (isOpen ? <div>sign in</div> : null),
}));
jest.mock("./AddFlows/addFlows", () => ({
  installedKeyFor: (map, w) => (map[w.key] ? w.key : null),
}));

const links = {
  sends: [
    { event: "designChanged", to: [], bots: [] },
    { event: "versionSaved", to: [], bots: [] },
  ],
  hears: [{ event: "opened", handler: "onProject", raws: [], from: [] }],
  total: 3,
};
const show = (props = {}) => {
  const handlers = { onSwap: jest.fn(), onKeep: jest.fn() };
  render(
    <SwapWidget
      name="Properties"
      component="me.wood.Properties"
      links={links}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
};
const cards = () =>
  [...document.querySelectorAll("[data-widget-key]")].map((n) => n.textContent);

beforeEach(() => {
  for (const k of Object.keys(mockMap)) delete mockMap[k];
  Object.assign(mockMap, {
    "me.wood.Properties": { title: "Properties" },
    "you.pick.Wood": {
      title: "Wood Picker",
      events: ["designChanged"],
      eventHandlers: ["onProject"],
    },
    "you.easy.Sizes": {
      title: "Easy Sizes",
      events: ["designChanged", "versionSaved"],
      eventHandlers: ["onProject"],
    },
  });
  mockRegistry = {
    flatWidgets: [
      {
        key: "Old",
        name: "Old One",
        packageScope: "them",
        packageName: "old",
      },
    ],
    isLoading: false,
    error: null,
    retry: jest.fn(),
  };
});

describe("SwapWidget (US-013)", () => {
  test("the widgets that fit best first, never the one being swapped", () => {
    show();
    expect(screen.getByText("Swap Properties")).toBeInTheDocument();
    const [a, b, c, ...none] = cards();
    expect(a).toMatch(/Easy Sizes.*Keeps all 3 connections/);
    expect(b).toMatch(/Wood Picker.*Keeps 2 of 3 connections/);
    expect(c).toMatch(/Old One.*Registry.*Connections not listed/);
    expect(none).toEqual([]);
  });

  test("Installed and Registry narrow the list", () => {
    show();
    fireEvent.click(screen.getByText("Installed"));
    expect(cards()).toHaveLength(2);
    fireEvent.click(screen.getByText("Registry"));
    expect(cards()).toHaveLength(1);
  });

  test("picks an installed one; Keep goes back", () => {
    const h = show();
    fireEvent.click(screen.getByText("Easy Sizes"));
    expect(h.onSwap).toHaveBeenCalledWith("you.easy.Sizes");
    fireEvent.click(screen.getByText("Keep Properties"));
    expect(h.onKeep).toHaveBeenCalled();
  });

  test("a registry one is installed, then swapped in", async () => {
    const install = jest.fn(async () => {
      mockMap.Old = { title: "Old One" };
    });
    window.mainApi = { widgets: { install } };
    const h = show();
    await act(async () => {
      fireEvent.click(screen.getByText("Old One"));
    });
    await waitFor(() => expect(h.onSwap).toHaveBeenCalledWith("Old"));
    expect(install).toHaveBeenCalledWith(
      "@them/old",
      "https://example.test/p.zip",
    );
  });

  test("an install that fails says why and swaps nothing", async () => {
    window.mainApi = {
      widgets: {
        install: async () => {
          throw new Error(
            "Error invoking remote method 'widget:install': Error: Offline",
          );
        },
      },
    };
    const h = show();
    await act(async () => {
      fireEvent.click(screen.getByText("Old One"));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't install Old One. Offline",
    );
    expect(h.onSwap).not.toHaveBeenCalled();
  });
});

describe("SwapNotice", () => {
  const send = {
    event: "versionSaved",
    to: [{ place: "p1", id: 2 }],
    bots: [{ name: "Triage" }],
  };
  const hear = { event: "designChanged", handler: "onDesign", raws: [] };
  test("says what was kept, lists the rest, and undoes", () => {
    const swap = {
      record: { kept: 3, total: 5, lost: { sends: [send], hears: [hear] } },
      was: "Properties",
      nameOf: () => "Projects",
      options: ({ send: s }) =>
        s ? [{ value: "a", kind: "event", event: "woodPicked", item: {} }] : [],
      onUndo: jest.fn(),
      onPick: jest.fn(),
    };
    render(<SwapNotice swap={swap} name="Wood Picker" />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Replaced Properties. 3 of 5 connections kept.",
    );
    const box = screen.getByLabelText("Not connected");
    expect(box).toHaveTextContent(
      "Projects listened to Properties for this. Triage started on this. Wood Picker doesn't send it.",
    );
    expect(box).toHaveTextContent("Wood Picker doesn't listen for this.");
    const select = within(box).getByLabelText("Version saved");
    fireEvent.change(select, { target: { value: "a" } });
    expect(swap.onPick).toHaveBeenCalledWith(
      "send:versionSaved",
      expect.objectContaining({ value: "a" }),
    );
    fireEvent.click(screen.getByText("Undo"));
    expect(swap.onUndo).toHaveBeenCalled();
  });
});

test("the words for one, some, all and none", () => {
  const f = (kept, total, known = true) => ({ kept, total, known });
  expect(fitText(f(0, 0))).toBeNull();
  expect(fitText(f(1, 1))).toBe("Keeps its connection");
  expect(fitText(f(0, 4))).toBe("Keeps none of 4 connections");
  expect(replacedText("A", f(0, 0))).toBe("Replaced A.");
  expect(replacedText("A", f(4, 4))).toBe(
    "Replaced A. All 4 connections kept.",
  );
  expect(replacedText("A", f(0, 4))).toBe(
    "Replaced A. None of 4 connections kept.",
  );
});
