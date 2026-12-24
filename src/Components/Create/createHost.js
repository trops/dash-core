import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * createHost — which window the Create window is drawn in.
 *
 * Two windows open side by side both hold on to the focus: the one behind
 * takes it back the moment a box in the front one is clicked, and nothing
 * can be typed. So a window that can open Create (a bot's window, Dashboard
 * settings) draws it inside itself: `const create = useHostedCreate(open)`.
 *
 * It goes in the front one of those open as Create opens, and stays there
 * until that window closes: moving it would start its conversation again.
 * With none open it's where DashboardStage puts it (`UnhostedCreate`: in the
 * app's Settings, or on the stage).
 */
const CreateHostContext = createContext(null);
let nextId = 1;

/** @param {React.ReactNode} node  the Create window, or null while closed */
export const CreateHostProvider = ({ node = null, children }) => {
  const [hosts, setHosts] = useState([]);
  const add = useCallback((id) => setHosts((h) => [...h, id]), []);
  const remove = useCallback(
    (id) => setHosts((h) => h.filter((x) => x !== id)),
    [],
  );
  // The window it opened in: an id, or null for none.
  const chosen = useRef({ open: false, id: null });
  if (!node) chosen.current = { open: false, id: null };
  else if (!chosen.current.open)
    chosen.current = {
      open: true,
      id: hosts.length ? Math.max(...hosts) : null,
    };
  else if (chosen.current.id !== null && !hosts.includes(chosen.current.id))
    chosen.current = { open: true, id: null };
  const hostId = chosen.current.id;
  const value = useMemo(
    () => ({ node, hostId, add, remove }),
    [node, hostId, add, remove],
  );
  return (
    <CreateHostContext.Provider value={value}>
      {children}
    </CreateHostContext.Provider>
  );
};

/**
 * For a window that can open Create: what to draw inside its Modal (the
 * Create window while it's this one's, else null).
 * @param {boolean} [isOpen]  whether this window shows
 */
export function useHostedCreate(isOpen = true) {
  const ctx = useContext(CreateHostContext);
  // Numbered as it opens, while rendering: a window inside another is
  // always the later one, also when both open at once.
  const id = useRef(null);
  if (!isOpen) id.current = null;
  else if (id.current === null) id.current = nextId++;
  const mine = id.current;
  const add = ctx && ctx.add;
  const remove = ctx && ctx.remove;
  useEffect(() => {
    if (!add || mine === null) return undefined;
    add(mine);
    return () => remove(mine);
  }, [add, remove, mine]);
  return ctx && mine !== null && ctx.hostId === mine ? ctx.node : null;
}

/** The Create window when no window hosts it. */
export const UnhostedCreate = () => {
  const ctx = useContext(CreateHostContext);
  return ctx && ctx.hostId === null ? ctx.node : null;
};
