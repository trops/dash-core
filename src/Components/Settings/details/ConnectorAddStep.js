import React from "react";
import {
  AlertBanner,
  Button,
  Button3,
  Caption,
  SectionLabel,
  SubHeading,
} from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { ConnectorToolList } from "./ConnectorToolList";

/**
 * ConnectorAddStep — New provider › LLM connector › Add (the Settings New
 * Provider board, DASH-342): ‹ Back, "New · LLM connector", its name for
 * its LLM ("Gmail (Claude)"), which tools bots may use (read-only ones
 * start on), then Add provider and Cancel. Nothing is saved until Add
 * provider.
 */
export const ConnectorAddStep = ({
  name,
  tools = [],
  picked,
  onChange,
  saving = false,
  onSave,
  onBack = null,
  error = null,
}) => {
  const { muted } = useConfigTokens();
  return (
    <div
      className="flex flex-col flex-1 min-h-0"
      data-testid="claude-connector-detail"
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-6 flex flex-col gap-4">
        {onBack ? (
          <div>
            <Button3 title="‹ Back" size="sm" onClick={onBack} />
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <SectionLabel text="New · LLM connector" />
          <SubHeading as="h2" title={name} padding={false} />
        </div>
        <Caption>
          Which of its tools bots may use. Read-only ones start on.
        </Caption>
        {error ? (
          <AlertBanner variant="error" size="compact" message={error} />
        ) : null}
        {tools.length ? (
          <ConnectorToolList
            tools={tools}
            picked={picked}
            onChange={onChange}
          />
        ) : (
          <span className={`text-sm ${muted}`}>
            Its tools show here once Dash has read your Claude connectors.
          </span>
        )}
        <div className="flex flex-row items-center gap-2">
          <Button
            title={saving ? "Adding…" : "Add connection"}
            size="sm"
            disabled={!picked.size || saving}
            onClick={onSave}
          />
          {onBack ? (
            <Button3 title="Cancel" size="sm" onClick={onBack} />
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default ConnectorAddStep;
