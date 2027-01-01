import { useCallback, useEffect, useRef, useState } from "react";
import { copyText } from "../utils/copyText";

const SAID_FOR_MS = 2000;

/**
 * useCopy — a Copy button that says what happened: "Copied" or "Couldn't
 * copy" for 2 seconds, then its own name again.
 *
 * @param {string} [name] the button's name
 * @returns {[string, (text: string) => Promise<boolean>]} the button's title
 *   now, and copy(text)
 */
export function useCopy(name = "Copy") {
  const [said, setSaid] = useState("");
  const timer = useRef(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      clearTimeout(timer.current);
    };
  }, []);
  const copy = useCallback(async (text) => {
    const ok = !!text && (await copyText(text));
    if (!here.current) return ok;
    setSaid(ok ? "Copied" : "Couldn't copy");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(""), SAID_FOR_MS);
    return ok;
  }, []);
  return [said || name, copy];
}

export default useCopy;
