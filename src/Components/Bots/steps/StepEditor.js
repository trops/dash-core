import React, { useState } from "react";
import {
  Button2,
  Button3,
  Caption,
  Card,
  FontAwesomeIcon,
  InputText,
  SelectInput,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { SELECT_ROOM } from "../SettingsPages/parts";
import {
  JOB_VALUES,
  actionOf,
  blanksOf,
  changeStep,
  codeOnly,
  commas,
  extraArgs,
  hiddenPicks,
  kindOf,
  moveStep,
  pathWords,
  pathsIn,
  pickBlank,
  plain,
  removeStep,
  setOptions,
  sourceOf,
  stepProblem,
  titleOf,
  typed,
  valueAt,
  withValue,
} from "./stepModel";

export const LINE = { borderTop: "1px solid var(--hairline)" };
const LABEL = { width: 118 };
const SHOWN = 5;

export const Icon = ({ n, className = "h-4 w-4" }) => (
  <FontAwesomeIcon icon={n} className={className} />
);

/** A select that fills its space, or `width` wide. */
export const Pick = ({
  width = null,
  label,
  value,
  options,
  onChange,
  ...rest
}) => (
  <div style={width ? { width } : { flex: 1, minWidth: 0 }}>
    <SelectInput
      padding={SELECT_ROOM}
      ariaLabel={label}
      value={value}
      options={options}
      onChange={onChange}
      {...rest}
    />
  </div>
);

/** A step's card head: its number, what it does and what kind it is. */
export const StepHead = ({
  n,
  icon,
  title,
  sub,
  right = null,
  open,
  onToggle = null,
}) => {
  const { strong, muted } = useConfigTokens();
  const body = (
    <>
      <span className={`text-sm w-4 shrink-0 ${strong}`}>{n}.</span>
      <Icon n={icon} className={`h-4 w-4 shrink-0 ${muted}`} />
      <span className="flex flex-col flex-1 min-w-0 text-left">
        <span className={`text-sm font-semibold ${strong}`}>{title}</span>
        <Caption>{sub}</Caption>
      </span>
    </>
  );
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      {onToggle ? (
        <button
          type="button"
          className="flex flex-1 min-w-0 items-center gap-3"
          aria-expanded={!!open}
          aria-label={`Step ${n}: ${typeof title === "string" ? title : ""}`}
          onClick={onToggle}
        >
          {body}
          {right}
          <Icon
            n={open ? "chevron-down" : "chevron-right"}
            className={`h-3 w-3 shrink-0 ${muted}`}
          />
        </button>
      ) : (
        <>
          {body}
          {right}
        </>
      )}
    </div>
  );
};

/** One line of an open step: its label, then what fills it. */
const BlankRow = ({ label, optional = false, title = null, children }) => {
  const { strong, muted } = useConfigTokens();
  return (
    <div className="flex items-center gap-3 px-4 py-2" style={LINE}>
      <span
        className={`text-sm shrink-0 break-words ${strong}`}
        style={LABEL}
        title={title || undefined}
      >
        {label}
        {optional ? (
          <span className={`text-xs ${muted}`}> · optional</span>
        ) : null}
      </span>
      {children}
    </div>
  );
};

/** Text kept as it's typed; `onChange` hears what it means. */
const Typed = ({ label, text, placeholder, onChange }) => {
  const [draft, setDraft] = useState(null);
  return (
    <div style={{ flex: 1, minWidth: 0 }} onBlur={() => setDraft(null)}>
      <InputText
        ariaLabel={label}
        className="text-sm"
        placeholder={placeholder}
        value={draft === null ? text : draft}
        onChange={(v) => {
          setDraft(v);
          onChange(v);
        }}
      />
    </div>
  );
};

