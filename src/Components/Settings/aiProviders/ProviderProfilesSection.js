import React from "react";
import { Button2 } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { SettingsSection } from "../AppSettingsPage";
import { usedByText } from "./ownModels";
import { profileLine } from "./providerProfiles";

/**
 * Settings › AI models › Provider profiles (DASH-369; drawings 10: 1 and 6):
 * each one's name, what it sets and who uses it, with Edit.
 */
export const ProviderProfilesSection = ({
  profiles,
  models,
  servers,
  onNew,
  onEdit,
}) => {
  const { muted, strong, hairline } = useConfigTokens();
  return (
    <SettingsSection
      heading
      title="Provider profiles"
      help="A model and how it should answer, saved under a name. Change one and every bot that uses it changes."
      testId="ai-provider-profiles"
      action={<Button2 title="New provider profile" onClick={onNew} />}
    >
      {profiles.length ? (
        <div
          className="flex flex-col"
          role="list"
          aria-label="Provider profiles"
        >
          {profiles.map((p) => (
            <div
              key={p.id}
              role="listitem"
              data-testid={`ai-profile-${p.id}`}
              className={`flex flex-row items-center gap-3 py-2 border-t ${hairline}`}
            >
              <span className="flex flex-col flex-1 min-w-0">
                <span className={`text-sm font-medium truncate ${strong}`}>
                  {p.name}
                </span>
                <span className={`text-xs truncate ${muted}`}>
                  {profileLine(p, models, servers)}
                </span>
              </span>
              <span className={`text-xs ${muted}`}>
                {usedByText(p.usedBy) || "Not used yet"}
              </span>
              <Button2
                title="Edit"
                size="sm"
                ariaLabel={`Edit ${p.name}`}
                onClick={() => onEdit(p)}
              />
            </div>
          ))}
        </div>
      ) : (
        <span className={`text-sm ${muted}`}>
          No provider profiles yet. Make one, like “Lightweight Free”, and pick
          it for any bot instead of setting each one up.
        </span>
      )}
    </SettingsSection>
  );
};
