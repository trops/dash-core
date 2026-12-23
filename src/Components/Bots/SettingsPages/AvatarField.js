import React from "react";
import { Field } from "@trops/dash-react";
import {
  CHARACTERS,
  CHARACTER_COLORS,
  CharacterPicture,
  INITIALS,
} from "../BotCharacter";
import { Initials } from "../BotFace";

const word = (key) => key.charAt(0).toUpperCase() + key.slice(1);
const ring = (on) => `1px solid var(${on ? "--accent" : "--hairline"})`;

/**
 * Avatar, under Name in a bot's settings (app-navigation PRD NAV-014): 18
 * characters or its initials, and a character's colour; saved with Save.
 */
export const AvatarField = ({ name, value, color, onChange, onColor }) => {
  const picked = CHARACTERS.includes(value) ? value : INITIALS;
  return (
    <Field label="Avatar" testId="bot-avatar-field">
      <div
        role="radiogroup"
        aria-label="Avatar"
        className="flex flex-row flex-wrap gap-2"
        style={{ maxWidth: 572 }}
      >
        {[...CHARACTERS, INITIALS].map((key) => (
          <label
            key={key}
            title={word(key)}
            className="relative flex items-center justify-center cursor-pointer focus-within:ring-2"
            style={{
              width: 50,
              height: 50,
              borderRadius: 10,
              border: ring(key === picked),
              background: key === picked ? "var(--accent-soft)" : undefined,
            }}
          >
            <input
              type="radio"
              name="bot-avatar"
              className="sr-only"
              aria-label={word(key)}
              checked={key === picked}
              onChange={() => onChange(key)}
            />
            {key === INITIALS ? (
              <Initials name={name} size={30} />
            ) : (
              <CharacterPicture type={key} color={color} size={34} />
            )}
          </label>
        ))}
      </div>
      <div
        role="radiogroup"
        aria-label="Avatar color"
        className="flex flex-row flex-wrap items-center gap-2 pt-2"
      >
        {[null, ...Object.keys(CHARACTER_COLORS)].map((key) => {
          const on = (color || null) === key;
          const label = key ? word(key) : "Its own color";
          return (
            <label
              key={label}
              title={label}
              className="relative flex items-center justify-center cursor-pointer text-sm focus-within:ring-2"
              style={{
                height: 32,
                minWidth: 32,
                padding: key ? 0 : "0 10px",
                borderRadius: 8,
                border: ring(on),
                background: on ? "var(--accent-soft)" : undefined,
                // Initials have no colour to change.
                opacity: picked === INITIALS ? 0.4 : 1,
              }}
            >
              <input
                type="radio"
                name="bot-avatar-color"
                className="sr-only"
                aria-label={label}
                checked={on}
                disabled={picked === INITIALS}
                onChange={() => onColor(key)}
              />
              {key ? (
                <span
                  aria-hidden="true"
                  className="rounded-full"
                  style={{
                    width: 18,
                    height: 18,
                    background: CHARACTER_COLORS[key],
                  }}
                />
              ) : (
                label
              )}
            </label>
          );
        })}
      </div>
    </Field>
  );
};

export default AvatarField;
