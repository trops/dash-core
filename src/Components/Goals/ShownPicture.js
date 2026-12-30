import React from "react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

const FIT = {
  // A small one in a list.
  small: { maxHeight: 300, objectFit: "contain", objectPosition: "top" },
  // Across the room there is, as tall as it gets.
  width: undefined,
  // All of it, as large as the window lets it.
  window: { maxHeight: "100%", maxWidth: "100%", objectFit: "contain" },
};

/** One kept picture, or why it isn't there. */
export const Shown = ({ picture: p, url, fit = "small" }) => {
  const { muted, hairline } = useConfigTokens();
  const frame = `rounded-md border ${hairline}`;
  if (url)
    return (
      <img
        src={url}
        alt={p.label}
        className={`block max-w-full ${fit === "window" ? "" : "w-full"} ${frame}`}
        style={FIT[fit]}
      />
    );
  return (
    <span className={`flex p-3 text-xs ${muted} ${frame}`}>
      {url === null ? "This picture isn't kept any more." : "Loading…"}
    </span>
  );
};