/** What fills a blank, by where it comes from. */
function BlankValue({ blank, now, job, actions, settings, found, set, onJob }) {
  const { muted } = useConfigTokens();
  const { label } = blank;
  if (now.from === "code") {
    return (
      <span
        className={`flex-1 min-w-0 truncate text-xs font-mono ${muted}`}
        title={JSON.stringify(now.value)}
      >
        {typeof now.value === "string" ? now.value : JSON.stringify(now.value)}
        <span className="font-sans"> · Edit as code</span>
      </span>
    );
  }
  if (now.from === "type") {
    const options =
      blank.type === "boolean"
        ? [
            { value: "true", label: "Yes" },
            { value: "false", label: "No" },
          ]
        : blank.options &&
          blank.options.map((o) => ({
            value: String(o),
            label: typeof o === "string" ? plainOption(o) : String(o),
          }));
    if (options) {
      return (
        <Pick
          label={label}
          placeholder="Pick one"
          value={now.text}
          options={options}
          onChange={(v) =>
            set(
              blank.options
                ? blank.options.find((o) => String(o) === v)
                : typed(v, blank),
            )
          }
        />
      );
    }
    return (
      <Typed
        label={label}
        text={now.text}
        placeholder={
          blank.date
            ? "e.g. tomorrow, in 7 days, or a date"
            : blank.many
              ? "With commas between"
              : blank.what.slice(0, 80)
        }
        onChange={(t) => set(typed(t, blank))}
      />
    );
  }
  if (now.from === "pick") {
    const p = (job.params || []).find((x) => x.key === now.key);
    return (
      <Typed
        label={`${label} choices`}
        text={((p && p.options) || []).join(", ")}
        placeholder="The choices, e.g. Work, Personal"
        onChange={(t) => onJob(setOptions(job, now.key, commas(t)))}
      />
    );
  }
  let options = [];
  if (now.from === "job") options = JOB_VALUES;
  else if (now.from === "team") {
    options = settings.map((s) => ({ value: `{${s.name}}`, label: s.label }));
  } else {
    const name = now.from.slice(5);
    const step = job.steps.find((s) => s.name === name);
    const action = step && actionOf(step, actions);
    options = [
      [],
      ...pathsIn(action && action.gives, found && found[name]),
    ].map((p) => ({
      value: `{${["setup", name, ...p].join(".")}}`,
      label: pathWords(p),
    }));
  }
  if (now.value && !options.some((o) => o.value === now.value)) {
    const path = String(now.value).slice(1, -1).split(".");
    options = [
      ...options,
      {
        value: now.value,
        label:
          now.from.startsWith("step:") && now.path
            ? pathWords(now.path)
            : path[0] === "before"
              ? `What was handed on: ${plain(path.slice(1).join(" "))}`
              : plain(path.join(" ")),
      },
    ];
  }
  return (
    <Pick
      label={label}
      placeholder={
        now.from === "team" && !options.length
          ? "This team has no settings yet"
          : "Pick one"
      }
      value={now.value || ""}
      options={options}
      onChange={set}
      disabled={!options.length}
    />
  );
}

/** A choice as its service names it; ALL_CAPS and snake_case in words. */
const plainOption = (o) =>
  /^[A-Z0-9_]+$/.test(o) || o.includes("_") ? plain(o) : o;

/** One blank: its label, where its value comes from, and the value. */
function Blank(props) {
  const { blank, job, i, onJob } = props;
  const step = job.steps[i];
  const value = valueAt(step.args, blank.path);
  const before = job.steps.slice(0, i);
  // A source just picked, before it has a value ("From the job", nothing yet).
  const [asked, setAsked] = useState(null);
  const real = sourceOf(value, blank, { before });
  const now =
    asked && value === undefined ? { from: asked, value: "", text: "" } : real;
  const set = (v) =>
    onJob(
      changeStep(job, i, {
        ...step,
        args: withValue(step.args, blank.path, v),
      }),
    );
  const from = [
    { value: "type", label: "Type it" },
    { value: "job", label: "From the job" },
    ...before.map((s, at) => ({
      value: `step:${s.name}`,
      label: `From step ${at + 1}`,
    })),
    { value: "team", label: "Team settings" },
    { value: "pick", label: "Chosen in the workflow" },
    ...(now.from === "code" ? [{ value: "code", label: "Its code" }] : []),
  ];
  const pickFrom = (v) => {
    if (v === now.from || v === "code") return;
    setAsked(v);
    if (v === "pick") onJob(pickBlank(job, i, blank));
    else if (v.startsWith("step:")) set(`{setup.${v.slice(5)}}`);
    else set(undefined);
  };
  return (
    <BlankRow label={blank.label} optional={!blank.need} title={blank.what}>
      <Pick
        width={190}
        label={`${blank.label} comes from`}
        value={now.from}
        options={from}
        onChange={pickFrom}
      />
      <BlankValue {...props} now={now} set={set} />
    </BlankRow>
  );
}

