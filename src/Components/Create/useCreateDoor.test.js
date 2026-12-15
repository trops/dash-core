import { renderHook, act } from "@testing-library/react";
import { useCreateDoor } from "./useCreateDoor";

jest.mock("./CreateWindow", () => ({ CreateWindow: () => null }));

test("dash:open-create opens it; a door with words (even empty, the Widget Builder's Ask the Dash team) opens on Ask AI", () => {
  const { result } = renderHook(() =>
    useCreateDoor({ activePageRef: { current: "p2" } }),
  );
  act(() => {
    window.dispatchEvent(
      new CustomEvent("dash:open-create", {
        detail: { making: { kind: "widget" }, draft: "" },
      }),
    );
  });
  expect(result.current.request).toMatchObject({
    making: { kind: "widget" },
    way: "ai",
  });
  act(() => result.current.open({ making: { kind: "bot" } }));
  expect(result.current.request.way).toBeNull();
  // An empty cell on the main grid is on the page being edited.
  act(() =>
    result.current.open({ cell: { gridItemId: 3, cellNumber: "1.1" } }),
  );
  expect(result.current.request.cell).toMatchObject({
    scope: "main",
    pageId: "p2",
  });
  act(() => result.current.close());
  expect(result.current.request).toBeNull();
});
