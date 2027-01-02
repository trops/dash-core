import { act, renderHook } from "@testing-library/react";
import { useNavCollapsed } from "./useNavCollapsed";

const start = (id) =>
  renderHook(({ id: shown }) => useNavCollapsed(shown), {
    initialProps: { id },
  });

test("open at home; opening a dashboard narrows it; going home opens it", () => {
  const { result, rerender } = start(null);
  expect(result.current[0]).toBe(false);
  rerender({ id: 1 });
  expect(result.current[0]).toBe(true);
  rerender({ id: null });
  expect(result.current[0]).toBe(false);
});

test("opened by hand, it stays open from one dashboard to the next", () => {
  const { result, rerender } = start(null);
  rerender({ id: 1 });
  act(() => result.current[1](false));
  rerender({ id: 2 });
  expect(result.current[0]).toBe(false);
  // Home, then a dashboard: narrow again.
  rerender({ id: null });
  rerender({ id: 2 });
  expect(result.current[0]).toBe(true);
});

test("narrowed by hand at home, it stays narrow in a dashboard", () => {
  const { result, rerender } = start(null);
  act(() => result.current[1](true));
  expect(result.current[0]).toBe(true);
  rerender({ id: 1 });
  expect(result.current[0]).toBe(true);
});
