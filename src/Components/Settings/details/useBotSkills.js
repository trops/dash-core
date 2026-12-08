import { useState } from "react";

/**
 * A bot form's skills (BotDetail, DASH-269): its list and which it always
 * loads. The Skills page (SettingsPages) edits them.
 * @param {object|null} from  the bot (or draft) the form opened with
 */
export function useBotSkills(from) {
  const [skills, setSkills] = useState((from && from.skills) || []);
  const [always, setAlways] = useState((from && from.alwaysSkills) || []);
  // What the form saves (and compares for unsaved changes): only its own
  // skills can be Always load.
  const skillsDef = {
    skills,
    alwaysSkills: always.filter((n) => skills.includes(n)),
  };
  return { skillsDef, skills, setSkills, always, setAlways };
}

export default useBotSkills;
