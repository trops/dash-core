import React from "react";
import { Button2, Card } from "@trops/dash-react";
import { openCreate } from "../../utils/openCreate";
import { openProfileSync } from "../Settings/sections/profileIntent";
import { browseRegistry } from "./browseRegistry";

const Lines = ({ widths }) => (
  <span>
    {widths.map((w, i) => (
      <b key={i} style={{ width: `${w}%` }} />
    ))}
  </span>
);
const MONTH = "0110101011011001120000000000";

/** The ready-made dashboards, each with a small drawing of it. */
const STARTERS = [
  {
    name: "Journal",
    about:
      "Write each day and look back. Every entry is a Markdown file in a folder you choose.",
    picture: (
      <div className="ds-sketch" style={{ gridTemplateColumns: "1.5fr 1fr" }}>
        <Lines widths={[40, 95, 88, 92, 55]} />
        <span>
          <div className="ds-month">
            {[...MONTH].map((on, i) => (
              <i key={i} data-on={on} />
            ))}
          </div>
        </span>
      </div>
    ),
  },
  {
    name: "Morning Brief",
    about: "Your calendar, your mail and the news you care about, on one page.",
    picture: (
      <div className="ds-sketch" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
        <Lines widths={[60, 90, 75, 85]} />
        <Lines widths={[50, 95, 80, 90]} />
        <Lines widths={[45, 85, 95, 70]} />
      </div>
    ),
  },
];

/**
 * PickStep — step 3: a ready-made dashboard, the registry, your own (a blank
 * one is a choice there), or a profile from the account. Journal and Morning Brief aren't in the registry
 * yet, so they say so and can't be picked. The registry's button stays on its
 * card, which says what the registry is (John, 2027-01-01).
 *
 * @param {React.ReactNode} head  the heading, on the same line as the button
 */
export const PickStep = ({ head }) => (
  <>
    <div className="ds-line-head">
      {head}
      <div className="ds-acts">
        <Button2
          title="Create your own"
          ariaLabel="Create your own dashboard"
          onClick={() =>
            openCreate({ making: { kind: "dashboard", from: "start" } })
          }
        />
      </div>
    </div>
    <div className="ds-three" style={{ marginTop: 10 }}>
      {STARTERS.map((s) => (
        <Card key={s.name} padding="p-0" testId="start-starter">
          <div className="ds-board ds-soon">
            <div className="ds-pic" aria-hidden="true">
              {s.picture}
            </div>
            <div className="ds-words">
              <span className="ds-name">{s.name}</span>
              <span className="ds-muted">{s.about}</span>
              <span className="ds-muted ds-small">Coming soon</span>
            </div>
          </div>
        </Card>
      ))}
      <Card padding="p-0">
        <div className="ds-registry">
          <span className="ds-step">Find more in the registry</span>
          <span className="ds-muted">
            It&apos;s Dash&apos;s app store: dashboards, widgets and themes to
            download. No account needed to look around.
          </span>
          <span className="ds-muted">
            Sign in later to publish your own or get private ones.
          </span>
          <Button2
            title="Browse the registry"
            onClick={() => browseRegistry()}
          />
        </div>
      </Card>
    </div>
    <div className="ds-links">
      <button type="button" onClick={() => openProfileSync({ action: "pick" })}>
        Load a profile from my account
      </button>
    </div>
  </>
);
