import React, { useCallback, useEffect, useState } from "react";
import { Button3, SelectInput, useStatusTokens } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { DetailSection } from "../AppPages/ManageLayout";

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
 * @param {boolean} [flat]  "Team skills", a flat section of Settings › Bots'
 *   Team settings (DASH-297): no box around it
 */
export const TeamSkills = ({ workspaceId, flat = false }) => {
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

  if (!skillsApi() || skills === null || workspaceId == null) return null;
  const names = teamSkillNames(skills, workspaceId);
  const describe = (n) => {
    const s = skills.find((x) => x.name === n);
    return s ? s.description : "";
  };
  const addable = skills.filter(
    (s) => !(s.problems || []).length && !names.includes(s.name),
  );
  const set = async (next) => {
    const api = skillsApi();
    setBusy(true);
    setError("");
    try {
      const r = await api.setTeamSkills(workspaceId, next);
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

export default TeamSkills;
