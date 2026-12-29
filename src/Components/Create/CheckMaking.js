import React, { useEffect, useState } from "react";
import {
  Button,
  Button2,
  Card,
  InputText,
  ListRow,
  SearchInput,
  SegmentedControl,
  SelectInput,
  TextArea,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { CreateScreen, CreateWays } from "./CreateScreens";
import { CheckDescribe } from "./CheckDescribe";
import { CheckKindEditor, checkOfKind } from "../Flows/CheckKindEditor";
import {
  ForPill,
  KindLine,
  checkLibraryApi,
  useCheckLibrary,
} from "../Checks/CheckParts";
import { CHECK_KIND, copyOf } from "../Checks/checkLibraryView";
import { CHECK_WAYS } from "./createModel";
import { shownBots } from "../Bots/teamUtils";

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

const NAME_HELP = 'What the step shows, e.g. "Tests pass".';

/** A labelled field, as the checks editor's. */
const Field = ({ label, help = null, children }) => {
  const { muted, strong } = useConfigTokens();
  return (
    <div className="flex flex-col gap-1.5">
      <span className={`text-sm font-medium ${strong}`}>{label}</span>
      {children}
      {help ? <span className={`text-xs ${muted}`}>{help}</span> : null}
    </div>
  );
};

/** One way's screen: ← Back, its title, For:, "Describe it instead". */
const WayScreen = ({
  title,
  intro,
  forText,
  onBack,
  onDescribe,
  footer,
  testId,
  children,
}) => {
  const { muted } = useConfigTokens();
  return (
    <CreateScreen
      title={title}
      onBack={onBack}
      onAskAi={onDescribe}
      askAiTitle="Describe it instead"
      goesOn={<ForPill text={forText} />}
      footer={footer}
      testId={testId}
    >
      <span className={`text-sm ${muted}`}>{intro}</span>
      {children}
    </CreateScreen>
  );
};

const SaveButton = ({ disabled, saving, onClick }) => (
  <Button
    size="sm"
    title={saving ? "Saving…" : "Save check"}
    disabled={disabled || saving}
    onClick={onClick}
  />
);

/** Run a command (mark 98): Name and the checks editor's command fields. */
const CommandWay = ({ common, save, saving }) => {
  const [name, setName] = useState("Tests pass");
  const [check, setCheck] = useState({
    kind: "command",
    command: "npm test",
    timeoutSec: 600,
    passWhen: { type: "exit0" },
  });
  return (
    <WayScreen
      {...common}
      title="Run a command"
      intro="Run a command you already have. Its output is kept as proof; force push and publish stay blocked. It runs without AI."
      testId="check-way-command"
      footer={
        <SaveButton
          saving={saving}
          disabled={!name.trim() || !String(check.command || "").trim()}
          onClick={() =>
            save({
              name: name.trim(),
              what: `${check.command} passes.`,
              kind: "command",
              check,
              made: "You set it up in Create.",
            })
          }
        />
      }
    >
      <Field label="Name" help={NAME_HELP}>
        <InputText ariaLabel="Name" value={name} onChange={setName} />
      </Field>
      <CheckKindEditor
        check={check}
        onPatch={(p) => setCheck((c) => ({ ...c, ...p }))}
        runsIn="The job's workspace (the bot's first folder)"
        name={name}
      />
    </WayScreen>
  );
};

/** A bot's verdict (mark 98): which bot judges and what it judges. */
const BotWay = ({ common, save, saving, notBotId = null }) => {
  const [bots, setBots] = useState([]);
  const [name, setName] = useState("Reply sounds polite");
  const [botId, setBotId] = useState("");
  const [judge, setJudge] = useState("");
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.list) return;
    Promise.resolve(b.list())
      .then((l) => {
        const list = shownBots(l).filter(
          (x) =>
            x &&
            x.id !== notBotId &&
            x.role !== "lead" &&
            x.system !== "dash-team",
        );
        setBots(list);
        if (list[0]) setBotId((v) => v || list[0].id);
      })
      .catch(() => {});
  }, [notBotId]);
  return (
    <WayScreen
      {...common}
      title="A bot's verdict"
      intro="A bot reads the work every time and says pass or fail, with what to fix. When it isn't sure, it asks you. It costs AI on every job."
      testId="check-way-bot"
      footer={
        <SaveButton
          saving={saving}
          disabled={!name.trim() || !judge.trim() || !botId}
          onClick={() =>
            save({
              name: name.trim(),
              what: judge.trim(),
              kind: "bot",
              check: { botId, judge: judge.trim() },
              made: "You set it up in Create.",
            })
          }
        />
      }
    >
      <Field label="Name" help={NAME_HELP}>
        <InputText ariaLabel="Name" value={name} onChange={setName} />
      </Field>
      <Field
        label="Which bot judges"
        help="Any of your bots, never the bot whose work it checks. A step can pick another."
      >
        <SelectInput
          ariaLabel="Which bot judges"
          value={botId}
          onChange={setBotId}
          options={bots.map((b) => ({ value: b.id, label: b.name || b.id }))}
          placeholder={bots.length ? undefined : "No bots yet"}
        />
      </Field>
      <Field label="What it judges" help="Told to the bot with the work.">
        <TextArea
          ariaLabel="What it judges"
          rows={4}
          value={judge}
          onChange={setJudge}
          placeholder="Does the reply sound polite and answer the customer's question? Fail it if it's curt or misses the question."
        />
      </Field>
      <KindLine check={{ kind: "bot", cost: "AI · ~$0.05 a run" }} />
    </WayScreen>
  );
};

