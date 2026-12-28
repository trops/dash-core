/**
 * CameCard.js: the card a job waits on you with after a check (DASH-223):
 * why it waits, and a button named for what it really does.
 */
import React from "react";
import { Button2, Button3 } from "@trops/dash-react";
import { Box, Head, useBar, useCardButtonSize } from "./CardFrame";

/**
 * What the "came to you" card says and does (DASH-223), from the timeline's
 * stoppedAt: why it waits, and a button named for what it really does.
 */
export function cameCardText({ botName, tries = 1, stoppedAt = null }) {
  const at = stoppedAt || {};
  const name = at.name || "A check";
  if (at.setup) {
    return {
      title: `A check couldn't run: ${name}`,
      why: at.reason || "",
      means: `${botName} did nothing wrong: the check's own settings need fixing. Fix them in Edit checks, then run the check again on the same work.`,
      retry: "Run the check again",
    };
  }
  if (at.isCheck) {
    return {
      title: `Waiting for you · ${name} didn't pass on try ${Math.max(1, tries)}`,
      why: at.reason || "",
      means: `Send it back and ${botName} works on it again with what failed; or close it and the job fails.`,
      retry: `Send it back to ${botName}`,
    };
  }
  return {
    title: "Waiting for you",
    why: at.reason || "",
    means: `Send it back and ${botName} runs again; or close it and the job fails.`,
    retry: `Send it back to ${botName}`,
  };
}

/** Checks that need a look: why, then one more try (named for what it does), or close it. */
export const CameCard = ({
  botName,
  title,
  why = "",
  means = "",
  retryTitle = "",
  busy = false,
  onRetry,
  onClose,
  onEditChecks = null,
}) => {
  const bar = useBar();
  const size = useCardButtonSize();
  const edit = onEditChecks ? (
    <Button3
      key="edit"
      title="Edit checks"
      size={size}
      disabled={busy}
      onClick={() => onEditChecks()}
    />
  ) : null;
  const retry = (
    <Button2
      key="retry"
      title={retryTitle || `Send it back to ${botName}`}
      size={size}
      disabled={busy}
      onClick={() => onRetry()}
    />
  );
  const close = (
    <Button3
      key="close"
      title="Close it (it fails)"
      size={size}
      disabled={busy}
      onClick={() => onClose()}
    />
  );
  return (
    <Box
      testId="job-came-card"
      actions={
        <div className="flex flex-row flex-wrap gap-2">
          {/* The bar's main button is its last. */}
          {bar ? [edit, close, retry] : [edit, retry, close]}
        </div>
      }
    >
      <Head>{title || "Waiting for you"}</Head>
      {why ? (
        <span className="text-sm" data-testid="job-came-why">
          {why}
        </span>
      ) : null}
      {means ? (
        <span className="text-xs" data-testid="job-came-means">
          {means}
        </span>
      ) : null}
    </Box>
  );
};
