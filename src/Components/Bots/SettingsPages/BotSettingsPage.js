import React from "react";
import { WhatItDoesPage } from "./WhatItDoesPage";
import { SoulPage } from "./SoulPage";
import { SkillsPage } from "./SkillsPage";
import { ToolsPage } from "./ToolsPage";
import { CommandsPage } from "./CommandsPage";
import { ModelPage } from "./ModelPage";
import { RunsPage, ResultsPage, StepsPage, JobPage } from "./RunsPages";

const PAGES = {
  does: WhatItDoesPage,
  soul: SoulPage,
  skills: SkillsPage,
  tools: ToolsPage,
  cmds: CommandsPage,
  model: ModelPage,
  results: ResultsPage,
  runs: RunsPage,
  steps: StepsPage,
  job: JobPage,
};

/**
 * One page of a bot's form in the Bot settings window (DASH-287). The form
 * (BotDetail) keeps every field's state, so switching pages loses nothing;
 * `form` is its fields and handlers. A page that isn't the form's (the
 * Watch pages) renders nothing here.
 */
export const BotSettingsPage = ({ page, form }) => {
  const Page = PAGES[page];
  if (!Page) return null;
  return (
    <div className="flex flex-col gap-4" data-testid={`bot-settings-${page}`}>
      <Page form={form} />
    </div>
  );
};

export default BotSettingsPage;
