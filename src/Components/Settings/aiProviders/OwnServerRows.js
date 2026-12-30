import React from "react";
import { Button2 } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";
import { AppLogo, lookVars } from "../connections/AppLogo";
import { SERVER_LOOK } from "./OwnModelWindow";
import { serverLine, usedByText } from "./ownModels";

const NOT_YET = "Pick it for a bot or a job";

// AppLogo's tile at this list's size; it has its own CSS only in a window.
const CSS = `.own-srv .cx-ic{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;flex:none;background:var(--i)}.own-srv .cx-ic svg{width:60%;height:60%;fill:var(--g);fill-rule:evenodd}`;

/**
 * The user's own servers in "Run AI with" (DASH-360; drawing 1): who uses
 * each, and Edit. Running everything on one comes with DASH-359, so its
 * circle is greyed.
 */
export const OwnServerRows = ({ servers, onEdit }) => {
  const { muted, strong, hairline } = useConfigTokens();
  if (!servers.length) return null;
  return (
    <div className="flex flex-col" role="list" aria-label="Your own servers">
      <style>{CSS}</style>
      {servers.map((p) => (
        <div
          key={p.id}
          role="listitem"
          data-testid={`ai-server-${p.id}`}
          className={`own-srv flex flex-row items-center gap-3 py-2 border-t ${hairline}`}
          style={lookVars(SERVER_LOOK)}
        >
          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
            <input
              type="radio"
              className="h-4 w-4 opacity-40"
              disabled
              checked={false}
              readOnly
              aria-label={`Run AI with ${p.name}`}
              title={NOT_YET}
            />
          </span>
          <AppLogo look={SERVER_LOOK} />
          <span className="flex flex-col flex-1 min-w-0">
            <span className={`text-sm font-medium truncate ${strong}`}>
              {p.name}
            </span>
            <span className={`text-xs truncate ${muted}`}>{serverLine(p)}</span>
          </span>
          <span className={`text-xs ${muted}`}>
            {usedByText(p.usedBy) || NOT_YET}
          </span>
          <Button2
            title="Edit"
            size="sm"
            aria-label={`Edit ${p.name}`}
            onClick={() => onEdit(p)}
          />
        </div>
      ))}
    </div>
  );
};
