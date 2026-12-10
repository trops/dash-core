/**
 * LeadOffers — the lead's suggestions for a dashboard (DASH-315, the
 * approved "Add · Option B: ask the lead" board): when the Planner's plan
 * only adds widgets you can have now and new bots to a dashboard you have,
 * its pieces show as cards in the chat instead of a plan to build —
 *   a widget: its preview lines, name, Installed, what it's
 *     set to, Preview on dashboard (a ghost in the first empty cell) and
 *     Add (Try with your data, its settings filled in from the plan);
 *   a bot: its name, what it does, See the bot and Add (the Add bot window
 *     with the lead's draft);
 * then "Or browse everything." (the gallery).
 *
 * The cards draw what the engine already sends: the plan's `dashboard`
 * ({ id, name }) and `pieces` (electron/bots/teamPlan.js: { kind:
 * "widget", source: "yours" | "ai-built", name, package,
 * component, settings, notes, sample } and { kind: "bot", source: "new",
 * name, instructions, tools }). Nothing here runs a model.
 */
import React, { useContext } from "react";
import {
  Button,
  Button2,
  Card,
  ChatMessage,
  StatusBadge,
  ThemeContext,
  useDashTokens,
} from "@trops/dash-react";
import { ComponentManager } from "../../ComponentManager";
import {
  openAddWidget,
  usePreviewGhost,
} from "../Dashboard/AddFlows/addFlowStore";
import { draftRows, openDraftInAddBot } from "./BotQuestionCards";

const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
// A widget's name as Dash shows it (WidgetSidebar's widgetTitle, without
// its drag-and-drop imports).
const titleOf = (key, w) =>
  (w && (w.displayName || w.name)) || String(key).split(".").pop();
// Widgets you have: a Registry one (to install) or a new one (to build)
// keeps the plan view, whose Yes installs, builds and places them.
const HAVE = new Set(["yours", "ai-built"]);

/**
 * The plan's pieces as offers, or null when it isn't an add-to-a-dashboard
 * plan: a dashboard you have, no questions, and only widgets you have
 * (yours, AI-built) and new bots — at least one widget.
 * Pure.
 * @returns {{ dashboard, widgets: object[], bots: object[] }|null}
 */
export function offerPieces(plan) {
  if (!plan || !plan.dashboard || plan.dashboard.id == null) return null;
  if (list(plan.questions).length) return null;
  const pieces = list(plan.pieces);
  const widgets = pieces.filter(
    (p) => p.kind === "widget" && HAVE.has(p.source),
  );
  const bots = pieces.filter((p) => p.kind === "bot" && p.source === "new");
  if (!widgets.length || widgets.length + bots.length !== pieces.length)
    return null;
  return { dashboard: plan.dashboard, widgets, bots };
}

/**
 * The widget a piece names, as Dash has it installed: same component (in
 * its package when it says), else the same name. Null: not installed (a
 * Registry one). Pure.
 */
export function pieceWidgetKey(componentMap, piece) {
  const map = componentMap || {};
  const keys = Object.keys(map).filter(
    (k) => map[k] && map[k].type === "widget",
  );
  const comp = String((piece && piece.component) || "").trim();
  if (comp) {
    const same = keys.filter((k) => k.split(".").pop() === comp);
    const inPkg = same.find(
      (k) => piece.package && map[k]._sourcePackage === piece.package,
    );
    if (inPkg || same[0]) return inPkg || same[0];
  }
  const name = String((piece && piece.name) || "")
    .trim()
    .toLowerCase();
  return keys.find((k) => titleOf(k, map[k]).toLowerCase() === name) || null;
}

