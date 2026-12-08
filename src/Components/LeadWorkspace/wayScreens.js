/**
 * wayScreens — making a bot or a dashboard, the way picked on its own
 * screen (split from LeadWorkspace, DASH-291): where a bot goes, the
 * registry, a copy, a file; and the "goes on" line with ← Back.
 *
 * @param {object} ctx  the conversation's state and actions
 *   (useLeadWorkspace)
 * @returns {{ wayView, goesOn, backToWays }}
 */
import React from "react";
import { scheduleLabel } from "../Create/planChecklist";
import {
  CopyPicker,
  GoesOn,
  WayActions,
  WayScreen,
  WherePicker,
} from "./MakeWays";
import { RegistryBrowse } from "../Bots/RegistryBrowse";
import { RegistryOutput } from "./RegistryOutput";
import { TeamImportReview } from "../Bots/TeamImportReview";

/** A bot in Copy one of your bots: what it does, and when it runs. */
function botLine(b) {
  const what = String((b && b.instructions) || "")
    .replace(/\s+/g, " ")
    .trim();
  const short = what.length > 80 ? `${what.slice(0, 79)}…` : what;
  const cron = b && b.schedules && b.schedules[0] && b.schedules[0].cron;
  const when = cron ? scheduleLabel(cron) : "when you run it";
  return [short, when].filter(Boolean).join(" · ");
}

