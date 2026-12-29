/**
 * Pictures — the pictures a step or a check kept (bot-checks CHK-009, John's
 * drawing 29, 2026-12-28): side by side, each under its name with its line
 * below. A click on any opens them all large in a window. Widgets use it too
 * (exported as JobPictures), with the pictures useDashboardJob gives them.
 */
import React, { useContext, useState } from "react";
import {
  Button3,
  FontAwesomeIcon,
  Modal,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { pictureKey, usePictures } from "../../hooks/usePictures";

const WIDTH = {
  md: { width: 300 },
  sm: { width: 168 },
  // In a sent message: no name over it.
  chat: { width: 240 },
  // Side by side across the room there is.
  fill: { flex: "1 1 0%", minWidth: 160 },
};
const SMALL = {
  maxHeight: 300,
  objectFit: "contain",
  objectPosition: "top",
};
const keyOf = (p) => (p.file ? pictureKey(p) : `${p.label}${p.src}`);

const Shown = ({ picture: p, url, whole = false, large = false }) => {
  const { muted, hairline } = useConfigTokens();
  const frame = `rounded-md border ${hairline}`;
  if (url)
    return (
      <img
        src={url}
        alt={p.label}
        className={`block max-w-full ${large ? "" : "w-full"} ${frame}`}
        style={large || whole ? undefined : SMALL}
      />
    );
  return (
    <span className={`flex p-3 text-xs ${muted} ${frame}`}>
      {url === null ? "This picture isn't kept any more." : "Loading…"}
    </span>
  );
};

/**
 * @param {Array}  pictures  [{ goalId, file, label, note }], or with their
 *                           `src` (a widget's)
 * @param {string} title     the window's title
 * @param {string} text      a line above them in the window
 * @param {string} size      "md" (Jobs) | "sm" (a list of checks) | "fill" |
 *                           "chat" (a sent message)
 * @param {string} link      a button with these words instead of them
 */
export const Pictures = ({
  pictures,
  title = "Pictures",
  text = "",
  size = "md",
  link = "",
}) => {
  const { muted, hairline } = useConfigTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  const urls = usePictures((pictures || []).filter((p) => p.file));
  const [open, setOpen] = useState(false);
  if (!pictures || !pictures.length) return null;
  const urlOf = (p) => (p.file ? urls[pictureKey(p)] : p.src || undefined);
  return (
    <div className="flex flex-row flex-wrap gap-4 py-1" data-testid="pictures">
      {link ? (
        <Button3 size="sm" title={link} onClick={() => setOpen(true)} />
      ) : null}
      {(link ? [] : pictures).map((p) => (
        <button
          key={keyOf(p)}
          type="button"
          aria-label={`Open ${p.label} large`}
          onClick={() => setOpen(true)}
          className="flex flex-col gap-1.5 max-w-full text-left cursor-pointer"
          style={WIDTH[size]}
        >
          {size === "chat" ? null : (
            <span className={`text-xs font-medium ${muted}`}>{p.label}</span>
          )}
          <Shown picture={p} url={urlOf(p)} whole={size === "fill"} />
          {p.note ? <span className={`text-xs ${muted}`}>{p.note}</span> : null}
        </button>
      ))}
      {open ? (
        <Modal isOpen setIsOpen={(o) => !o && setOpen(false)} size="xl">
          <div
            className={`flex flex-col h-full w-full rounded-lg border overflow-clip ${hairline} ${panel.backgroundColor || ""} ${panel.textColor || ""}`}
            data-testid="pictures-large"
          >
            <div
              className={`flex items-center justify-between gap-4 px-6 py-3 border-b ${hairline}`}
            >
              <span className="text-lg font-semibold">{title}</span>
              <button
                type="button"
                aria-label="Close"
                className={`p-2 cursor-pointer ${muted}`}
                onClick={() => setOpen(false)}
              >
                <FontAwesomeIcon icon="xmark" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto p-6 flex flex-col gap-5">
              {text ? <span className="text-sm">{text}</span> : null}
              <div className="flex flex-row gap-6 items-start">
                {pictures.map((p) => (
                  <div
                    key={keyOf(p)}
                    className="flex-1 min-w-0 flex flex-col gap-2"
                  >
                    <span className="text-sm font-semibold">{p.label}</span>
                    <Shown picture={p} url={urlOf(p)} large />
                    {p.note ? (
                      <span className={`text-sm ${muted}`}>{p.note}</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
};

export default Pictures;
