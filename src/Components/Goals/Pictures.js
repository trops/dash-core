/**
 * Pictures — the pictures a step or a check kept (bot-checks CHK-009, John's
 * drawing 29, 2026-12-28): side by side, each under its name with its line
 * below. A click on any opens it in a window (PicturesWindow). Widgets use it
 * too (exported as JobPictures), with the pictures useDashboardJob gives them.
 */
import React, { useContext, useState } from "react";
import { Button3 } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import {
  JobPicturesContext,
  pictureKey,
  usePictures,
} from "../../hooks/usePictures";
import { NextPrevious, PictureNames } from "./PictureSwitch";
import { PicturesWindow } from "./PicturesWindow";
import { Shown } from "./ShownPicture";

const WIDTH = {
  md: { width: 300 },
  sm: { width: 168 },
  // In a sent message: no name over it.
  chat: { width: 240 },
  // Side by side across the room there is.
  fill: { flex: "1 1 0%", minWidth: 160 },
};
// A widget's has no file: its image, whatever name it's shown with.
export const keyOf = (p) => (p.file ? pictureKey(p) : p.src || p.label);

/**
 * @param {Array}  pictures  [{ goalId, file, label, note }], or with their
 *                           `src` (a widget's)
 * @param {string} title     the window's title
 * @param {string} text      a line above them in the window
 * @param {string} size      "md" (Jobs) | "sm" (a list of checks) | "fill" |
 *                           "chat" (a sent message) | "one" (one at a time,
 *                           across the room there is; the newest first)
 * @param {string} link      a button with these words instead of them
 * @param {object} job       the job they're from (a widget's
 *                           useDashboardJob job): the window has all of its
 *                           pictures. On Dash's own screens it's known.
 */
export const Pictures = ({
  pictures,
  title = "Pictures",
  text = "",
  size = "md",
  link = "",
  job = null,
}) => {
  const { muted } = useConfigTokens();
  const onScreen = useContext(JobPicturesContext);
  const list = pictures || [];
  const urls = usePictures(list.filter((p) => p.file));
  const [open, setOpen] = useState(null);
  const [picked, setPicked] = useState(null);
  if (!list.length) return null;
  const urlOf = (p) => (p.file ? urls[pictureKey(p)] : p.src || undefined);
  const newest = list.length - 1;
  // One at a time: the one you picked, while it's there, else the newest.
  const found = list.findIndex((p) => p.label === picked);
  const at = found < 0 ? newest : found;
  const shown = link ? [] : size === "one" ? [list[at]] : list;
  return (
    <div className="flex flex-col gap-2 py-1" data-testid="pictures">
      {size === "one" && !link && list.length > 1 ? (
        <div className="flex flex-row flex-wrap items-center justify-between gap-2">
          <PictureNames
            pictures={list}
            at={at}
            onPick={(i) => setPicked(list[i].label)}
          />
          <NextPrevious
            at={at}
            count={list.length}
            onPick={(i) => setPicked(list[i].label)}
          />
        </div>
      ) : null}
      <div className="flex flex-row flex-wrap gap-4">
        {link ? (
          <Button3
            size="sm"
            title={link}
            onClick={() => setOpen(list[newest])}
          />
        ) : null}
        {shown.map((p) => (
          <button
            key={size === "one" ? "one" : keyOf(p)}
            type="button"
            aria-label={`Open ${p.label} large`}
            onClick={() => setOpen(p)}
            className="flex flex-col gap-1.5 max-w-full text-left cursor-pointer"
            style={size === "one" ? { width: "100%" } : WIDTH[size]}
          >
            {size === "chat" || (size === "one" && list.length > 1) ? null : (
              <span className={`text-xs font-medium ${muted}`}>{p.label}</span>
            )}
            <Shown
              picture={p}
              url={urlOf(p)}
              fit={size === "fill" || size === "one" ? "width" : "small"}
            />
            {p.note ? (
              <span className={`text-xs ${muted}`}>{p.note}</span>
            ) : null}
          </button>
        ))}
      </div>
      {open ? (
        <PicturesWindow
          pictures={list}
          opened={open}
          job={job || onScreen}
          title={title}
          text={text}
          keyOf={keyOf}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
};

export default Pictures;
