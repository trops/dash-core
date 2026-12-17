import React, { useEffect, useRef, useState } from "react";
import {
  AlertBanner,
  Button2,
  ConfirmationModal,
  Field,
  InputText,
  Card,
  ListRow,
  TextArea,
  useDashTokens,
} from "@trops/dash-react";
import { BuiltinInstructions } from "../../Settings/details/BuiltinInstructions";
import { TestResult } from "../TestResult";
import {
  BOT_TEMPLATES,
  editedSinceTemplate,
  templateFill,
  templateOf,
} from "../botTemplates";

export const SOUL_BOX = { height: "220px", resize: "vertical" };
const LEAD_BOX = { height: "128px", resize: "vertical" };
// Add bot's SOUL.md: the board's 96px box, growing with what's typed.
const NEW_SOUL_BOX = { minHeight: "160px" };
// The New bot board's card order (DASH-337).
const ORDER = ["review", "ci", "docs"];

/**
 * Add bot's templates (DASH-288): three cards; none picked is a blank bot.
 * Picking one fills in the name, SOUL.md, skills, services, built-in tools
 * and commands (only skills and providers this Dash has; the rest are
 * named under the cards). Picking the chosen one again goes back to blank.
 * Over a name or SOUL.md the user wrote it asks before replacing it.
 */
