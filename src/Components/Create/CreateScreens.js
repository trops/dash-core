import React, { useRef, useState } from "react";
import {
  Button,
  Button2,
  Button3,
  Caption,
  Card,
  FontAwesomeIcon,
  InputText,
  ListRow,
  SelectableCard,
  StatusBadge,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { SkillDetail } from "../AppPages/SkillDetail";
import { doneText, doneTitle } from "./createModel";

import { isOnTeam } from "../Bots/teamUtils";
/**
 * CreateScreens — the Create window's screens (lead-workspace release 8,
 * screen map marks 69–74): the ways, where a bot goes, a copy, a file, a
 * blank dashboard or skill, and the made screen. Every screen is one
 * centred column (720 at most) with ← Back, its title and, at the bottom,
 * "Rather describe it? Ask AI instead" and its own buttons.
 */

const COLUMN = { width: "100%", maxWidth: 720, margin: "0 auto" };
const GUTTER = { scrollbarGutter: "stable both-edges" };
const api = () => (typeof window !== "undefined" && window.mainApi) || {};

/** One way on its own (MakeWays.WayScreen, in Create's column). */
export const CreateScreen = ({
  title,
  onBack = null,
  onAskAi = null,
  goesOn = null,
  footer = null,
  testId,
  // The check's ways say "Describe it instead" (DASH-350).
  askAiTitle = "Ask AI instead",
  // Kept below the scroll, above the footer (the check review's composer).
  edge = null,
  children,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  return (
    <>
      <div
        className="flex-1 min-h-0 overflow-y-auto flex flex-col p-6"
        style={GUTTER}
      >
        <div
          className="flex flex-col gap-4"
          style={COLUMN}
          data-testid={testId}
        >
          {onBack ? (
            <div>
              <Button3 size="sm" title="← Back" onClick={onBack} />
            </div>
          ) : null}
          {title ? (
            <span className={`text-2xl font-semibold ${strong}`}>{title}</span>
          ) : null}
          {goesOn}
          {children}
        </div>
      </div>
      {edge ? (
        <div className="flex-shrink-0 px-6" style={GUTTER}>
          <div style={COLUMN}>{edge}</div>
        </div>
      ) : null}
      <div
        className={`flex-shrink-0 px-6 py-3 border-t ${hairline}`}
        style={GUTTER}
      >
        <div
          className="flex flex-row flex-wrap items-center gap-3"
          style={COLUMN}
        >
          {onAskAi ? (
            <>
              <span className={`text-sm ${muted}`}>Rather describe it?</span>
              <Button3 size="sm" title={askAiTitle} onClick={onAskAi} />
            </>
          ) : null}
          <span className="flex-1" />
          {footer}
        </div>
      </div>
    </>
  );
};

/**
 * A kind's ways (mark 69): Ask AI · Easiest, then Or start from — the
 * registry, a copy, a blank one, a file — two a row, equal cards. A way
 * Dash doesn't have is dimmed.
 */
export const CreateWays = ({ ways, goesOn = null, onBack, onPick }) => {
  const { muted, strong } = useConfigTokens();
  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto flex flex-col p-6"
      style={GUTTER}
    >
      <div
        className="flex flex-col gap-4"
        style={COLUMN}
        data-testid="create-ways"
      >
        <div>
          <Button3 size="sm" title="← Back" onClick={onBack} />
        </div>
        <span className={`text-2xl font-semibold ${strong}`}>{ways.title}</span>
        {goesOn}
        <SelectableCard
          align="start"
          icon={<FontAwesomeIcon icon={ways.ai.icon} className="h-5 w-5" />}
          label={
            <span className="flex flex-row items-center gap-2">
              {ways.ai.title}
              <StatusBadge state="info" label="Easiest" />
            </span>
          }
          description={ways.ai.sub}
          onSelect={() => onPick("ai")}
        />
        <span className={`text-xs ${muted}`}>
          {ways.orLabel || "Or start from"}
        </span>
        <div
          className="grid gap-3"
          style={{
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gridAutoRows: "1fr",
          }}
        >
          {ways.from.map((w) => (
            <SelectableCard
              key={w.way}
              align="start"
              className="h-full"
              icon={<FontAwesomeIcon icon={w.icon} className="h-4 w-4" />}
              label={w.title}
              description={w.sub}
              disabled={!!w.none}
              onSelect={() => (w.none ? null : onPick(w.way))}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * Where a bot goes (pick first, where second): one of your dashboards, or
 * No dashboard — never a new one.
 */
export const WhereScreen = ({
  dashboards = [],
  bots = [],
  onBack,
  onAskAi,
  onChoose,
}) => {
  const { muted } = useConfigTokens();
  const rows = [
    ...dashboards
      .filter((d) => d && d.id != null)
      .map((d) => {
        const n = bots.filter((b) => b && isOnTeam(b, d.id)).length;
        return {
          key: String(d.id),
          title: d.name || "Dashboard",
          meta: n ? `${n} bot${n === 1 ? "" : "s"}` : "No bots yet",
          target: { id: String(d.id), name: d.name || "" },
        };
      }),
    {
      key: "none",
      title: "No dashboard",
      meta: "Runs on its own; find it on the Bots page",
      target: { none: true },
    },
  ];
  return (
    <CreateScreen
      title="Where should the bot go?"
      onBack={onBack}
      onAskAi={onAskAi}
      testId="create-where"
    >
      <span className={`text-sm ${muted}`}>
        On a dashboard it joins that dashboard&apos;s team and can show its
        results there. On no dashboard it still runs — you find it on the Bots
        page.
      </span>
      <Card variant="outline" padding="p-2">
        {rows.map((r) => (
          <ListRow
            key={r.key}
            title={r.title}
            meta={r.meta}
            control={
              <Button2
                size="sm"
                title="Choose"
                ariaLabel={`Choose ${r.title}`}
                onClick={() => onChoose(r.target)}
              />
            }
          />
        ))}
      </Card>
      <span className={`text-xs ${muted}`}>
        A bot never makes a new dashboard. To make one with bots on it, make a
        dashboard.
      </span>
    </CreateScreen>
  );
};

/** It's made: one line and only Done (mark 69). */
export const DoneScreen = ({ kind, made, onDone }) => {
  const { strong } = useConfigTokens();
  return (
    <CreateScreen
      title={made.title || doneTitle(made.name, made.installed)}
      testId="create-done"
      footer={<Button size="sm" title="Done" onClick={onDone} />}
    >
      <span className={`text-sm ${strong}`}>
        {made.text || doneText(kind, { bots: made.bots })}
      </span>
      {made.skipped && made.skipped.length ? (
        <Caption>{`Not set up: ${made.skipped.join(", ")}`}</Caption>
      ) : null}
    </CreateScreen>
  );
};

/** A blank dashboard: its Name, then it's made (mark 74). */
export const BlankDashboard = ({
  title,
  onBack,
  onAskAi,
  onCreate,
  onMade,
}) => {
  const { muted, strong } = useConfigTokens();
  const status = useStatusTokens();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const create = async () => {
    const n = name.trim();
    if (!n || busy || !onCreate) return;
    setBusy(true);
    setError(null);
    try {
      const r = await onCreate(n);
      onMade({
        name: n,
        installed: false,
        workspace: (r && r.workspace) || null,
      });
    } catch (e) {
      setError(
        `Couldn't make the dashboard: ${(e && e.message) || "try again"}.`,
      );
      setBusy(false);
    }
  };
  return (
    <CreateScreen
      title={title}
      onBack={onBack}
      onAskAi={onAskAi}
      testId="create-blank-dashboard"
      footer={
        <Button
          size="sm"
          title={busy ? "Creating…" : "Create dashboard"}
          disabled={!name.trim() || busy || !onCreate}
          onClick={create}
        />
      }
    >
      <span className={`text-sm ${muted}`}>
        It starts empty, with its lead. Then you add widgets in the layout
        editor.
      </span>
      <div className="flex flex-col gap-1.5">
        <span className={`text-sm font-medium ${strong}`}>Name</span>
        <InputText
          ariaLabel="Dashboard name"
          value={name}
          onChange={setName}
          placeholder="My dashboard"
        />
      </div>
      {error ? (
        <span className={`text-sm ${status.error.text}`} role="alert">
          {error}
        </span>
      ) : null}
    </CreateScreen>
  );
};

const EMPTY_SKILL = { name: "", description: "", body: "" };

/**
 * A blank skill: Settings › Skills' Write one, whole (SkillDetail). Its
 * Create is the footer's; ← Back is its Discard.
 */
export const BlankSkill = ({ title, onBack, onAskAi, onMade }) => {
  const control = useRef(null);
  const [can, setCan] = useState(false);
  const [busy, setBusy] = useState(false);
  const saved = useRef(null);
  const save = async (d) => {
    const s = api().skills;
    if (!s || !s.save) return { problems: ["Skills aren't available here."] };
    const r = await s.save({
      name: d.name,
      description: d.description,
      body: d.body,
      version: "1",
      needs: [],
    });
    if (r && r.skill) saved.current = r.skill;
    return r;
  };
  const create = async () => {
    if (!control.current || busy) return;
    setBusy(true);
    try {
      const ok = await control.current.save();
      if (ok && saved.current)
        onMade({ name: saved.current.name, installed: false });
    } finally {
      setBusy(false);
    }
  };
  return (
    <CreateScreen
      title={title}
      onBack={onBack}
      onAskAi={onAskAi}
      testId="create-blank-skill"
      footer={
        <Button
          size="sm"
          title={busy ? "Creating…" : "Create"}
          disabled={!can || busy}
          onClick={create}
        />
      }
    >
      <SkillDetail
        isNew
        withinCreate
        skill={EMPTY_SKILL}
        onSave={save}
        controlRef={control}
        onCanSave={setCan}
      />
    </CreateScreen>
  );
};
