import React from "react";
import { Button2, Card } from "@trops/dash-react";
import { AskBox } from "./AskBox";
import { Hello } from "./Hello";
import { JobsPart } from "./JobsPart";
import { browseRegistry } from "./browseRegistry";
import { homeCards } from "./homeCards";

const IDEAS = [
  "What did my bots do today?",
  "Is anything waiting on me?",
  "Make me a habit tracker",
];

/** A small picture of a dashboard: its first page's cells. */
export const LayoutPicture = ({ grid }) => {
  const { rows, cols, cells } = grid || {
    rows: 1,
    cols: 1,
    cells: [{ row: 1, col: 1 }],
  };
  const pct = (n, of) => `${(n / of) * 100}%`;
  return (
    <div className="ds-grid" aria-hidden="true">
      {cells.map((c) => (
        <i
          key={`${c.row}.${c.col}`}
          style={{
            left: `calc(${pct(c.col - 1, cols)} + 2px)`,
            top: `calc(${pct(c.row - 1, rows)} + 2px)`,
            width: `calc(${pct(c.colSpan || 1, cols)} - 4px)`,
            height: `calc(${pct(c.rowSpan || 1, rows)} - 4px)`,
          }}
        />
      ))}
    </div>
  );
};

/**
 * HomeScreen — what Dash opens on, and shows whenever no dashboard is open
 * (first-screen PRD AC8–AC11): Dash Lead and its box, as on the first
 * screen, the three dashboards opened last, and the jobs. Setting Dash up
 * (the look, the AI models) is on the first screen and in Settings.
 */
export const HomeScreen = ({
  workspaces,
  recents,
  bots,
  ready,
  onOpen,
  onViewMore,
}) => {
  return (
    <div className="ds-scroll flex-1" data-testid="home-screen">
      <div className="ds-col ds-first">
        <Hello>
          Open a dashboard, or ask me for a new one, a change, or what your bots
          have been doing.
        </Hello>
        <AskBox
          placeholder="What would you like to do?"
          ideas={IDEAS}
          ready={ready}
        />
        <section className="ds-part" aria-label="Recent dashboards">
          <div className="ds-line-head">
            <h2 className="ds-step">Recent dashboards</h2>
            <div className="ds-acts">
              <Button2
                title="View more"
                ariaLabel="View more dashboards"
                onClick={() => onViewMore("dashboards")}
              />
              <Button2
                title="Browse the registry"
                onClick={() => browseRegistry()}
              />
            </div>
          </div>
          <div className="ds-three ds-recent">
            {homeCards(workspaces, recents, bots)
              .slice(0, 3)
              .map((c) => (
                <Card
                  key={c.id}
                  padding="p-0"
                  ariaLabel={`Open ${c.name}`}
                  testId="home-card"
                  onClick={() => onOpen(c.workspace)}
                >
                  <div className="ds-board">
                    <div className="ds-pic">
                      <LayoutPicture grid={c.grid} />
                    </div>
                    <div className="ds-words">
                      <span className="ds-name ds-line">{c.name}</span>
                      <span className="ds-muted ds-line" title={c.about}>
                        {c.about}
                      </span>
                      <span className="ds-muted ds-small">
                        {c.opened || "\u00a0"}
                      </span>
                    </div>
                  </div>
                </Card>
              ))}
          </div>
        </section>
        <JobsPart
          workspaces={workspaces}
          onViewMore={() => onViewMore("jobs")}
        />
      </div>
    </div>
  );
};