export function wayScreens(ctx) {
  const {
    botGroups,
    botTarget,
    changeWhere,
    confirmWhere,
    copyPickedBot,
    copyPickedDashboard,
    copying,
    installReviewed,
    installed,
    installing,
    leaveWay,
    makingReq,
    muted,
    onClose,
    onDuplicateDashboard,
    pickRegistryBot,
    pickRegistryDashboard,
    review,
    savedDashboards,
    setReview,
    setWayError,
    setWayPicked,
    setWayQuery,
    setWherePick,
    strong,
    way,
    wayError,
    wayPicked,
    wayQuery,
    ways,
    wherePick,
  } = ctx;
  // Making a bot or a dashboard: the way picked, on its own screen.
  const makingBot = !!makingReq && makingReq.kind === "bot";
  const backToWays = () => leaveWay(null);
  const askAiInstead = () => leaveWay("ai");
  const wayErrorLine = wayError ? (
    <span
      className={`text-sm ${muted}`}
      role="status"
      data-testid="make-way-error"
    >
      {wayError}
    </span>
  ) : null;
  const goesOn = makingBot ? (
    <GoesOn
      target={botTarget}
      onChange={installed || installing ? null : changeWhere}
    />
  ) : null;
  let wayView = null;
  if (ways && way && way !== "ai") {
    const screen = (props, children) => (
      <WayScreen
        onBack={backToWays}
        onAskAi={askAiInstead}
        testId={`make-way-${way}`}
        {...props}
      >
        {children}
      </WayScreen>
    );
    if (way === "where") {
      wayView = screen(
        {
          title: "Where should the bot go?",
          footer: (
            <WayActions
              primary="Continue"
              disabled={!wherePick}
              onPrimary={confirmWhere}
            />
          ),
        },
        <WherePicker
          dashboards={savedDashboards}
          picked={wherePick}
          onPick={setWherePick}
        />,
      );
    } else if (installed) {
      const n = installed.bots.length;
      const first = installed.bots[0];
      wayView = screen(
        {
          title: `${installed.name} is installed`,
          goesOn,
          footer: first ? (
            <WayActions
              primary="Open it"
              onPrimary={() => {
                window.dispatchEvent(
                  new CustomEvent("dash:open-bot", {
                    detail: { botId: first.id, tab: "activity" },
                  }),
                );
                onClose();
              }}
            />
          ) : null,
        },
        <div className="flex flex-col gap-2" data-testid="make-installed">
          <span className={`text-sm ${strong}`}>
            {`Added ${n} paused bot${n === 1 ? "" : "s"}. Turn ${
              n === 1 ? "it" : "them"
            } on when you're ready.`}
          </span>
          {installed.skipped && installed.skipped.length ? (
            <div className="flex flex-col gap-1">
              <span className={`text-xs ${muted}`}>Not set up:</span>
              {installed.skipped.map((t) => (
                <span key={t} className={`text-xs ${muted}`}>
                  {t}
                </span>
              ))}
            </div>
          ) : null}
        </div>,
      );
    } else if (review) {
      wayView = screen(
        {
          title: way === "file" ? "A bot file" : "A bot from the registry",
          goesOn,
        },
        <TeamImportReview
          key={review.previewId || review.fileName || "review"}
          preview={review}
          installing={installing}
          error={wayError}
          noDashboard={!!(botTarget && botTarget.none)}
          onInstall={installReviewed}
          onCancel={() => {
            setWayError(null);
            if (way === "file") backToWays();
            else setReview(null);
          }}
        />,
      );
    } else if (way === "registry" && makingBot) {
      wayView = screen(
        { title: "A bot from the registry", goesOn },
        <>
          {wayErrorLine}
          <RegistryBrowse
            embedded
            onPick={pickRegistryBot}
            onClose={backToWays}
          />
        </>,
      );
    } else if (way === "registry") {
      wayView = screen(
        { title: "A dashboard from the registry" },
        <>
          <span className={`text-sm ${muted}`}>
            Use this turns it into a plan in this conversation — you adjust it
            with the Dash team, and nothing is installed until you say yes.
          </span>
          <RegistryOutput onUse={pickRegistryDashboard} />
        </>,
      );
    } else if (way === "copy" && makingBot) {
      wayView = screen(
        {
          title: "Copy one of your bots",
          goesOn,
          footer: (
            <WayActions
              primary="Copy and open the form"
              disabled={!wayPicked}
              onPrimary={copyPickedBot}
            />
          ),
        },
        <CopyPicker
          intro="Pick one to start from. The copy is its own bot — changing one never changes the other — and you can change anything before it's saved."
          searchLabel="Search your bots"
          query={wayQuery}
          onQuery={setWayQuery}
          groups={botGroups.map((g) => ({
            label: g.label,
            items: g.bots.map((b) => ({
              id: b.id,
              title: b.name,
              meta: botLine(b),
            })),
          }))}
          pickedId={wayPicked}
          onPick={setWayPicked}
          note="Leads and the Dash team aren't listed — each dashboard has its own lead."
          empty="No bots to copy yet."
        />,
      );
    } else if (way === "copy") {
      const q = wayQuery.trim().toLowerCase();
      wayView = screen(
        {
          title: "Copy one of your dashboards",
          footer: (
            <WayActions
              primary={copying ? "Copying…" : "Copy and open it"}
              disabled={!wayPicked || copying || !onDuplicateDashboard}
              onPrimary={copyPickedDashboard}
            />
          ),
        },
        <>
          {wayErrorLine}
          <CopyPicker
            intro="Pick one to start from. The copy is its own dashboard with the same widgets and layout; its bots stay with the original — copy them with Add bot."
            searchLabel="Search your dashboards"
            query={wayQuery}
            onQuery={setWayQuery}
            groups={[
              {
                label: "",
                items: savedDashboards
                  .filter((d) => !q || d.name.toLowerCase().includes(q))
                  .map((d) => ({
                    id: d.id,
                    title: d.name,
                    meta: d.bots
                      ? `${d.bots} bot${d.bots === 1 ? "" : "s"}`
                      : "No bots",
                  })),
              },
            ].filter((g) => g.items.length)}
            pickedId={wayPicked}
            onPick={setWayPicked}
            empty="No dashboards to copy yet."
          />
        </>,
      );
    }
  }
  return { wayView, goesOn, backToWays };
}

export default wayScreens;