const WRITE_KINDS = [
  { value: "rules", label: "Rules" },
  { value: "script", label: "Script" },
  { value: "tool", label: "Tool call" },
];

/** Write it yourself (mark 98): Rules, Script or Tool call, the checks editor. */
// Rules start ticked as the board draws them: has a value, and a length.
const START_RULES = [
  { type: "required", field: "input.answer", on: true },
  // Is one of (DASH-350): the board's "equals one of S, M, L".
  { type: "equals", field: "input.answer", values: ["S", "M", "L"], on: true },
  { type: "words", field: "input.answer", min: 0, max: 200, on: false },
];

const WriteWay = ({ common, save, saving }) => {
  const [name, setName] = useState("Ticket has a size");
  const [what, setWhat] = useState(
    "The ticket Triage hands on has a size: S, M or L.",
  );
  const [check, setCheck] = useState(() => ({
    kind: "rules",
    rules: START_RULES.map((r) => ({ ...r })),
  }));
  return (
    <WayScreen
      {...common}
      title="Write it yourself"
      intro="Pick its kind and fill it in. Each runs without AI: rules pass or fail on their own, a script is a short function, and a tool call asks a connection a read-only question."
      testId="check-way-write"
      footer={
        <SaveButton
          saving={saving}
          disabled={!name.trim()}
          onClick={() =>
            save({
              name: name.trim(),
              what: what.trim(),
              kind: check.kind,
              check,
              made: "You wrote it in Create.",
            })
          }
        />
      }
    >
      <Field label="Name" help={NAME_HELP}>
        <InputText
          ariaLabel="Name"
          value={name}
          onChange={setName}
          placeholder="Ticket has a size"
        />
      </Field>
      <Field
        label="What it checks"
        help="In plain words; Settings and the step show it."
      >
        <TextArea
          ariaLabel="What it checks"
          rows={2}
          value={what}
          onChange={setWhat}
        />
      </Field>
      <Field label="Kind">
        <SegmentedControl
          ariaLabel="Kind"
          size="sm"
          value={check.kind}
          onChange={(k) => setCheck(checkOfKind(k, []))}
          options={WRITE_KINDS}
        />
      </Field>
      <CheckKindEditor
        check={check}
        onPatch={(p) => setCheck((c) => ({ ...c, ...p }))}
        name={name}
      />
    </WayScreen>
  );
};

