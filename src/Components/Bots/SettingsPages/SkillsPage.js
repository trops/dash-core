import React, { useEffect, useState } from "react";
import {
  Button3,
  Card,
  Checkbox,
  DataList,
  Field,
  ListRow,
  OneList,
  SearchInput,
  Switch,
  useDashTokens,
} from "@trops/dash-react";
import { SEARCH, bold } from "./parts";

const PREVIEW_LINES = 6;

/** About how many tokens a skill's text takes (4 characters a token). */
export function skillTokens(skill) {
  const chars = String((skill && skill.body) || "").length;
  return Math.max(100, Math.round(chars / 4 / 100) * 100);
}

/**
 * The skills list's rows (DASH-287): attached on top (its own, then its
 * team's), then the rest of the library; `query` filters both.
 */
export function skillRows({ library = [], mine = [], team = [], query = "" }) {
  const q = String(query || "").toLowerCase();
  const hit = (n) => n.toLowerCase().includes(q);
  const find = (n) => library.find((s) => s.name === n) || null;
  const attached = [
    ...mine.map((n) => ({ key: n, name: n, skill: find(n), on: true })),
    ...team.map((n) => ({
      key: `team:${n}`,
      name: n,
      skill: find(n),
      on: true,
      team: true,
    })),
  ].filter((r) => hit(r.name));
  // The user's own skills first, then Dash's built-in ones (DASH-313:
  // the board's "Your library" is the user's).
  const builtIn = (s) => (s && s.source === "built-in" ? 1 : 0);
  const rest = library
    .filter((s) => !mine.includes(s.name) && !team.includes(s.name))
    .filter((s) => hit(s.name))
    .sort((a, b) => builtIn(a) - builtIn(b))
    .map((s) => ({ key: s.name, name: s.name, skill: s, on: false }));
  return { attached, rest };
}

/** What a skill row shows when it's opened. */
function SkillDetails({ row, full, onFull, hint }) {
  const t = useDashTokens();
  const s = row.skill;
  const item = (label, value) => (
    <DataList.Item
      label={label}
      value={value}
      align="start"
      labelWidth="w-28"
      padding="py-0.5"
      divider={false}
    />
  );
  if (!s) {
    return (
      <span className={`text-sm ${t.muted}`}>
        Not in your skills: it&apos;s skipped when the bot runs.
      </span>
    );
  }
  const lines = String(s.body || "").split("\n");
  const cut = lines.length > PREVIEW_LINES && !full;
  const users = (s.usedBy || []).map((b) => b.name).filter(Boolean);
  return (
    <div className="flex flex-col items-start gap-2.5">
      <DataList className="w-full">
        {item("What it does", s.description || "—")}
        {item(
          "Size",
          `About ${skillTokens(s).toLocaleString("en-US")} tokens when loaded`,
        )}
        {item("Used by", users.length ? users.join(", ") : "No bots yet")}
        {item(
          "From",
          `${s.source === "built-in" ? "Built into Dash" : "Your library"}${s.version ? ` · v${s.version}` : ""}`,
        )}
        {row.team
          ? item("Attached", "By its team: remove it on the team's page.")
          : null}
      </DataList>
      {hint ? <span className={`text-sm ${t.muted}`}>{hint}</span> : null}
      {s.body ? (
        <Card variant="outline" padding="px-2.5 py-2" className="w-full">
          <pre
            className={`m-0 font-mono text-sm whitespace-pre-wrap ${t.text} ${cut ? "[mask-image:linear-gradient(#000_55%,transparent)]" : ""}`}
          >
            {(full ? lines : lines.slice(0, PREVIEW_LINES)).join("\n")}
          </pre>
        </Card>
      ) : null}
      {lines.length > PREVIEW_LINES ? (
        <Button3
          size="sm"
          title={
            full ? "Show less" : `Show the whole skill (${lines.length} lines)`
          }
          onClick={onFull}
        />
      ) : null}
    </div>
  );
}

/**
 * Skills: one list, attached skills on top, each row a checkbox, the name,
 * an "Always load" switch (label first) and the expand arrow.
 */
