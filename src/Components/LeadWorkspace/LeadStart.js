import React from "react";
import {
  Button2,
  Button3,
  ChatComposer,
  ChatMessage,
  FontAwesomeIcon,
  SelectableCard,
} from "@trops/dash-react";
import { START_FROM, waysFor } from "./workspaceStart";
import { KIND_CARDS } from "../Create/createModel";
import { RailSuggestions } from "../PlannerRail/RailComposer";
import { RAIL_STARTERS } from "../PlannerRail/plannerRailView";
import { usePictureInput } from "./pictureInput";

/**
 * LeadStart — a new conversation's start (split from LeadWorkspace,
 * DASH-291): who this is, starters, what the team can make, Or start from,
 * and the reply box.
 *
 * @param {object} ws  the conversation's state and actions (useLeadWorkspace)
 */
export const LeadStart = ({ ws }) => {
  const {
    aboutJob,
    ask,
    backToWays,
    composer,
    contact,
    draft,
    editByHand,
    fieldBg,
    goesOn,
    hairline,
    link,
    making,
    makingShown,
    muted,
    seedError,
    selectedBg,
    setDraft,
    start,
    startFrom,
    startMaking,
    startsHere,
    strong,
    ways,
  } = ws;
  // The rail (DASH-291): two cards a row, Or start from across it.
  const inRail = ws.layout === "rail" && ws.narrow;
  // The Create window (release 8, mark 64): five equal kind cards, no
  // examples, caption or Or start from; ← Back is Create's.
  const create = ws.layout === "create";
  const backShown = create
    ? !!ws.onBack && makingShown && !making.cell
    : !!ways;
  const onBackClick = create ? ws.onBack : backToWays;
  // Its composer is the story's (DASH-292): "Message <lead>", Send, and
  // the suggestion chips over it.
  const railBox = ws.layout === "rail";
  const name = contact ? contact.name : "Planner";
  const pics = usePictureInput(!!contact);
  const sendDraft = () => {
    if (!pics.waiting) ask(draft, pics.take());
  };
  return (
    <div className="relative flex-1 min-h-0 flex flex-col" {...pics.dropProps}>
      {pics.overlay}
      <div
        className={`flex-1 min-h-0 overflow-y-auto flex flex-col ${
          railBox ? "px-4 py-2" : "px-6 py-6"
        }`}
      >
        <div
          className={`flex flex-col ${create ? "w-full" : "max-w-5xl"} ${
            railBox ? "gap-3" : create ? "gap-4" : "gap-4 my-auto"
          }`}
          // Create's one centred column, 720 at most (the board's).
          style={create ? { maxWidth: 720, margin: "0 auto" } : undefined}
          data-testid="workspace-start"
        >
          {backShown ? (
            <div>
              <Button3 size="sm" title="← Back" onClick={onBackClick} />
            </div>
          ) : null}
          {railBox ? (
            // The rail (DASH-308, the Main board): the lead says what it
            // does, as its first message; suggestions sit over the box.
            <>
              {ways ? goesOn : null}
              <ChatMessage role="reply" avatar={false} testId="rail-lead-hello">
                {start.text}
              </ChatMessage>
            </>
          ) : (
            <>
              <span className={`text-2xl font-semibold ${strong}`}>
                {start.title}
              </span>
              {ways ? goesOn : null}
              <span className={`text-sm ${muted}`}>{start.text}</span>
            </>
          )}
          {seedError ? (
            <span
              className={`text-sm ${muted}`}
              role="status"
              data-testid="workspace-seed-error"
            >
              {seedError}
            </span>
          ) : null}
          {start.starters.length && !railBox ? (
            <div className="flex flex-row flex-wrap gap-2">
              {start.starters.map((s) => (
                <Button2 key={s} size="sm" title={s} onClick={() => ask(s)} />
              ))}
            </div>
          ) : null}
          {/* What the team can make: its example goes in the box,
                      to change before asking (one place to start, frame 1). */}
          {create && start.kinds ? (
            <div
              className="grid gap-3"
              style={{
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gridAutoRows: "1fr",
              }}
              data-testid="create-kinds"
            >
              {KIND_CARDS.map((k) => (
                <SelectableCard
                  key={k.kind}
                  align="start"
                  className="h-full"
                  icon={<FontAwesomeIcon icon={k.icon} className="h-4 w-4" />}
                  label={k.title}
                  description={k.hint}
                  onSelect={() => ws.onPickKind && ws.onPickKind(k.kind)}
                />
              ))}
            </div>
          ) : start.kinds ? (
            <div className="flex flex-col gap-2">
              <div
                className="flex flex-row flex-wrap gap-3"
                data-testid="workspace-make-kinds"
              >
                {start.kinds.map((k) => (
                  <button
                    key={k.kind}
                    type="button"
                    aria-label={
                      waysFor(k.kind)
                        ? `${k.title}. ${k.hint}`
                        : `${k.title}. ${k.hint}. Example: ${k.example}`
                    }
                    onClick={() => {
                      // A dashboard or a bot: its ways first.
                      if (waysFor(k.kind)) {
                        startMaking(k.kind);
                        return;
                      }
                      setDraft(k.example);
                      if (composer.current) composer.current.focus();
                    }}
                    style={inRail ? { width: "calc(50% - 6px)" } : undefined}
                    className={`${inRail ? "" : "w-44"} flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left ${hairline}`}
                  >
                    <span
                      className={`flex items-center justify-center h-8 w-8 rounded-lg ${fieldBg} dr-role-well ${strong}`}
                      aria-hidden="true"
                    >
                      <FontAwesomeIcon icon={k.icon} className="h-4 w-4" />
                    </span>
                    <span className={`text-sm font-semibold ${strong}`}>
                      {k.title}
                    </span>
                    <span className={`text-xs ${muted}`}>{k.hint}</span>
                    <span className={`text-xs ${link}`}>“{k.example}”</span>
                  </button>
                ))}
              </div>
              <span className={`text-xs ${muted}`}>
                A dashboard or a bot shows the ways to make it; the others put
                their example in the box — then change it to what you want.
              </span>
            </div>
          ) : null}
          {/* Or start from (frame 13, in the middle since one place
                      to start): New Dashboard keeps its own, no widget. */}
          {startsHere && !create ? (
            <div
              className="flex flex-col gap-2 pt-2"
              data-testid="workspace-start-from"
            >
              <span className={`text-xs ${muted}`}>Or start from</span>
              <div className="flex flex-row flex-wrap gap-3">
                {START_FROM.map((s) => (
                  <button
                    key={s.kind}
                    type="button"
                    aria-label={`${s.title}. ${s.sub}`}
                    onClick={() => startFrom(s.kind)}
                    className={`${inRail ? "w-full" : "w-60"} flex flex-row items-start gap-3 rounded-xl border p-3 text-left ${hairline} ${selectedBg}`}
                  >
                    <span
                      className={`flex-shrink-0 flex items-center justify-center h-8 w-8 rounded-lg ${fieldBg} dr-role-well ${strong}`}
                      aria-hidden="true"
                    >
                      <FontAwesomeIcon icon={s.icon} className="h-4 w-4" />
                    </span>
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className={`text-sm font-semibold ${strong}`}>
                        {s.title}
                      </span>
                      <span className={`text-xs ${muted}`}>{s.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {/* Change with AI (release 6c): the Widget Builder, by
                      hand, as Create › Change offered. */}
          {makingShown && making.widget ? (
            <div>
              <Button3
                size="sm"
                title="Edit the code yourself"
                onClick={editByHand}
              />
            </div>
          ) : null}
        </div>
      </div>
      {/* In Create the box sits in the content's column (the board). */}
      <div
        className="flex-shrink-0 w-full"
        style={create ? { maxWidth: 720, margin: "0 auto" } : undefined}
      >
        <ChatComposer
          ref={composer}
          ariaLabel={
            railBox
              ? `Message ${name}`
              : contact
                ? `Ask ${contact.name}`
                : "Ask"
          }
          value={draft}
          onChange={(v) => setDraft(v)}
          onSend={sendDraft}
          leading={pics.button}
          ready={pics.ready}
          placeholder={railBox ? "Message the lead" : "Reply"}
          hint={null}
          sendLabel={railBox ? "Send" : "Ask"}
          above={
            <>
              {railBox ? (
                <RailSuggestions
                  items={
                    aboutJob
                      ? aboutJob.questions
                      : start.starters.length
                        ? start.starters
                        : RAIL_STARTERS
                  }
                  onPick={(t) => ask(t)}
                />
              ) : null}
              {pics.strip}
            </>
          }
          rows={railBox ? 1 : undefined}
          className="flex-shrink-0"
        />
      </div>
    </div>
  );
};

export default LeadStart;
