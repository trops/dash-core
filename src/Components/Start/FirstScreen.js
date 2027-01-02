import React from "react";
import { Card, FontAwesomeIcon } from "@trops/dash-react";
import { CharacterPicture } from "../Bots/BotCharacter";
import { AiStep } from "./AiStep";
import { AskBox } from "./AskBox";
import { Hello } from "./Hello";
import { LookStep } from "./LookStep";
import { PickStep } from "./PickStep";
import { useAiReady } from "./useAiReady";

const IDEAS = [
  "Sum up my inbox every morning",
  "Watch my pull requests",
  "Make me a habit tracker",
];

const StepHead = ({ n, done = false, title }) => (
  <h2 className="ds-step">
    <span className="ds-num" data-done={done}>
      {done ? <FontAwesomeIcon icon="check" className="h-3 w-3" /> : n}
    </span>
    {title}
  </h2>
);

const LOOK = "Choose a look";
const MODEL = "Connect an AI model so the bots can work";
const PICK = "Pick a dashboard and start using it";

const Idea = ({ picture, title, children }) => (
  <div>
    <div className="ds-idea-pic" aria-hidden="true">
      {picture}
    </div>
    <div className="ds-name">{title}</div>
    <div className="ds-muted">{children}</div>
  </div>
);

const Plus = () => (
  <div className="ds-plus" aria-hidden="true">
    +
  </div>
);

/**
 * FirstScreen — Dash with no dashboards yet (first-screen PRD AC1–AC7):
 * Dash Lead says hello in the app's own words, with the box to ask for a
 * dashboard right under it, then a look, an AI model and a dashboard.
 * Nothing moves as the steps are done.
 */
export const FirstScreen = () => {
  const ai = useAiReady({ signIn: true });
  return (
    <div className="ds-scroll flex-1" data-testid="first-screen">
      <div className="ds-col ds-first">
        <Hello>
          Dashboards are like apps for your computer, with bots that do the
          work. Pick one, or ask me to make one.
        </Hello>
        <AskBox
          placeholder="Tell me what you'd like a dashboard to do. I'll plan it with you first."
          ideas={IDEAS}
          ready={ai.ready}
        />
        <div className="ds-part">
          <Card padding="p-0">
            <div className="ds-idea">
              <Idea
                picture={
                  <span className="ds-app">
                    <i />
                    <i />
                    <i />
                  </span>
                }
                title="A dashboard is like an app"
              >
                Open it and use it. You don&apos;t have to chat.
              </Idea>
              <Plus />
              <Idea
                picture={
                  <>
                    <CharacterPicture type="droid" color="yellow" size={34} />
                    <CharacterPicture type="circle" color="purple" size={34} />
                    <CharacterPicture type="clover" color="blue" size={34} />
                  </>
                }
                title="Its bots do the work"
              >
                Each dashboard has its own team, working in the background.
              </Idea>
              <Plus />
              <Idea
                picture={
                  <CharacterPicture type="star" color="yellow" size={36} />
                }
                title="Talk to its lead any time"
              >
                Ask for a change, or what the bots have been doing.
              </Idea>
            </div>
          </Card>
        </div>
        <section className="ds-part" aria-label={LOOK}>
          <LookStep head={<StepHead n={1} title={LOOK} />} />
        </section>
        <section className="ds-part" aria-label={MODEL}>
          <AiStep
            ai={ai}
            head={<StepHead n={2} done={ai.ready} title={MODEL} />}
          >
            <p className="ds-muted" style={{ margin: "0 0 0 32px" }}>
              You can skip this and add one later. Dashboards open without it,
              but their bots wait.
            </p>
          </AiStep>
        </section>
        <section className="ds-part" aria-label={PICK}>
          <PickStep head={<StepHead n={3} title={PICK} />} />
        </section>
      </div>
    </div>
  );
};