/** The line under a widget offer: the lead's note, else its settings. */
export function offerLine(piece) {
  if (piece && piece.notes) return String(piece.notes);
  const s = (piece && piece.settings) || {};
  const parts = Object.entries(s)
    .filter(([, v]) => v !== "" && v != null)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`);
  return parts.join(" · ");
}

/** A bot offer's line: what its SOUL.md says it does. */
export function botLine(piece) {
  if (piece && piece.notes) return String(piece.notes);
  const what = draftRows(piece)[0][1];
  return what === "—" ? "" : what;
}

const Lines = ({ widths }) => {
  const { currentTheme = {} } = useContext(ThemeContext) || {};
  return widths.map((w, i) => (
    <span
      key={i}
      className={`block h-2 rounded ${currentTheme["bg-neutral-dark"] || ""}`}
      style={{ width: `${w}%` }}
    />
  ));
};

/** One suggested widget. */
export const WidgetOffer = ({ piece, workspaceId }) => {
  const t = useDashTokens();
  const [ghost, setGhost] = usePreviewGhost();
  const name = String(piece.name || "Widget");
  const previewing =
    !!ghost &&
    String(ghost.workspaceId) === String(workspaceId) &&
    ghost.name === name;
  const line = offerLine(piece);
  const add = () => {
    const key = pieceWidgetKey(ComponentManager.map(), piece);
    setGhost(null);
    openAddWidget(
      key
        ? {
            workspaceId,
            open: "configure",
            widgetKey: key,
            settings: piece.settings || null,
          }
        : { workspaceId, open: "gallery", query: name },
    );
  };
  return (
    <Card
      variant="outline"
      padding="p-0"
      rounded="rounded-xl"
      className="overflow-hidden w-full"
      testId="lead-offer-widget"
    >
      <div
        className={`h-16 box-border flex flex-col gap-1.5 px-2.5 py-2 border-b ${t.hairline} ${t.surface}`}
        aria-hidden="true"
      >
        <Lines widths={[85, 65, 75]} />
      </div>
      <div className="flex flex-col gap-1.5 px-3 py-2.5">
        <div className="flex flex-row items-center justify-between gap-2">
          <strong className={`text-sm ${t.text}`}>{name}</strong>
          <StatusBadge
            dot={false}
            size="sm"
            state="success"
            label="Installed"
          />
        </div>
        {line ? <span className={`text-xs ${t.muted}`}>{line}</span> : null}
        <div className="flex flex-row flex-wrap items-center gap-2">
          <Button2
            size="sm"
            title="Preview on dashboard"
            onClick={() =>
              setGhost(
                previewing
                  ? null
                  : { workspaceId, name, lines: list(piece.sample) },
              )
            }
          />
          <Button
            size="sm"
            title="Add"
            ariaLabel={`Add ${name}`}
            onClick={add}
          />
        </div>
      </div>
    </Card>
  );
};

/** One suggested bot. */
export const BotOffer = ({ piece, workspaceId }) => {
  const t = useDashTokens();
  const name = String(piece.name || "New bot");
  const line = botLine(piece);
  const open = () => openDraftInAddBot(piece, workspaceId);
  return (
    <Card
      variant="outline"
      padding="px-3 py-2.5"
      rounded="rounded-xl"
      className="w-full"
      testId="lead-offer-bot"
    >
      <div className="flex flex-col gap-1.5">
        <strong className={`text-sm ${t.text}`}>{name}</strong>
        {line ? <span className={`text-xs ${t.muted}`}>{line}</span> : null}
        <div className="flex flex-row flex-wrap items-center gap-2">
          <Button2 size="sm" title="See the bot" onClick={open} />
          <Button
            size="sm"
            title="Add"
            ariaLabel={`Add ${name}`}
            onClick={open}
          />
        </div>
      </div>
    </Card>
  );
};

/** The offers, then "Or browse everything." */
export const LeadOffers = ({ offers }) => {
  const t = useDashTokens();
  const workspaceId = offers.dashboard.id;
  return (
    <div className="flex flex-col gap-2.5 w-full" data-testid="lead-offers">
      {offers.widgets.map((p, i) => (
        <WidgetOffer key={`w${i}`} piece={p} workspaceId={workspaceId} />
      ))}
      {offers.bots.map((p, i) => (
        <BotOffer key={`b${i}`} piece={p} workspaceId={workspaceId} />
      ))}
      <ChatMessage role="reply">
        <span>
          {"Or "}
          <button
            type="button"
            className={`underline cursor-pointer ${t.accent}`}
            onClick={() => openAddWidget({ workspaceId, open: "gallery" })}
          >
            browse everything
          </button>
          .
        </span>
      </ChatMessage>
    </div>
  );
};

/**
 * What the Lead conversation draws for a plan that only adds things to a
 * dashboard (chatSteps): whether its offers are on, and the cards under
 * the lead's answer.
 */
export function leadOfferCards({
  wp,
  wizardOn = false,
  reuseOn = false,
  botCards = false,
  next = null,
}) {
  const offers =
    !!wp && !!wp.plan && !wizardOn && !reuseOn && !botCards
      ? offerPieces(wp.plan)
      : null;
  const offerCard = (api) => {
    if (!offers || wp.build || (api && api.busy) || next === "lost")
      return null;
    return <LeadOffers offers={offers} />;
  };
  return { offers: !!offers, offerCard };
}

export default LeadOffers;
