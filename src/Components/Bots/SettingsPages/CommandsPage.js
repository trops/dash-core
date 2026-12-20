import React, { useState } from "react";
import {
  AlertBanner,
  Button2,
  ButtonIcon3,
  Card,
  Field,
  InputText,
  ListRow,
  useDashTokens,
} from "@trops/dash-react";

// One-tap additions to "Runs without asking".
export const COMMON_COMMANDS = [
  "npm test",
  "git status",
  "git diff",
  "npm run lint",
  "git log",
  "ls",
];

/** The form keeps each list as lines of text. */
export const commandLines = (text) =>
  String(text || "")
    .split(/\n/)
    .map((c) => c.trim())
    .filter(Boolean);

/** A list of commands: removable rows, an add box, optional presets. */
function CommandList({ label, hint, text, setText, empty, common = [], name }) {
  const t = useDashTokens();
  const [draft, setDraft] = useState("");
  const cmds = commandLines(text);
  const save = (list) => setText(list.join("\n"));
  const add = (c) => {
    const v = String(c || "").trim();
    if (v && !cmds.includes(v)) save([...cmds, v]);
    setDraft("");
  };
  const presets = common.filter((c) => !cmds.includes(c));
  return (
    <Field label={label} hint={hint} testId={`commands-${name}`}>
      <Card variant="outline" padding="p-0" className="overflow-hidden">
        {cmds.length === 0 ? (
          <div className="px-3 py-2.5">
            <span className={`text-sm ${t.muted}`}>{empty}</span>
          </div>
        ) : null}
        {cmds.map((c, i) => (
          <div key={c} className={i ? `border-t ${t.hairline}` : ""}>
            <ListRow
              size="lg"
              className="rounded-none pr-4"
              chosen
              mono
              title={c}
              control={
                <ButtonIcon3
                  icon="xmark"
                  ariaLabel={`Remove ${c}`}
                  className="mr-2"
                  onClick={() => save(cmds.filter((x) => x !== c))}
                />
              }
            />
          </div>
        ))}
      </Card>
      <div className="flex items-center gap-2">
        <InputText
          className="flex-1"
          inputClassName="font-mono text-sm"
          height="h-9"
          value={draft}
          onChange={setDraft}
          onKeyDown={(e) => {
            if (e && e.key === "Enter") add(draft);
          }}
          placeholder="Add a command, e.g. npm run build"
          ariaLabel={`Add a command to ${name}`}
        />
        <Button2
          size="sm"
          title="Add"
          ariaLabel={`Add to ${name}`}
          disabled={!draft.trim()}
          onClick={() => add(draft)}
        />
      </div>
      {presets.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-sm ${t.muted}`}>Common:</span>
          {presets.map((c) => (
            <Button2
              key={c}
              size="sm"
              title={`+ ${c}`}
              onClick={() => add(c)}
            />
          ))}
        </div>
      ) : null}
    </Field>
  );
}

/**
 * Commands: the shell commands it runs without asking, and the ones it
 * never runs. They need all its built-in tools (Tools and permissions).
 */
export const CommandsPage = ({ form }) => {
  const {
    name,
    builtinTools,
    setBuiltinTools,
    allowedCommands,
    setAllowedCommands,
    blockedCommands,
    setBlockedCommands,
  } = form;
  const botName = name.trim() || "This bot";
  return (
    <div className="flex flex-col gap-4" data-testid="bot-commands">
      {/* The board's list first: what it runs without asking. */}
      <CommandList
        name="Runs without asking"
        hint={
          form.newBot
            ? "This bot may run these without asking you. Anything else asks first."
            : `${botName} may run these without asking you. Anything else asks first, by the rule in Tools and permissions.`
        }
        text={allowedCommands}
        setText={setAllowedCommands}
        empty="None yet: it asks before every command."
        // Add bot offers the board's four; Bot settings all six.
        common={form.newBot ? COMMON_COMMANDS.slice(0, 4) : COMMON_COMMANDS}
      />
      {/* Kept under it (no spot on the board): commands need its
          built-in tools, and the ones it never runs. */}
      {builtinTools !== "all" ? (
        <AlertBanner
          quiet
          showIcon={false}
          animate={false}
          variant="info"
          title={`${botName} can't run shell commands: its built-in tools are set to ${builtinTools === "none" ? "None" : "Read files"}.`}
        >
          <div>
            <Button2
              size="sm"
              title="Let it run commands"
              onClick={() => setBuiltinTools("all")}
            />
          </div>
        </AlertBanner>
      ) : null}
      <CommandList
        name="Never runs"
        label="Never runs"
        hint="Always blocked, whatever is listed: git push --force, git reset --hard, rm -rf, pushing to the main branch, and publishing a package."
        text={blockedCommands}
        setText={setBlockedCommands}
        empty="None of your own."
      />
    </div>
  );
};

export default CommandsPage;
