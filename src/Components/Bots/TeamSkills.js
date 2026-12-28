import React, { useCallback, useEffect, useState } from "react";
import {
  Button3,
  Card,
  Checkbox,
  Field,
  ListRow,
  OneList,
  SearchInput,
  SelectInput,
  Switch,
  useDashTokens,
  useStatusTokens,
} from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection } from "../AppPages/ManageLayout";
import { SkillDetails, skillRows } from "./SettingsPages/SkillsPage";
import { SEARCH, bold } from "./SettingsPages/parts";
import { openCreate } from "../../utils/openCreate";

/**
 * TeamSkills — "Skills" on a team's page (DASH-275): the team's skills,
 * which every bot on the dashboard can load while it runs there (never
 * saved on a bot; the lead gets none: skillTools.attachedSkillNames).
 * Added and removed here; a bot's Settings › Skills shows them read-only.
 * A change applies right away, like the team's other switches.
 */

const skillsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.skills) ||
  null;

/** The names of the team's skills, from mainApi.skills.list(). */
export function teamSkillNames(skills, workspaceId) {
  return (Array.isArray(skills) ? skills : [])
    .filter((s) =>
      (s.teams || []).some(
        (t) => String(t.workspaceId) === String(workspaceId),
      ),
    )
    .map((s) => s.name);
}

/**
 * The team's Always load skills (DASH-334, mark 80): mainApi.skills.list()
 * marks the team's entry `always`.
 */
export function teamSkillsAlways(skills, workspaceId) {
  return (Array.isArray(skills) ? skills : [])
    .filter((s) =>
      (s.teams || []).some(
        (t) => String(t.workspaceId) === String(workspaceId) && t.always,
      ),
    )
    .map((s) => s.name);
}

/**
 * @param {boolean} [flat]  "Team skills", a flat section of Settings › Bots'
 *   Team settings (DASH-297): no box around it
 * @param {boolean} [card]  Dashboard settings › Team (DASH-334, mark 80):
 *   the "Team skills" card, as the bot window's Skills page (TeamSkillsCard)
 * @param {string} [teamName]  the card's "Every bot on <team>…"
 */
export const TeamSkills = ({
  workspaceId,
  flat = false,
  card = false,
  teamName = "",
}) => {
  const { muted, hairline } = useConfigTokens();
  const status = useStatusTokens();
  const [skills, setSkills] = useState(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const api = skillsApi();
    if (!api) return;
    try {
      setSkills((await api.list()) || []);
    } catch (_e) {
      setSkills([]);
    }
  }, []);
  useEffect(() => {
    setPick("");
    setError("");
    load();
    const api = skillsApi();
    const off = api && api.onChanged ? api.onChanged(() => load()) : null;
    return () => {
      if (typeof off === "function") off();
    };
  }, [load, workspaceId]);

  if (!skillsApi() || workspaceId == null) return null;
  // The card keeps its place while the list loads (DASH-334: nothing
  // appears or vanishes with data).
  if (skills === null && !card) return null;
  const names = teamSkillNames(skills, workspaceId);
  const describe = (n) => {
    const s = (skills || []).find((x) => x.name === n);
    return s ? s.description : "";
  };
  const addable = (skills || []).filter(
    (s) => !(s.problems || []).length && !names.includes(s.name),
  );
  // `always` (the card's Always load, DASH-334): left out, kept as it is.
  const set = async (next, always) => {
    const api = skillsApi();
    setBusy(true);
    setError("");
    try {
      const r =
        always === undefined
          ? await api.setTeamSkills(workspaceId, next)
          : await api.setTeamSkills(workspaceId, next, always);
      if (r && r.error) setError(r.error);
      setPick("");
      await load();
    } catch (e) {
      setError((e && e.message) || "The team's skills weren't saved.");
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <>
      {names.map((n) => (
        <div
          key={n}
          className={`flex flex-row items-start gap-3 rounded-lg border px-3 py-2 ${hairline}`}
          data-testid="team-skill-row"
        >
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="text-sm font-medium">{n}</span>
            <span className={`text-xs ${muted}`}>{describe(n)}</span>
          </span>
          <Button3
            title="Remove"
            size="sm"
            disabled={busy}
            onClick={() => set(names.filter((x) => x !== n))}
          />
        </div>
      ))}
      {!names.length ? (
        <span className={`text-sm ${muted}`}>No team skills yet.</span>
      ) : null}
      {addable.length ? (
        <div className="flex flex-row items-end gap-2">
          <div className="flex-1">
            <SelectInput
              label="Add a skill"
              value={pick}
              onChange={setPick}
              options={[
                { value: "", label: "Choose a skill…" },
                ...addable.map((s) => ({ value: s.name, label: s.name })),
              ]}
            />
          </div>
          <Button3
            title="Add"
            size="sm"
            disabled={!pick || busy}
            onClick={() => set([...names, pick])}
          />
        </div>
      ) : null}
      {error ? (
        <span className={`text-xs ${status.error.text}`}>{error}</span>
      ) : null}
    </>
  );
  const help =
    "Every bot on this team can load these while it works here. Its lead doesn't get them.";

  if (card) {
    return (
      <TeamSkillsCard
        skills={skills}
        names={names}
        always={teamSkillsAlways(skills, workspaceId)}
        teamName={teamName}
        busy={busy}
        error={error}
        onSet={set}
      />
    );
  }
  if (flat) {
    return (
      <DetailSection
        title="Team skills"
        help={help}
        label="Skills"
        testId="team-skills"
      >
        <div className="flex flex-col gap-2">{body}</div>
      </DetailSection>
    );
  }
  return (
    <section
      aria-label="Skills"
      data-testid="team-skills"
      className="flex flex-col gap-2"
    >
      <span className="text-sm font-semibold">Skills</span>
      <div className={`flex flex-col gap-2 rounded-xl border p-4 ${hairline}`}>
        <span className={`text-xs ${muted}`}>{help}</span>
        {body}
      </div>
    </section>
  );
};

