/**
 * PicturesWindow — a job's pictures one at a time, as large as the window
 * (bot-checks CHK-009 AC11, John's drawings 35 and 36, 2026-12-29): each in
 * the same place, so what changed stands out. Side by side is a choice.
 */
import React, { useContext, useEffect, useState } from "react";
import {
  FontAwesomeIcon,
  Modal,
  SegmentedControl,
  ThemeContext,
  getStylesForItem,
  themeObjects,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import {
  pictureKey,
  useAllJobPictures,
  usePictures,
} from "../../hooks/usePictures";
import { openAt, picturesInOrder } from "./jobPictures";
import { Next, PictureNames, Previous } from "./PictureSwitch";
import { Shown } from "./ShownPicture";

const LOOKS = [
  { value: "one", label: "One at a time" },
  { value: "side", label: "Side by side" },
];

const Key = ({ children }) => {
  const { hairline } = useConfigTokens();
  return (
    <kbd className={`rounded border px-1.5 text-xs font-sans ${hairline}`}>
      {children}
    </kbd>
  );
};

/**
 * @param {Array}    pictures  the ones that were clicked among
 * @param {object}   opened    the one clicked
 * @param {object}   job       their job, for the rest of its pictures; or null
 * @param {function} keyOf     what makes two the same picture
 */
export const PicturesWindow = ({
  pictures,
  opened,
  job = null,
  title,
  text = "",
  keyOf,
  onClose,
}) => {
  const { muted, hairline } = useConfigTokens();
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  const panel = getStylesForItem(themeObjects.PANEL, currentTheme, {
    grow: false,
  });
  // A widget's job has its pictures; Dash's own are read from its steps.
  const given = job && Array.isArray(job.pictures) ? job.pictures : null;
  const read = useAllJobPictures(given ? null : job);
  const all = given || picturesInOrder(read, keyOf);
  const list =
    all.some((p) => keyOf(p) === keyOf(opened)) ||
    (opened.label === "Before" && all.some((p) => /^Now\b/.test(p.label)))
      ? all
      : pictures;
  const urls = usePictures([...list, ...pictures].filter((p) => p.file));
  const urlOf = (p) => (p.file ? urls[pictureKey(p)] : p.src || undefined);
  const [picked, setPicked] = useState(opened);
  const [look, setLook] = useState("one");
  const at = openAt(list, picked, keyOf);
  const pick = (i) => list[i] && setPicked(list[i]);
  const count = list.length;
  const one = look === "one" || count < 2;
  useEffect(() => {
    const onKey = (e) => {
      const to = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!to || !one || e.altKey || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      pick(at + to);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const more = list !== pictures && count > pictures.length;
  const id = job && job.item && job.item.id;
  const now = list[at];
  // Its own line, else what was said of the ones clicked among.
  const line =
    now.note || (pictures.some((p) => keyOf(p) === keyOf(now)) ? text : "");
  return (
    <Modal isOpen setIsOpen={(o) => !o && onClose()} size="xl">
      <div
        className={`flex flex-col h-full w-full rounded-lg border overflow-clip ${hairline} ${panel.backgroundColor || ""} ${panel.textColor || ""}`}
        data-testid="pictures-large"
      >
        <div
          className={`flex flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-3 border-b ${hairline}`}
        >
          <span className="text-lg font-semibold flex-1">
            {more ? [id, "Pictures"].filter(Boolean).join(" · ") : title}
          </span>
          {one && count > 1 ? (
            <PictureNames pictures={list} at={at} onPick={pick} />
          ) : null}
          <div className="flex flex-row items-center justify-end gap-3 flex-1">
            {count > 1 ? (
              <SegmentedControl
                ariaLabel="How they're shown"
                size="md"
                value={look}
                onChange={setLook}
                options={LOOKS}
              />
            ) : null}
            <button
              type="button"
              aria-label="Close"
              className={`p-2 cursor-pointer ${muted}`}
              onClick={onClose}
            >
              <FontAwesomeIcon icon="xmark" />
            </button>
          </div>
        </div>
        {one ? (
          <div className="flex-1 min-h-0 flex flex-row items-center gap-4 px-6 py-3.5">
            {count > 1 ? (
              <Previous at={at} count={count} onPick={pick} />
            ) : null}
            <div className="flex-1 min-w-0 h-full flex items-center justify-center">
              <Shown picture={now} url={urlOf(now)} fit="window" />
            </div>
            {count > 1 ? <Next at={at} count={count} onPick={pick} /> : null}
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-auto p-6 flex flex-col gap-5">
            {text ? <span className="text-sm">{text}</span> : null}
            <div className="flex flex-row gap-6 items-start">
              {(pictures.length > 1 ? pictures : list).map((p) => (
                <div
                  key={keyOf(p)}
                  className="flex-1 min-w-0 flex flex-col gap-2"
                >
                  <span className="text-sm font-semibold">{p.label}</span>
                  <Shown picture={p} url={urlOf(p)} fit="width" />
                  {p.note ? (
                    <span className={`text-sm ${muted}`}>{p.note}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        )}
        {one && (count > 1 || line) ? (
          <div
            className={`grid items-center gap-4 px-6 py-2.5 border-t text-sm ${hairline}`}
            style={{ gridTemplateColumns: "1fr auto 1fr" }}
          >
            <span className={muted}>{line}</span>
            <span>{count > 1 ? `${at + 1} of ${count}` : ""}</span>
            {count > 1 ? (
              <span
                className={`flex flex-row items-center justify-end gap-1.5 ${muted}`}
              >
                <Key>←</Key>
                <Key>→</Key> to switch
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
};