function TemplatePicker({ form }) {
  const t = useDashTokens();
  const {
    name,
    setName,
    instructions,
    setInstructions,
    newBot,
    skillsState,
    availableServers,
    setSelectedServers,
    setBuiltinTools,
    setAllowedCommands,
  } = form;
  const [asking, setAsking] = useState(undefined);
  const [library, setLibrary] = useState([]);
  const gridRef = useRef(null);
  useEffect(() => {
    let live = true;
    const api = window.mainApi && window.mainApi.skills;
    if (!api || !api.list) return undefined;
    Promise.resolve(api.list())
      .then((list) => {
        if (live)
          setLibrary(
            (list || [])
              .filter((s) => !(s.problems || []).length)
              .map((s) => s.name),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const apply = (key) => {
    const fill = templateFill(key, {
      skills: library,
      servers: availableServers || [],
    });
    // A name the user typed stays (John, 2026-12-15: picking Docs renamed
    // his bot); the template's name fills only an empty one, or one that's
    // still the last template's.
    const last = templateOf(newBot.template);
    const typed = String(name || "").trim();
    if (!typed || (last && typed === last.name.trim())) setName(fill.name);
    setInstructions(fill.soul);
    skillsState.setSkills(fill.skills);
    skillsState.setAlways([]);
    setSelectedServers(fill.servers);
    setBuiltinTools(fill.builtinTools);
    setAllowedCommands(fill.commands.join("\n"));
    newBot.setTemplate(key, fill.missing);
    // The chosen card stays in view (DASH-288 review).
    setTimeout(() => {
      const el =
        gridRef.current &&
        gridRef.current.querySelector('[aria-current="true"]');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }, 0);
  };
  const pick = (key) => {
    const next = key === newBot.template ? null : key;
    // Only a SOUL.md the user changed is asked about: the name stays.
    const last = templateOf(newBot.template);
    if (
      editedSinceTemplate(
        newBot.template,
        last ? last.name : "",
        instructions,
      ) &&
      String(instructions || "").trim() !== ""
    )
      setAsking(next);
    else apply(next);
  };
  const asked = asking === undefined ? null : templateOf(asking);
  const missing = newBot.missing || [];
  return (
    // The New bot board (DASH-337, the screen map's NewBot): "Start from",
    // three cards between Name and SOUL.md.
    <Field label="Start from" testId="bot-templates">
      <div className="grid grid-cols-3 gap-3" ref={gridRef}>
        {ORDER.map((k) => BOT_TEMPLATES.find((x) => x.key === k))
          .filter(Boolean)
          .map((tpl) => (
            // The board's card: an outline Card with a ListRow in it.
            <Card key={tpl.key} variant="outline" padding="p-0">
              <ListRow
                testId={`selectable-card-${tpl.label}`}
                title={tpl.label}
                meta={tpl.line}
                selected={newBot.template === tpl.key}
                onClick={() => pick(tpl.key)}
              />
            </Card>
          ))}
      </div>
      {missing.length ? (
        <span className={`text-sm ${t.muted}`} data-testid="template-missing">
          {`Not in your Dash, so left out: ${missing.join(", ")}.`}
        </span>
      ) : null}
      {asking !== undefined ? (
        <ConfirmationModal
          isOpen
          setIsOpen={() => setAsking(undefined)}
          title={
            newBot.copy && !newBot.template
              ? "Replace the copied text?"
              : "Replace what you wrote?"
          }
          message={
            asked
              ? `${asked.label} replaces the SOUL.md with its own. The name you gave it stays.`
              : "A blank bot clears the SOUL.md. The name you gave it stays."
          }
          confirmLabel="Replace"
          onConfirm={() => {
            const key = asking;
            setAsking(undefined);
            apply(key);
          }}
          onCancel={() => setAsking(undefined)}
        />
      ) : null}
    </Field>
  );
}

// What a SOUL.md shouldn't name (the Bot settings board, DASH-313): those
// come from the dashboard and the task, so the bot stays reusable.
const SOUL_NAMES = [
  ["a ticket key", /\b[A-Z][A-Z0-9]{1,9}-\d+\b/],
  ["a folder", /(^|[\s(`'"])(~\/|\/Users\/|\/home\/|[A-Za-z]:\\)[^\s`'")]*/],
  [
    "a repo",
    /\b(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+|\b[\w-]+\/[\w.-]+\.git\b/,
  ],
];

/**
 * The lines of a SOUL.md that name a ticket, folder or repo: [{ line, what,
 * text }] (line from 1). Pure.
 */
export function soulNames(text) {
  const out = [];
  String(text || "")
    .split("\n")
    .forEach((raw, i) => {
      const hit = SOUL_NAMES.find(([, re]) => re.test(raw));
      if (hit) out.push({ line: i + 1, what: hit[0], text: raw.trim() });
    });
  return out;
}

/** The note under a SOUL.md: looks general, or which lines name what. */
export function soulNote(text) {
  const hits = soulNames(text);
  if (!hits.length)
    return "Looks general. Dash warns you here if this names a repo, folder or ticket key: those belong in the task or its dashboard.";
  const list = hits
    .slice(0, 3)
    .map((h) => `line ${h.line} names ${h.what}`)
    .join(", ");
  return `Not general: ${list}${hits.length > 3 ? ", and more" : ""}. Repos, folders and tickets belong in the task or its dashboard, so this bot works anywhere.`;
}

/**
 * SOUL.md: its name and its instructions (a lead's or a Dash team role's
 * own, added after the built-in ones), and a test run of the form as it
 * stands.
 */
export const SoulPage = ({ form }) => {
  const t = useDashTokens();
  const {
    bot,
    name,
    setName,
    instructions,
    setInstructions,
    hasBuiltin,
    isTeamRole,
    program,
    botTest,
    testPrompt,
    setTestPrompt,
    handleTest,
    canTest,
    testRef,
    schedulePrompt,
    isCreating,
    newBot,
  } = form;
  const soul = (
    <TextArea
      ariaLabel={hasBuiltin ? "Your instructions" : "SOUL.md"}
      value={instructions}
      onChange={setInstructions}
      placeholder={
        hasBuiltin
          ? "Add duties, preferences or tone. Built-in instructions always apply."
          : newBot
            ? "Who is this bot and how does it work?"
            : "Who this bot is and how it works."
      }
      // Add bot: four rows that grow (the story and mockup), so the first
      // step fits; Bot settings: the mockup's fixed box (DASH-287 review).
      rows={hasBuiltin ? 5 : newBot ? 8 : 10}
      autoGrow={!!newBot}
      inputClassName="font-mono text-sm"
      style={hasBuiltin ? LEAD_BOX : newBot ? NEW_SOUL_BOX : SOUL_BOX}
      data-testid="bot-instructions"
    />
  );
  // Bot settings: the board's SOUL.md box comes first; its name (kept: the
  // board has no spot for renaming) and the always-on rules under it.
  const nameFirst = !!newBot || hasBuiltin || program;
  const nameField = (
    <Field label="Name" hint={null} hintBelow>
      <InputText
        autoFocus={!!newBot}
        value={name}
        onChange={setName}
        placeholder={newBot ? "e.g. Docs" : "e.g. PR Digest"}
        ariaLabel="Name"
        height={newBot ? "h-10" : "h-9"}
        inputClassName={newBot ? "text-[14px]" : "text-sm"}
      />
    </Field>
  );
  return (
    <>
      {nameFirst ? nameField : null}
      {hasBuiltin ? (
        <>
          <BuiltinInstructions
            botId={bot && bot.id}
            kind={isTeamRole ? "role" : "lead"}
          />
          <Field
            label="Your instructions"
            hint={
              isTeamRole
                ? "Added after the built-in ones: duties, preferences or tone. The built-in ones decide what this role can do and the format of its answers, which Dash reads."
                : "Added after the built-in ones: duties, preferences or tone. The built-in ones decide what this bot can do."
            }
          >
            {soul}
          </Field>
        </>
      ) : program ? (
        <AlertBanner quiet showIcon={false} animate={false} variant="info">
          {`${name.trim() || "This bot"} runs a program, not an AI: choose it on the Model page.`}
        </AlertBanner>
      ) : (
        <>
          {/* Add bot: the templates first, then what they fill in. */}
          {newBot ? <TemplatePicker form={form} /> : null}
          {newBot ? <Field label="SOUL.md">{soul}</Field> : soul}
          {/* The board's note under it: general, or what it names. */}
          {newBot ? null : (
            <div data-testid="soul-note">
              <AlertBanner
                quiet
                showIcon={false}
                animate={false}
                variant={soulNames(instructions).length ? "warning" : "info"}
              >
                {soulNote(instructions)}
              </AlertBanner>
            </div>
          )}
          {nameFirst ? null : nameField}
          {/* Add bot leaves the always-on rules to Bot settings, so its
              first step fits (DASH-288 review). */}
          {newBot ? null : (
            <BuiltinInstructions botId={(bot && bot.id) || null} kind="bot" />
          )}
        </>
      )}
      {/* Add bot tests from its footer (DASH-288 review); its answer shows
          here once a test has run. Bot settings has no Test it (the board;
          no "try it" panels on settings pages): its jobs are the proof. */}
      {newBot ? (
        botTest.phase !== "idle" ? (
          <Field label="Its test" testId="bot-test">
            <div ref={testRef} className={t.text}>
              <TestResult
                test={botTest}
                botName={name.trim()}
                isCreating={isCreating}
                onStop={botTest.stop}
                onTestAgain={handleTest}
              />
            </div>
          </Field>
        ) : null
      ) : hasBuiltin || !isCreating ? null : (
        <Field
          label="Test it"
          hint="Runs it once as the form stands, before you save. Nothing it changes is kept."
          testId="bot-test"
        >
          <div className="flex items-center gap-2">
            <InputText
              className="flex-1"
              height="h-9"
              inputClassName="text-sm"
              ariaLabel="Test it with"
              value={testPrompt}
              onChange={setTestPrompt}
              placeholder={
                schedulePrompt.trim()
                  ? `What it's asked on its schedule: ${schedulePrompt.trim()}`
                  : "What to ask it (optional)"
              }
            />
            <Button2
              size="sm"
              title={
                botTest.phase === "testing"
                  ? "Testing…"
                  : botTest.phase === "idle"
                    ? "Test"
                    : "Test again"
              }
              disabled={!canTest}
              onClick={handleTest}
            />
          </div>
          {botTest.phase !== "idle" ? (
            <div ref={testRef} className={t.text}>
              <TestResult
                test={botTest}
                botName={name.trim()}
                isCreating={isCreating}
                onStop={botTest.stop}
                onTestAgain={handleTest}
              />
            </div>
          ) : null}
        </Field>
      )}
    </>
  );
};

export default SoulPage;
