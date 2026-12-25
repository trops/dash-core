import React from "react";
import { Button3, Caption, Card, SelectInput } from "@trops/dash-react";
import { WaysPicker } from "../../Messages/WaysPicker";
import { endsSay, useMessageSettings } from "../../Messages/messageWays";

const WHEN = [
  { value: "same", label: "Same as my Notifications settings" },
  { value: "every", label: "Every time" },
  { value: "never", label: "Never for this workflow" },
];

/** What the line's last row says after "Tell me how it went". */
export const endAlso = (shownIn, message) =>
  [
    shownIn ? `show the result in the ${shownIn} widget` : null,
    { every: "message me every time", never: "no message" }[
      message && message.when
    ],
  ]
    .filter(Boolean)
    .map((t) => ` · ${t}`)
    .join("");

/**
 * How you're told a job ended (bot-teams TEAM-018 AC33): always in the
 * lead's panel, and as a message the way your Notifications settings say,
 * every time (picked where), or never for this workflow. Saves at once.
 *
 * @param {{ when, ways? }} message  the team's `endMessage`
 * @param {(message) => void} onChange
 * @param {() => void} [onOpenNotifications]
 */
export function EndMessage({ message, onChange, onOpenNotifications = null }) {
  const settings = useMessageSettings();
  const when = (message && message.when) || "same";
  const ways = (message && message.ways) || null;
  return (
    <div className="flex flex-col gap-2" data-testid="workflow-end-message">
      <Card variant="outline" padding="p-0">
        <div className="flex items-center gap-3 px-3 py-2.5 text-sm">
          <span className="flex-1">In the lead&apos;s panel</span>
          <Caption>Always</Caption>
        </div>
        <div
          className="flex flex-col gap-3 px-3 py-2.5 text-sm"
          style={{ borderTop: "1px solid var(--hairline)" }}
        >
          <div className="flex items-center gap-3">
            <span className="flex-1 whitespace-nowrap">Send me a message</span>
            <div className="min-w-0" style={{ width: 260 }}>
              <SelectInput
                size="sm"
                ariaLabel="Send me a message"
                value={when}
                options={WHEN}
                onChange={(v) =>
                  onChange({ when: v, ...(v === "every" ? { ways } : {}) })
                }
              />
            </div>
          </div>
          {when === "every" ? (
            <WaysPicker
              label="Send it to"
              value={ways}
              onChange={(w) => onChange({ when: "every", ways: w })}
            />
          ) : null}
        </div>
      </Card>
      <div className="flex items-center gap-2">
        <Caption>
          {when === "never"
            ? "No message when a job from this workflow ends. It still shows in the lead's panel."
            : when === "every"
              ? "You get a message each time a job ends, pass or fail."
              : endsSay(settings)}
        </Caption>
        {when === "same" && onOpenNotifications ? (
          <Button3 title="Change" size="sm" onClick={onOpenNotifications} />
        ) : null}
      </div>
    </div>
  );
}

export default EndMessage;