export const SkillsPage = ({ form }) => {
  const t = useDashTokens();
  const { bot, name, team: teamId, skillsState } = form;
  const { skills: mine, setSkills, always, setAlways } = skillsState;
  const isLead = !!bot && bot.role === "lead";
  const [library, setLibrary] = useState([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [full, setFull] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    const api = window.mainApi && window.mainApi.skills;
    if (!api || !api.list) return undefined;
    Promise.resolve(api.list())
      .then((list) => {
        if (live)
          setLibrary((list || []).filter((s) => !(s.problems || []).length));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const own = Array.isArray(mine) ? mine : [];
  const teamNames =
    isLead || teamId == null || teamId === ""
      ? []
      : library
          .filter((s) =>
            (s.teams || []).some(
              (x) => String(x.workspaceId) === String(teamId),
            ),
          )
          .map((s) => s.name)
          .filter((n) => !own.includes(n));
  const { attached, rest } = skillRows({
    library,
    mine: own,
    team: teamNames,
    query,
  });
  const cost = library
    .filter((s) => own.includes(s.name) && always.includes(s.name))
    .reduce((a, s) => a + skillTokens(s), 0);
  const botName = (name || "").trim() || "this bot";
  // This bot loaded it in most of its recent runs (DASH-274).
  const hintFor = (s) => {
    const r = s && bot ? (s.usedBy || []).find((b) => b.id === bot.id) : null;
    return r && r.suggestAlways && r.recent
      ? `Loaded in ${r.recent.loads} of its last ${r.recent.runs} runs. Always load it to save a step each run.`
      : null;
  };
  const attach = (n, on) => {
    setSkills(on ? [...own, n] : own.filter((x) => x !== n));
    if (!on && always.includes(n)) setAlways(always.filter((x) => x !== n));
    setOpen("");
  };

  const row = (r) => (
    <ListRow
      testId={`skill-${r.name}`}
      className="rounded-none"
      chosen={r.on}
      leading={
        <Checkbox
          checked={r.on}
          disabled={!!r.team}
          onChange={(v) => attach(r.name, !!v)}
          ariaLabel={`Attach ${r.name}`}
        />
      }
      title={
        <>
          {bold(r.name)}
          {r.team ? (
            <span className={`font-normal ${t.muted}`}> · from its team</span>
          ) : null}
        </>
      }
      control={
        r.on && !r.team ? (
          <Switch
            size="xs"
            labelPosition="start"
            label="Always load"
            ariaLabel={`Always load ${r.name}`}
            checked={always.includes(r.name)}
            onChange={(v) =>
              setAlways(
                v
                  ? [...always.filter((x) => x !== r.name), r.name]
                  : always.filter((x) => x !== r.name),
              )
            }
          />
        ) : null
      }
      expanded={open === r.key}
      onToggle={(next) => setOpen(next ? r.key : "")}
      expandLabel={`Show ${r.name}`}
      details={
        <SkillDetails
          row={r}
          full={full === r.key}
          onFull={() => setFull(full === r.key ? "" : r.key)}
          hint={hintFor(r.skill)}
        />
      }
    />
  );

  return (
    <Field
      hint={
        <>
          <span className={`font-semibold ${t.text}`}>
            {own.length + teamNames.length} of {library.length} attached
          </span>{" "}
          · Always load puts a skill in every run&apos;s prompt.
          {cost
            ? ` Always loaded: about ${cost.toLocaleString("en-US")} tokens on every run.`
            : ""}
        </>
      }
      testId="bot-skills-field"
    >
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder="Find a skill"
        ariaLabel="Find a skill"
        inputClassName={SEARCH}
      />
      <OneList
        testId="skills-list"
        initialCount={6}
        showAll={all || query !== ""}
        onShowAll={() => setAll(true)}
        renderRow={row}
        empty={
          query ? "No skills match." : "No skills yet: make one in Skills."
        }
        sections={[
          {
            label: `Attached to ${botName}`,
            items: attached,
            action: own.length ? (
              <OneList.ClearAll
                ariaLabel="Clear all skills"
                onClick={() => {
                  setSkills([]);
                  setAlways([]);
                }}
              />
            ) : null,
          },
          { label: "Your library", items: rest },
        ]}
      />
      <div>
        <Button3
          size="sm"
          title="+ New skill: describe it and the lead drafts it"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("dash:open-workspace", {
                detail: {
                  key: "role:dashlead",
                  making: { kind: "skill", from: "skills" },
                  way: "ai",
                },
              }),
            )
          }
        />
      </div>
    </Field>
  );
};

export default SkillsPage;
