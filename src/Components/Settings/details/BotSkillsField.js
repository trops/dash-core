import React, { useEffect, useState } from "react";
import { Button3, Checkbox, SelectInput } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";

/**
 * BotSkillsField — a bot's skills in its Settings (bot-skills PRD,
 * DASH-269): the skills it has, each removable, and Add from the user's
 * skills. Every skill is loaded only when the bot needs it; the bot sees
 * just each name and "when to use it" until then.
 *
 * @param {string[]} value     the bot's own skill names
 * @param {Function} onChange  (names) => void
 * @param {string|null} workspaceId its dashboard: its team's skills are
 *                              shown too (not editable here)
 */
export const BotSkillsField = ({
  value = [],
  onChange,
  workspaceId = null,
  // A team lead gets none of its team's skills (skillTools).
  lead = false,
  // Always load (DASH-274): which of its own skills go in its prompt every
  // run, and the bot (for the hint from its recent runs).
  always = [],
  onAlwaysChange = null,
  botId = null,
}) => {
  const { muted, hairline } = useConfigTokens();
  const [skills, setSkills] = useState([]);
  const [pick, setPick] = useState("");
  useEffect(() => {
    let live = true;
    const api = window.mainApi && window.mainApi.skills;
    if (!api) return undefined;
    api.list().then((list) => {
      if (live)
        setSkills((list || []).filter((s) => !(s.problems || []).length));
    });
    return () => {
      live = false;
    };
  }, []);
  const mine = Array.isArray(value) ? value : [];
  const teamSkills =
    lead || workspaceId == null || workspaceId === ""
      ? []
      : skills
          .filter((s) =>
            (s.teams || []).some(
              (t) => String(t.workspaceId) === String(workspaceId),
            ),
          )
          .map((s) => s.name)
          .filter((n) => !mine.includes(n));
  const describe = (n) => {
    const s = skills.find((x) => x.name === n);
    return s
      ? s.description
      : "Not in your skills: it's skipped when the bot runs.";
  };
  // The Always load hint (DASH-274): this bot loaded it in most of its
  // recent runs (decided in skillUsage.suggestsAlways).
  const hintFor = (n) => {
    const s = skills.find((x) => x.name === n);
    const row =
      s && botId ? (s.usedBy || []).find((b) => b.id === botId) : null;
    return row && row.suggestAlways ? row.recent : null;
  };
  const addable = skills.filter(
    (s) => !mine.includes(s.name) && !teamSkills.includes(s.name),
  );
  return (
    <div className="flex flex-col gap-2" data-testid="bot-skills-field">
      <span className={`text-xs ${muted}`}>
        Instructions for one kind of work. A skill loads when this bot needs it,
        or every run if you tick Always load. Manage them in Skills.
      </span>
      {[
        ...mine.map((n) => ({ n, team: false })),
        ...teamSkills.map((n) => ({ n, team: true })),
      ].map(({ n, team }) => (
        <div
          key={`${team ? "t" : "b"}-${n}`}
          className={`flex flex-row items-start gap-3 rounded-lg border px-3 py-2 ${hairline}`}
        >
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="text-sm font-medium">
              {n}
              {team ? <span className={muted}> · from its team</span> : null}
            </span>
            <span className={`text-xs ${muted}`}>{describe(n)}</span>
            {team ? (
              <span
                className={`text-xs ${muted}`}
                data-testid="team-skill-where"
              >
                Set on the team&apos;s page, under Skills: remove it there.
              </span>
            ) : always.includes(n) ? (
              <span className={`text-xs ${muted}`}>
                In its prompt every run: no step to load it.
              </span>
            ) : hintFor(n) ? (
              <span className="text-xs" data-testid="always-hint">
                Loaded in {hintFor(n).loads} of its last {hintFor(n).runs} runs.
                Always load it to save a step each run.
              </span>
            ) : null}
          </span>
          {team ? null : (
            <span className="flex flex-col items-end gap-1">
              <Button3
                title="Remove"
                size="sm"
                onClick={() => {
                  onChange(mine.filter((x) => x !== n));
                  if (onAlwaysChange && always.includes(n)) {
                    onAlwaysChange(always.filter((x) => x !== n));
                  }
                }}
              />
              {onAlwaysChange ? (
                <Checkbox
                  label="Always load"
                  checked={always.includes(n)}
                  onChange={(on) =>
                    onAlwaysChange(
                      on
                        ? [...always.filter((x) => x !== n), n]
                        : always.filter((x) => x !== n),
                    )
                  }
                />
              ) : null}
            </span>
          )}
        </div>
      ))}
      {!mine.length && !teamSkills.length ? (
        <span className={`text-sm ${muted}`}>No skills yet.</span>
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
            disabled={!pick}
            onClick={() => {
              onChange([...mine, pick]);
              setPick("");
            }}
          />
        </div>
      ) : null}
    </div>
  );
};

/**
 * A bot form's skills: its list and the field that edits it (BotDetail).
 * @param {object|null} from  the bot (or draft) the form opened with
 * @param {string|null} team  its dashboard
 */
export function useBotSkills(from, team) {
  const [skills, setSkills] = useState((from && from.skills) || []);
  const [always, setAlways] = useState((from && from.alwaysSkills) || []);
  const skillsField = (
    <BotSkillsField
      value={skills}
      onChange={setSkills}
      workspaceId={team || null}
      lead={!!from && from.role === "lead"}
      always={always}
      onAlwaysChange={setAlways}
      botId={(from && from.id) || null}
    />
  );
  // What the form saves (and compares for unsaved changes): only its own
  // skills can be Always load.
  const skillsDef = {
    skills,
    alwaysSkills: always.filter((n) => skills.includes(n)),
  };
  // The Bot settings window's Skills page (DASH-287) edits them itself.
  return { skillsDef, skillsField, skills, setSkills, always, setAlways };
}

export default BotSkillsField;
