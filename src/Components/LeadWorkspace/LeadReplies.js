import React from "react";
import { Button2 } from "@trops/dash-react";

/**
 * LeadReplies — the replies a lead's answer offers, as buttons under it
 * (DASH-330, the screen map's LeadOpen: "Queue after #12", "Tonight").
 * Clicking one sends it as your message. Only under the latest answer.
 *
 * @param {string[]} replies  the answer's `replies` (utils/leadReplies.js)
 * @param {(text) => void} onSend
 * @param {boolean} [busy]  an answer is on its way
 */
export const LeadReplies = ({ replies = [], onSend, busy = false }) =>
  replies.length ? (
    <div
      className="flex flex-row flex-wrap items-center gap-2"
      data-testid="lead-replies"
    >
      {replies.map((r) => (
        <Button2
          key={r}
          size="sm"
          disabled={busy}
          onClick={() => onSend && onSend(r)}
        >
          {r}
        </Button2>
      ))}
    </div>
  ) : null;

export default LeadReplies;