/** A command's blanks: the command, and the folder it runs in. */
function CommandBlanks({ job, i, onJob }) {
  const step = job.steps[i];
  const put = (patch) => onJob(changeStep(job, i, { ...step, ...patch }));
  const where = !step.in
    ? "own"
    : step.in === "{workspace.dir}"
      ? "job"
      : "type";
  const [typing, setTyping] = useState(false);
  const now = typing ? "type" : where;
  return (
    <>
      <BlankRow label="Command">
        <Typed
          label="Command"
          text={step.run}
          placeholder="One you already have, like npm test"
          onChange={(run) => put({ run })}
        />
      </BlankRow>
      <BlankRow label="Runs in">
        <Pick
          width={190}
          label="Runs in"
          value={now === "own" ? "job" : now}
          options={[
            { value: "job", label: "The job's folder" },
            { value: "type", label: "Type it" },
          ]}
          onChange={(v) => {
            setTyping(v === "type");
            put({ in: v === "job" ? "{workspace.dir}" : "" });
          }}
        />
        {now === "type" ? (
          <Typed
            label="Folder"
            text={step.in || ""}
            placeholder="A folder, e.g. ~/projects/site"
            onChange={(folder) => put({ in: folder })}
          />
        ) : (
          <span className="flex-1" />
        )}
      </BlankRow>
    </>
  );
}

/** An open step: its blanks, what a failure does, its place, its removal. */
function StepBody(props) {
  const { job, i, actions, onJob, onRemoved } = props;
  const { muted } = useConfigTokens();
  const [more, setMore] = useState(false);
  const step = job.steps[i];
  const action = actionOf(step, actions);
  const kind = kindOf(step, action);
  const put = (key, value) => {
    const { [key]: _was, ...rest } = step;
    onJob(changeStep(job, i, value ? { ...rest, [key]: value } : rest));
  };
  const blanks = action ? blanksOf(action.inputs) : [];
  const has = (b) => valueAt(step.args, b.path) !== undefined;
  const needed = blanks.filter((b) => b.need);
  // What's needed and what's filled; past a few, what's filled waits below.
  const [first] = useState(() => {
    const show = [...needed, ...blanks.filter((b) => !b.need && has(b))];
    return new Set(
      show
        .filter((b, at) => at < SHOWN || (b.need && !has(b)))
        .map((b) => b.key),
    );
  });
  const shown = blanks.filter((b) => more || first.has(b.key));
  const rest = blanks.filter((b) => !shown.includes(b));
  const extra = extraArgs(step.args, blanks);
  const code = [...codeOnly(step), ...(action || step.run ? extra : [])];
  const names = rest.map((b) => b.label);
  return (
    <div data-testid={`step-${i + 1}-body`}>
      {step.run !== undefined ? <CommandBlanks {...props} /> : null}
      {shown.map((b) => (
        <Blank key={b.key} {...props} blank={b} />
      ))}
      {!action && step.tool ? (
        <div className="px-4 py-2" style={LINE}>
          <Caption>
            {props.loading
              ? "Looking at what it can do…"
              : "Its connection isn't answering, so its blanks can't be shown. They're kept as they are; Edit as code shows them."}
          </Caption>
        </div>
      ) : null}
      {rest.length ? (
        <div className="px-4 py-2" style={LINE}>
          <Button3
            size="sm"
            title={`${rest.length} more ${
              rest.every(has) ? "filled in" : "you can fill in"
            }: ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}`}
            onClick={() => setMore(true)}
          />
        </div>
      ) : null}
      {code.length ? (
        <div className={`px-4 py-2 text-xs ${muted}`} style={LINE}>
          {`Also set in its code: ${code.map(plain).join(", ")}. Edit as code shows it.`}
        </div>
      ) : null}
      {kind.key === "changes" || kind.key === "command" ? (
        <BlankRow label="Already there?">
          <Pick
            width={190}
            label="Already there?"
            value={step.ifExists || ""}
            options={[
              { value: "", label: "It fails" },
              { value: "reuse", label: "Use that one" },
            ]}
            onChange={(v) => put("ifExists", v)}
          />
        </BlankRow>
      ) : null}
      <BlankRow label="If it fails">
        <Pick
          width={190}
          label="If it fails"
          value={step.ifFails || ""}
          options={[
            { value: "", label: "Stop the job" },
            { value: "continue", label: "Carry on" },
          ]}
          // One that names the job's item or ends the job can't be skipped.
          disabled={!!(step.sets || step.each || step.ifEmpty)}
          onChange={(v) => put("ifFails", v)}
        />
        <span className="flex-1" />
        <Button3
          size="sm"
          title={<Icon n="arrow-up" className="h-3 w-3" />}
          ariaLabel="Move up"
          disabled={i === 0}
          onClick={() => onJob(moveStep(job, i, -1))}
        />
        <Button3
          size="sm"
          title={<Icon n="arrow-down" className="h-3 w-3" />}
          ariaLabel="Move down"
          disabled={i === job.steps.length - 1}
          onClick={() => onJob(moveStep(job, i, 1))}
        />
        <Button3
          size="sm"
          danger="text"
          title="Remove step"
          onClick={() => {
            onRemoved();
            onJob(removeStep(job, i));
          }}
        />
      </BlankRow>
    </div>
  );
}

