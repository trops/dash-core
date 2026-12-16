/**
 * ScreenApproveCard — a "You approve" check on a dashboard's Jobs screen
 * (DASH-339, the screen map's Jobs story): as the board, "Approve plan"
 * then "Send back…", which opens the note for the bot (and turns into
 * "Send back"). Its card on the screen already has the work's title, so it
 * has no heading of its own. "Edit <bot>'s checks ›" stays, last.
 *
 * `children`: the reviewer's verdict and the bot's work (NeedsYouCards).
 */
import React, { useState } from "react";
import { Button, Button2, Button3, TextArea } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { Box } from "./CardFrame";

export const ScreenApproveCard = ({
  botName,
  line = "",
  approveTitle = "Approve",
  busy = false,
  onApprove,
  onSendBack,
  onEditChecks = null,
  children,
}) => {
  const { muted } = useConfigTokens();
  const [reason, setReason] = useState("");
  const [noting, setNoting] = useState(false);
  return (
    <Box testId="job-waiting">
      {line ? (
        <span className={`text-xs ${muted}`} data-testid="job-waiting-check">
          {line}
        </span>
      ) : null}
      {children}
      {noting ? (
        <TextArea
          label={`Note for ${botName} if you send it back`}
          rows={2}
          value={reason}
          onChange={(v) => setReason(v)}
        />
      ) : null}
      <div className="flex flex-row flex-wrap items-center gap-2">
        <Button
          title={approveTitle}
          disabled={busy}
          onClick={() => onApprove()}
        />
        {noting ? (
          <Button2
            title="Send back"
            disabled={busy || !reason.trim()}
            onClick={() => onSendBack(reason.trim())}
          />
        ) : (
          <Button2
            title="Send back…"
            disabled={busy}
            onClick={() => setNoting(true)}
          />
        )}
        {onEditChecks ? (
          <Button3
            title={`Edit ${botName}'s checks ›`}
            size="sm"
            onClick={() => onEditChecks()}
          />
        ) : null}
      </div>
    </Box>
  );
};

export default ScreenApproveCard;
