/**
 * pictureInput.js — giving a lead a picture (lead workspace LW-PIC): the +
 * in its message box, dropping one onto the conversation, and the small
 * pictures over the box until it's sent.
 */
import React, { useCallback, useRef, useState } from "react";
import { ButtonIcon, FontAwesomeIcon } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

const MAX_PICTURES = 5;
// No model reads more than this across; a bigger one is made smaller first.
const MAX_SIDE = 2000;
const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

const api = () => (window.mainApi && window.mainApi.bots) || null;
export const canSendPictures = () =>
  typeof window !== "undefined" &&
  !!api() &&
  typeof api().keepPicture === "function";

const readUrl = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });

/** The picture as a data URL, no more than MAX_SIDE across. */
async function pictureUrl(file) {
  const url = await readUrl(file);
  if (file.type === "image/gif") return url;
  const img = new Image();
  const loaded = await new Promise((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
  const side = Math.max(img.naturalWidth, img.naturalHeight);
  if (!loaded || side <= MAX_SIDE) return url;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round((img.naturalWidth * MAX_SIDE) / side);
  canvas.height = Math.round((img.naturalHeight * MAX_SIDE) / side);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(file.type);
}

const hasFiles = (e) =>
  Array.from((e.dataTransfer && e.dataTransfer.types) || []).includes("Files");

/**
 * @param {boolean} on  who it's with can take pictures
 * @returns {{ count, waiting, take: () => {file,label}[], button, strip,
 *   overlay, dropProps }}  `take` hands over what's added, and clears it
 */
export function usePictureInput(on = true) {
  const { muted, hairline, strong } = useConfigTokens();
  const usable = on && canSendPictures();
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [over, setOver] = useState(false);
  const picker = useRef(null);
  const seq = useRef(0);

  const add = useCallback(
    async (files) => {
      const all = Array.from(files || []);
      const good = all.filter((f) => TYPES.includes(f.type));
      setError(
        good.length < all.length
          ? "Dash can only send PNG, JPEG, GIF and WebP pictures."
          : items.length + good.length > MAX_PICTURES
            ? `Up to ${MAX_PICTURES} pictures in one message.`
            : null,
      );
      const fresh = good
        .slice(0, Math.max(0, MAX_PICTURES - items.length))
        .map((f) => ({ id: (seq.current += 1), from: f, label: f.name }));
      setItems((was) => [
        ...was,
        ...fresh.map(({ id, label }) => ({ id, label, file: null, url: null })),
      ]);
      for (const f of fresh) {
        let got;
        let url = null;
        try {
          url = await pictureUrl(f.from);
          got = await api().keepPicture(url);
        } catch (_e) {
          got = null;
        }
        if (got && got.file) {
          setItems((was) =>
            was.map((x) => (x.id === f.id ? { ...x, url, file: got.file } : x)),
          );
        } else {
          setItems((was) => was.filter((x) => x.id !== f.id));
          setError((got && got.error) || "Dash couldn't read that picture.");
        }
      }
    },
    [items.length],
  );

  const take = () => {
    const taken = items
      .filter((x) => x.file)
      .map(({ file, label }) => ({ file, label }));
    setItems([]);
    setError(null);
    return taken;
  };

  const button = usable ? (
    <>
      <input
        ref={picker}
        type="file"
        accept={TYPES.join(",")}
        multiple
        className="hidden"
        aria-label="Choose pictures"
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      <ButtonIcon
        icon="plus"
        iconSize="h-4 w-4"
        ariaLabel="Add a picture"
        className="shrink-0"
        onClick={() => picker.current && picker.current.click()}
      />
    </>
  ) : null;

  const strip =
    items.length || error ? (
      <div className="flex flex-col gap-1.5" data-testid="pictures-added">
        {items.length ? (
          <div className="flex flex-row flex-wrap gap-3 pt-2">
            {items.map((x) => (
              <span
                key={x.id}
                className="relative"
                style={{ width: 88, height: 64 }}
              >
                {x.url ? (
                  <img
                    src={x.url}
                    alt={x.label}
                    className={`rounded-md border ${hairline}`}
                    style={{ width: 88, height: 64, objectFit: "cover" }}
                  />
                ) : (
                  <span
                    className={`flex h-full w-full items-center justify-center rounded-md border text-xs ${hairline} ${muted}`}
                  >
                    Adding…
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`Remove ${x.label}`}
                  className="absolute flex items-center justify-center rounded-full"
                  // White on any theme, like the picture it sits on.
                  style={{
                    top: -8,
                    right: -8,
                    width: 20,
                    height: 20,
                    background: "#fff",
                    color: "#111",
                  }}
                  onClick={() =>
                    setItems((was) => was.filter((y) => y.id !== x.id))
                  }
                >
                  <FontAwesomeIcon icon="xmark" className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        {error ? (
          <span role="alert" className={`text-xs ${muted}`}>
            {error}
          </span>
        ) : null}
      </div>
    ) : null;

  const dropProps = usable
    ? {
        onDragOver: (e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        },
        onDragLeave: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOver(false);
        },
        onDrop: (e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          add(e.dataTransfer.files);
        },
      }
    : {};
  const overlay = over ? (
    <div
      className="absolute inset-0 z-20 p-2 pointer-events-none"
      data-testid="picture-drop"
    >
      <div
        className={`flex h-full w-full items-center justify-center rounded-lg text-sm font-semibold ${strong}`}
        style={{
          border: "2px dashed var(--accent, currentColor)",
          background: "color-mix(in srgb, var(--bg, #0b0d12) 85%, transparent)",
        }}
      >
        Drop a picture here
      </div>
    </div>
  ) : null;

  return {
    count: items.length,
    waiting: items.some((x) => !x.file),
    ready: items.length > 0 && items.every((x) => x.file),
    take,
    button,
    strip,
    overlay,
    dropProps,
  };
}
