import React from "react";
import { ChatMessage } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { Pictures } from "../Goals/Pictures";

/**
 * YouMessage — what you sent, in a conversation: your pictures (LW-PIC),
 * your words, and the spots you marked on a preview.
 */
export const YouMessage = ({ message: m }) => {
  const { muted } = useConfigTokens();
  return (
    <>
      {/* Asked from outside the app: who sent it. */}
      {m.via ? (
        <span
          className={`block text-right text-xs pb-1 ${muted}`}
          data-testid="ask-sent-via"
        >
          {m.via === "mcp"
            ? "Sent through Dash's MCP server"
            : `Sent by ${m.via} through Dash's MCP server`}
        </span>
      ) : null}
      <ChatMessage role="you">
        {m.pictures && m.pictures.length ? (
          <Pictures pictures={m.pictures} title="Pictures" size="chat" />
        ) : null}
        {m.text}
        {/* A fix with marked spots: what you marked, small. */}
        {m.marks && m.marks.count ? (
          <span
            className="flex flex-row items-center gap-2 mt-2"
            data-testid="ask-you-marks"
          >
            {m.marks.thumb ? (
              <img
                src={m.marks.thumb}
                alt="The spots you marked on the preview"
                className="rounded"
                style={{ width: 72 }}
              />
            ) : null}
            <span className="text-xs font-semibold">
              {m.marks.count === 1
                ? "Marked spot · 1"
                : `Marked spots · ${m.marks.count}`}
            </span>
          </span>
        ) : null}
      </ChatMessage>
    </>
  );
};

export default YouMessage;
