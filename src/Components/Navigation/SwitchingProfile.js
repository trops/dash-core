import React from "react";
import { createPortal } from "react-dom";
import { Button2, Card, FontAwesomeIcon } from "@trops/dash-react";

/**
 * Switch to a profile once SwitchingProfile has been drawn: the switch keeps
 * Dash's main process busy, and nothing new draws until it's done.
 *
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
export async function switchProfile(appId, profileId) {
  await new Promise((resolve) => setTimeout(resolve, 150));
  try {
    const res = await window.mainApi?.profiles?.switch?.(appId, profileId);
    return res || { success: false };
  } catch (e) {
    return { success: false, error: e && e.message };
  }
}

/**
 * SwitchingProfile — over everything from the moment a profile is picked
 * until Dash reloads with it, which takes a few seconds (John, 2027-01-01:
 * nothing said the app was changing). If the switch fails it says so.
 *
 * @param {string|null} name  the profile being switched to; null: nothing
 * @param {string} [error]
 * @param {() => void} [onClose]  with an error, its Close
 */
export const SwitchingProfile = ({ name, error = "", onClose = null }) =>
  name
    ? createPortal(
        <div
          role={error ? "alertdialog" : "status"}
          aria-label={error ? "Couldn't switch profiles" : "Switching profiles"}
          data-testid="switching-profile"
          className="fixed inset-0 flex items-center justify-center"
          style={{ zIndex: 10050, background: "rgba(0, 0, 0, 0.6)" }}
        >
          <Card padding="p-6">
            <div className="flex flex-row items-center gap-4">
              {error ? null : (
                <FontAwesomeIcon
                  icon="arrows-rotate"
                  className="h-5 w-5 animate-spin"
                />
              )}
              <div className="flex flex-col gap-1">
                <span className="text-base font-semibold">
                  {error
                    ? `Couldn't switch to ${name}`
                    : `Switching to ${name}…`}
                </span>
                <span className="text-sm opacity-70">
                  {error || "Dash reloads in a few seconds."}
                </span>
              </div>
              {error ? <Button2 title="Close" onClick={onClose} /> : null}
            </div>
          </Card>
        </div>,
        document.body,
      )
    : null;