/** Fields in rows: a label, then what fills it. */
export const Fields = ({ children }) => (
  <div
    className="grid gap-x-4 gap-y-3 text-sm"
    style={{
      gridTemplateColumns: "120px minmax(0,1fr)",
      alignItems: "start",
    }}
  >
    {children}
  </div>
);
export const Field = ({ label, children }) => {
  const { muted } = useConfigTokens();
  return (
    <>
      <span className={`text-xs ${muted}`} style={{ paddingTop: 9 }}>
        {label}
      </span>
      <div style={{ minWidth: 0 }}>{children}</div>
    </>
  );
};

/** The choices no blank shows (one inside a text or a command). */
export const OtherChoices = ({ job, onJob }) =>
  hiddenPicks(job).map((p) => (
    <Field key={p.key} label={`${p.label || p.key} choices`}>
      <Typed
        label={`${p.label || p.key} choices`}
        text={(p.options || []).join(", ")}
        placeholder="The choices, e.g. Work, Personal"
        onChange={(t) => onJob(setOptions(job, p.key, commas(t)))}
      />
    </Field>
  ));

/** What a step's card says under its title. */
function subOf(step, kind, action) {
  if (kind.key === "command") {
    return step.run ? `${kind.words} · ${step.run}` : kind.words;
  }
  return action && action.title !== titleOf(step, action)
    ? `${kind.words} · ${action.title}`
    : kind.words;
}

/**
 * StepEditor — a job's fixed steps, without code (bot-teams TEAM-018 AC39):
 * a card each, one open at a time with its blanks, then + Add a step.
 *
 * @param {object} job       { params?, steps }
 * @param {(job) => void} onJob
 * @param {object} actions   { [connection]: actions } (useActions)
 * @param {boolean} loading  they're still being looked up
 * @param {object[]} settings  the team's settings (teamSettings)
 * @param {object} found     { [step name]: what it found } in the last test
 * @param {string|null} open the open step's name
 */
export const StepEditor = ({
  job,
  onJob,
  actions = {},
  loading = false,
  settings = [],
  found = null,
  open,
  onOpen,
  onAdd,
}) => {
  const status = useStatusTokens();
  return (
    <>
      {job.steps.map((step, i) => {
        const action = actionOf(step, actions);
        const kind = kindOf(step, action);
        const on = open === step.name;
        const wrong = stepProblem(job, i, actions);
        return (
          <Card
            key={step.name || i}
            variant="outline"
            padding="p-0"
            testId={`step-${i + 1}`}
          >
            <StepHead
              n={i + 1}
              icon={kind.icon}
              title={titleOf(step, action)}
              sub={
                wrong && !on ? (
                  <span className={status.warning.text}>{wrong}</span>
                ) : (
                  subOf(step, kind, action)
                )
              }
              open={on}
              onToggle={() => onOpen(on ? null : step.name)}
            />
            {on ? (
              <StepBody
                job={job}
                i={i}
                onJob={onJob}
                actions={actions}
                loading={loading}
                settings={settings}
                found={found}
                onRemoved={() => onOpen(null)}
              />
            ) : null}
          </Card>
        );
      })}
      <div>
        <Button2 size="sm" ariaLabel="Add a step" onClick={onAdd}>
          <span className="flex items-center gap-1.5">
            <Icon n="plus" className="h-3 w-3" />
            Add a step
          </span>
        </Button2>
      </div>
    </>
  );
};

export default StepEditor;
