/**
 * AllowCommands — Setup's "Review and allow" (TEAM-018 AC11; drawings 32 and
 * 34, John, 2026-12-29): a downloaded bot asks to run shell commands. Allow
 * them, or take its step out of the workflow, seeing first what that changes.
 *
 * @param {{ botId, name, commands, blocked }|null} ask  who asks, for what
 * @param {object[]} line    the workflow's bots, in order
 * @param {() => void} onClose
 * @param {() => void} onAllow
 * @param {(botId) => void} [onRemoveStep]
 */
import React, { useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Modal,
  Panel,
  PanelHeader,
} from "@trops/dash-react";
import { removalSays } from "./workflowModel";

const LINE = { borderTop: "1px solid var(--hairline)" };

const Win = ({ title, onClose, left = null, children, action }) => (
  <Modal isOpen setIsOpen={(o) => !o && onClose()} width="w-full max-w-lg">
    <Panel
      padding={false}
      spacing="p-0"
      className="dr-modal-surface flex flex-col w-full min-h-0 rounded-lg"
    >
      <PanelHeader title={title} />
      <div
        className="flex flex-col gap-4 p-4 overflow-y-auto"
        style={{ maxHeight: "65vh" }}
      >
        {children}
      </div>
      <div className="flex items-center gap-2 px-4 py-3" style={LINE}>
        {left}
        <span className="flex-1" />
        <Button2 title="Cancel" onClick={onClose} />
        {action}
      </div>
    </Panel>
  </Modal>
);

const Commands = ({ label, list }) => (
  <div className="flex flex-col gap-1 pt-3" style={LINE}>
    <Caption block>{label}</Caption>
    {list.map((c) => (
      <code key={c} className="text-xs font-mono break-words">
        {c}
      </code>
    ))}
  </div>
);

export function AllowCommands({
  ask,
  line = [],
  onClose,
  onAllow,
  onRemoveStep = null,
}) {
  const [removing, setRemoving] = useState(false);
  if (!ask) return null;
  const { name, botId, commands = [], blocked = [] } = ask;
  const one = commands.length === 1;
  if (removing)
    return (
      <Win
        title={`Remove the ${name}'s step?`}
        onClose={onClose}
        action={
          <Button
            danger
            title="Remove step"
            onClick={() => onRemoveStep(botId)}
          />
        }
      >
        <Caption block>
          The bot stays on the team, turned on or off as it is now. Its step
          leaves the workflow:
        </Caption>
        <div className="flex flex-col">
          {removalSays(line, botId).map((r) => (
            <div key={r.title} className="py-2.5" style={LINE}>
              <div className="text-sm font-medium">{r.title}</div>
              <Caption block>{r.text}</Caption>
            </div>
          ))}
        </div>
        <Caption block>
          You can undo this right after, or add the step back later.
        </Caption>
      </Win>
    );
  return (
    <Win
      title={`Allow the ${name}'s ${one ? "command" : "commands"}?`}
      onClose={onClose}
      left={
        onRemoveStep ? (
          // Its words line up with the text above, not its box.
          <span style={{ marginLeft: -12 }}>
            <Button3
              title="Remove its step…"
              onClick={() => setRemoving(true)}
            />
          </span>
        ) : null
      }
      action={
        <Button title={one ? "Allow it" : "Allow them"} onClick={onAllow} />
      }
    >
      <Caption block>
        The {name} can only run commands you allow.{" "}
        {one ? "This came" : "These came"} with the dashboard, and it needs{" "}
        {one ? "it" : "them"} for its step. It runs {one ? "it" : "them"} on
        this computer, in the folders it works in.
      </Caption>
      <Commands label="It asks to run" list={commands} />
      {blocked.length ? (
        <Commands label="It can never run" list={blocked} />
      ) : null}
      <div className="pt-3" style={LINE}>
        <Caption block>
          Don&apos;t want it to run {one ? "this" : "these"}? Remove its step
          from the workflow.
          {one
            ? ""
            : " To allow only some, open the bot's settings, under Commands."}
        </Caption>
      </div>
    </Win>
  );
}

export default AllowCommands;
