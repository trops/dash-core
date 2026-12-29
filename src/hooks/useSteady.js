import { useCallback, useRef } from "react";

/**
 * useSteady — a function that stays the same one between redraws and always
 * runs the newest version of `fn`. It becomes a new one only when `deps`
 * change, so an effect that lists it runs again only then.
 */
export function useSteady(fn, deps) {
  const newest = useRef(fn);
  newest.current = fn;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback((...args) => newest.current(...args), deps);
}