/** A check from the registry (mark 98): check packages, Install. */
const RegistryWay = ({ common, onInstalled }) => {
  const { muted } = useConfigTokens();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const b = botsApi();
    if (!b || !b.searchCheckPackages) {
      setRows([]);
      return undefined;
    }
    let gone = false;
    const t = setTimeout(() => {
      Promise.resolve(b.searchCheckPackages({ query }))
        .then((r) => {
          if (!gone) setRows(Array.isArray(r) ? r : []);
        })
        .catch(() => !gone && setRows([]));
    }, 250);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [query]);
  const install = async (p) => {
    const b = botsApi();
    if (!b || !b.installCheckPackage) return;
    setBusy(p.ref);
    setError(null);
    try {
      const r = (await b.installCheckPackage(p.ref, p.version || null)) || {};
      if (r.error) setError(r.error);
      else onInstalled(p);
    } finally {
      setBusy(null);
    }
  };
  return (
    <WayScreen
      {...common}
      title="A check from the registry"
      intro="A package brings ready-made checks that run without AI. They show under From packages; fill in their inputs on each step."
      testId="check-way-registry"
      footer={null}
    >
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search check packages"
        ariaLabel="Search check packages"
      />
      {error ? (
        <span className={`text-sm ${muted}`} role="alert">
          {error}
        </span>
      ) : null}
      <Card variant="outline" padding="p-2">
        {rows === null ? (
          <span className={`text-sm ${muted}`}>Looking…</span>
        ) : rows.length ? (
          rows.map((p) => (
            <ListRow
              key={p.ref}
              title={<span className="font-mono">{p.ref}</span>}
              meta={[
                p.description,
                p.version ? `v${p.version}` : null,
                p.author ? `by ${p.author}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              control={
                <Button2
                  size="sm"
                  title={
                    p.installed
                      ? "Installed"
                      : busy === p.ref
                        ? "Installing…"
                        : "Install"
                  }
                  ariaLabel={`Install ${p.ref}`}
                  disabled={p.installed || !!busy}
                  onClick={() => install(p)}
                />
              }
            />
          ))
        ) : (
          <span className={`text-sm ${muted}`}>No check packages match.</span>
        )}
      </Card>
    </WayScreen>
  );
};

/** Copy one you have (mark 98): the copy is its own check. */
const CopyWay = ({ common, save, saving }) => {
  const { muted } = useConfigTokens();
  const { checks, loaded } = useCheckLibrary();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const mine = checks
    .filter((x) => x.source === "yours")
    .filter((x) => !q || x.name.toLowerCase().includes(q));
  return (
    <WayScreen
      {...common}
      title="Copy one you have"
      intro="The copy is its own check under Your checks: changing one never changes the other."
      testId="check-way-copy"
      footer={null}
    >
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Search your checks"
        ariaLabel="Search your checks"
      />
      <Card variant="outline" padding="p-2">
        {mine.length ? (
          mine.map((x) => (
            <ListRow
              key={x.id}
              title={x.name}
              meta={`${x.what || ""} · ${CHECK_KIND[x.kind] || x.kind}`}
              control={
                <Button2
                  size="sm"
                  title="Copy"
                  ariaLabel={`Copy ${x.name}`}
                  disabled={saving}
                  onClick={() => save(copyOf(x))}
                />
              }
            />
          ))
        ) : (
          <span className={`text-sm ${muted}`}>
            {loaded ? "None of yours yet." : "Looking…"}
          </span>
        )}
      </Card>
    </WayScreen>
  );
};

/**
 * CheckMaking — Create › Making a check (lead-workspace CRW-012; screen
 * map marks 93, 94, 98): its ways (Describe it first, then Run a command,
 * A bot's verdict, Write it yourself, a check from the registry, Copy one
 * you have), then the way's screen. Every way ends in Save check, which
 * saves it to Your checks (mainApi.checkLibrary.save); `onSaved` hears it.
 *
 * @param {string|null} way       the way open (null: the ways)
 * @param {(way) => void} onWay
 * @param {() => void} onBack     the kinds
 * @param {object} making         the door's: { from, step?, change? }
 * @param {string|null} forText   "For: …"
 * @param {(check) => void} onSaved
 * @param {(pkg) => void} onInstalled
 */
export const CheckMaking = ({
  way = null,
  onWay,
  onBack,
  making = {},
  forText = null,
  onSaved,
  onInstalled,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const { muted } = useConfigTokens();
  const toWays = () => {
    setError(null);
    onWay(null);
  };
  const save = async (check) => {
    const api = checkLibraryApi();
    if (!api || saving) return;
    setSaving(true);
    setError(null);
    try {
      const r = (await api.save(check)) || {};
      if (r.error || !r.check) {
        setError(r.error || "It couldn't be saved.");
        return;
      }
      onSaved(r.check);
    } finally {
      setSaving(false);
    }
  };
  const common = {
    forText,
    onBack: toWays,
    onDescribe: () => onWay("describe"),
  };
  const errorLine = error ? (
    <div className="px-6 pb-2">
      <span className={`text-sm ${muted}`} role="alert">
        {error}
      </span>
    </div>
  ) : null;

  if (way === "describe") {
    return (
      <>
        <CheckDescribe
          forText={forText}
          changing={making.change || null}
          onBack={making.change && making.way === "describe" ? onBack : toWays}
          onSave={save}
          saveNote={
            making.step
              ? "Saved to Settings › Workflow checks and put on the step."
              : "Saved to Settings › Workflow checks."
          }
        />
        {errorLine}
      </>
    );
  }
  let body = null;
  if (way === "command")
    body = <CommandWay common={common} save={save} saving={saving} />;
  else if (way === "bot")
    body = (
      <BotWay
        common={common}
        save={save}
        saving={saving}
        notBotId={(making.step && making.step.botId) || null}
      />
    );
  else if (way === "write")
    body = <WriteWay common={common} save={save} saving={saving} />;
  else if (way === "registry")
    body = <RegistryWay common={common} onInstalled={onInstalled} />;
  else if (way === "copy")
    body = <CopyWay common={common} save={save} saving={saving} />;
  if (body) {
    return (
      <>
        {body}
        {errorLine}
      </>
    );
  }
  return (
    <CreateWays
      ways={CHECK_WAYS}
      goesOn={<ForPill text={forText} />}
      onBack={onBack}
      onPick={(w) => onWay(w === "ai" ? "describe" : w)}
    />
  );
};

export default CheckMaking;