/**
 * Team skills on Dashboard settings › Team (DASH-334, mark 80), as the bot
 * window's Skills page: "N of M on this team", Find a skill, one list (on
 * the team first, then the library), a tick per skill that gives it to
 * every bot on the team (untick takes it off), a row that opens to show
 * the skill, Always load on a skill the team has (in every run's prompt),
 * Clear all, Show N more, and + New skill (Create, Making a skill).
 */
export const TeamSkillsCard = ({
  skills,
  names,
  always,
  teamName = "",
  busy = false,
  error = "",
  onSet,
}) => {
  const t = useDashTokens();
  const status = useStatusTokens();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const [full, setFull] = useState("");
  const [all, setAll] = useState(false);
  const library = (skills || []).filter((s) => !(s.problems || []).length);
  const { attached, rest } = skillRows({ library, mine: names, query });
  const team = teamName || "this team";
  const give = (n, on) =>
    onSet(
      on ? [...names, n] : names.filter((x) => x !== n),
      on ? always : always.filter((x) => x !== n),
    );
  const row = (r) => (
    <ListRow
      testId={`team-skill-${r.name}`}
      className="rounded-none"
      chosen={r.on}
      leading={
        <Checkbox
          checked={r.on}
          disabled={busy}
          onChange={(v) => give(r.name, !!v)}
          ariaLabel={`Give ${r.name} to the team`}
        />
      }
      title={bold(r.name)}
      control={
        r.on ? (
          <Switch
            size="xs"
            labelPosition="start"
            label="Always load"
            ariaLabel={`Always load ${r.name}`}
            checked={always.includes(r.name)}
            disabled={busy}
            onChange={(v) =>
              onSet(
                names,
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
        />
      }
    />
  );
  return (
    <Card
      variant="outline"
      title="Team skills"
      padding="px-4 py-3"
      testId="team-skills"
    >
      <Field
        hint={
          <>
            <span className={`font-semibold ${t.text}`}>
              {names.length} of {library.length} on this team
            </span>{" "}
            · Every bot on {team} except its lead gets the skills ticked here.
            Always load puts a skill in every run&apos;s prompt.
          </>
        }
        testId="team-skills-field"
      >
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Find a skill"
          ariaLabel="Find a skill"
          inputClassName={SEARCH}
        />
        <OneList
          testId="team-skills-list"
          initialCount={6}
          showAll={all || query !== ""}
          onShowAll={() => setAll(true)}
          renderRow={row}
          empty={
            skills === null
              ? "Loading…"
              : query
                ? "No skills match."
                : "No skills yet."
          }
          sections={[
            {
              label: `On ${team}`,
              items: attached,
              action: names.length ? (
                <OneList.ClearAll
                  ariaLabel="Take every skill off the team"
                  onClick={() => onSet([], [])}
                />
              ) : null,
            },
            { label: "Your library", items: rest },
          ]}
        />
        {error ? (
          <span className={`text-sm ${status.error.text}`}>{error}</span>
        ) : null}
        <div>
          <Button3
            size="sm"
            title="+ New skill"
            onClick={() =>
              openCreate({ making: { kind: "skill", from: "team" } })
            }
          />
        </div>
      </Field>
    </Card>
  );
};

export default TeamSkills;
