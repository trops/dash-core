import React, { useRef, useState } from "react";
import { Sidebar } from "@trops/dash-react";

/**
 * The larger widget view's sections with their menu: the Settings menu's own
 * rows (left-aligned, the open one tinted — John, 2026-12-24). A click goes
 * to its section; scrolling marks the one on top.
 *
 * @param {{ items: [string, string][], refs: Object, onPick?: (key) => void,
 *           hairline?: string, children: React.ReactNode }} props
 */
export const WidgetSections = ({
  items,
  refs,
  onPick = null,
  hairline = "",
  children,
}) => {
  const [active, setActive] = useState(items[0] ? items[0][0] : null);
  const bodyRef = useRef(null);
  // When a click moved the page, its own scroll doesn't pick again: a short
  // last section never reaches the top.
  const clickedAt = useRef(0);

  function pick(key) {
    clickedAt.current = Date.now();
    setActive(key);
    if (onPick) onPick(key);
    const el = refs[key] && refs[key].current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "start" });
    }
  }

  function onScroll() {
    if (Date.now() - clickedAt.current < 300 || !bodyRef.current) return;
    const top = bodyRef.current.getBoundingClientRect().top + 40;
    const above = items
      .map(([key]) => ({ key, el: refs[key] && refs[key].current }))
      .filter((s) => s.el)
      .map((s) => ({ key: s.key, y: s.el.getBoundingClientRect().top }))
      .sort((a, b) => a.y - b.y);
    if (!above.length) return;
    const passed = above.filter((s) => s.y <= top);
    setActive((passed.length ? passed[passed.length - 1] : above[0]).key);
  }

  return (
    <div className="flex flex-row flex-1 min-h-0">
      <nav
        aria-label="Sections"
        className={`flex-shrink-0 w-44 flex flex-col gap-1 p-3 border-r ${hairline}`}
      >
        {items.map(([key, label]) => (
          <Sidebar.Item
            key={key}
            active={active === key}
            onClick={() => pick(key)}
          >
            {label}
          </Sidebar.Item>
        ))}
      </nav>
      <div
        ref={bodyRef}
        onScroll={onScroll}
        className="flex flex-col flex-1 min-h-0 overflow-y-auto gap-6 px-6 py-5"
      >
        {children}
      </div>
    </div>
  );
};
