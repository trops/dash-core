import React from "react";

/** The colours an app's card or window uses, as CSS variables. */
export const lookVars = (look) => ({
  "--b": look.brand,
  "--i": look.tile,
  "--g": look.glyph,
});

/** An app's logo on its brand colour, like an app icon. */
export const AppLogo = ({ look }) => (
  <span className="cx-ic" aria-hidden="true">
    {look.path ? (
      <svg viewBox="0 0 24 24">
        <path d={look.path} />
      </svg>
    ) : (
      look.letter
    )}
  </span>
);

/** Who makes a connection: "Official", "Community", "Custom"… */
export const MadeBy = ({ label }) => (
  <em className={`cx-by-tag ${label === "Official" ? "ok" : ""}`}>{label}</em>
);
