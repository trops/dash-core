import React, { useEffect, useRef } from "react";
import { CodeEditorInline } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";

const E = '[data-design="aurora"] .w-tc-editor.w-tc-editor';
const BOX = '[data-design="aurora"] .dash-command-editor';
const CSS = `
${E} textarea.w-tc-editor-text{background:transparent!important;border:0!important;box-shadow:none!important;opacity:1!important;font-family:inherit!important;caret-color:var(--text)!important}
${BOX}{background:var(--raised-2);border-color:var(--hairline-strong)}
${BOX} div{background:transparent!important}
${BOX}.dash-command-editor:focus-within{border-color:var(--accent)!important}
${E}{--color-prettylights-syntax-sublimelinter-gutter-mark:var(--text-2)}
`;

/**
 * A code editor types into a see-through field laid over its coloured text.
 * Dash's own field style would fill it in and hide the text: not here.
 */
export const CodeEditorStyle = () => <style>{CSS}</style>;

/**
 * CommandEditor — a command a check runs, shown whole and edited as bash
 * (bot-checks CHK-007 AC11). It's as tall as the command, then scrolls.
 *
 * @param {string} value
 * @param {(text) => void} onChange  on every key
 */
export function CommandEditor({
  value = "",
  onChange,
  label = "Command",
  placeholder = "npm test",
}) {
  const { hairline } = useConfigTokens();
  const box = useRef(null);
  // The editor has no name of its own to give its field.
  useEffect(() => {
    const field = box.current && box.current.querySelector("textarea");
    if (field) field.setAttribute("aria-label", label);
  });
  return (
    <div
      ref={box}
      data-testid="command-editor"
      className={`dash-command-editor w-full rounded-md border overflow-auto ${hairline}`}
      style={{ minHeight: 40, maxHeight: 240 }}
    >
      <CodeEditorStyle />
      <CodeEditorInline
        code={value}
        setCode={onChange}
        language="bash"
        placeholder={placeholder}
        uniqueKey="command"
      />
    </div>
  );
}
