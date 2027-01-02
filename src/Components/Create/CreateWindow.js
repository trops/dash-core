import React, { useEffect, useRef, useState } from "react";
import { Button2, Button3, Modal, SettingsModal } from "@trops/dash-react";
import { useConfigTokens } from "../Dashboard/ConfigListRow";
import { LeadWorkspace } from "../LeadWorkspace/LeadWorkspace";
import { GoesOn } from "../LeadWorkspace/MakeWays";
import { NewBotModal } from "../Bots/NewBotModal";
import { NewThemeModal } from "../Theme/NewTheme/NewThemeModal";
import { TeamImportReview } from "../Bots/TeamImportReview";
import { botCopy } from "../Bots/botCopy";
import { getWidgetBuilderRenderer } from "../../utils/widgetBuilderRenderer";
import { useRegistryAuthGate } from "../../hooks/useRegistryAuthGate";
import { CreateRegistry } from "./CreateRegistry";
import {
  BlankDashboard,
  BlankSkill,
  CreateScreen,
  CreateWays,
  DoneScreen,
  WhereScreen,
} from "./CreateScreens";
import { CopyWay } from "./CreateCopy";
import { CheckMaking } from "./CheckMaking";
import { forText as checkForText } from "../Checks/checkLibraryView";
import { FileWay, WidgetFileWay } from "./CreateFile";
import {
  CREATE_KINDS,
  botWays,
  createTitle,
  createWays,
  kindWhat,
} from "./createModel";
import { BotKind, NoAiBot } from "./NoAiBot";
import { useNoAiBot } from "./useNoAiBot";
import { XL_HEIGHT, XL_WIDTH } from "../../utils/windowSize";

// The New bot window's size (BotPageModal, DASH-287): the board's 1160 × 844.
const WINDOW_WIDTH = XL_WIDTH;
const WINDOW_HEIGHT = XL_HEIGHT;
const EMPTY = [];

const botsApi = () =>
  (typeof window !== "undefined" && window.mainApi && window.mainApi.bots) ||
  null;

/** The door's making, when it's one Create makes. */
function doorMaking(request) {
  const m = request && request.making;
  return m && CREATE_KINDS.includes(m.kind) ? m : null;
}

/**
 * CreateWindow — one focused window for making a dashboard, bot, widget,
 * theme or skill (lead-workspace release 8, screen map marks 64–76). A
 * title ("Create", then "Making a bot"…) and ✕; no lead tabs, Pause all,
 * lead picker or Recents. The first screen is the kinds and the Reply /
 * Ask box (LeadWorkspace layout "create"); a kind shows its ways; every
 * way opens here and ends on its made screen with only Done.
 *
 * @param {{ making?: { kind, from?, target? }, cell?, draft?, way?,
 *   registryRef?, onMade?: (bot) => void, seq }} request  the door: what's
 *   made (a bot's `registryRef` opens that package's review; DASH-334), (its
 *   ways), an empty cell (Ask AI for that cell, with that dashboard's
 *   lead), words for the box, and who hears the bot it makes (a Workflow
 *   step, DASH-321)
 * @param {() => void} onClose
 * @param {object[]} dashboards  the user's dashboards
 * @param {(ws) => void} onOpenDashboard  opens a dashboard (an installed or
 *   imported one, on Done)
 * @param {(name) => Promise<{ workspace }>} onCreateDashboard  a blank one
 *   with its name (opens in the editor behind Create)
 * @param {(ws) => Promise<object>} onDuplicateDashboard  a copy, saved and
 *   opened behind Create
 * @param {number} menuId  where an imported dashboard goes
 * @param {object} leadProps  LeadWorkspace's doors (open a page, a built
 *   dashboard, the theme editor, Settings…); each closes Create first
 */
export const CreateWindow = ({
  request,
  onClose,
  dashboards = EMPTY,
  onOpenDashboard = null,
  onCreateDashboard = null,
  onDuplicateDashboard = null,
  menuId = 1,
  leadProps = {},
}) => {
  const { muted } = useConfigTokens();
  const door = doorMaking(request);
  const cell =
    request && request.cell && request.cell.gridItemId != null
      ? request.cell
      : null;
  const [kind, setKind] = useState(door ? door.kind : cell ? "widget" : null);
  const [way, setWay] = useState(() =>
    // A check's door can open on a way (Change with AI…: Describe it).
    door && door.kind === "check" && door.way
      ? door.way
      : cell ||
          (request && request.way === "ai") ||
          (request && typeof request.draft === "string" && request.draft.trim())
        ? "ai"
        : (door && request.way) || null,
  );
  const [target, setTarget] = useState(
    door && door.kind === "bot" && door.target ? door.target : null,
  );
  // A conversation starts fresh after ← Back.
  const [aiKey, setAiKey] = useState(0);
  // After Where it goes: what the pick goes on to, and where to come back.
  const [pending, setPending] = useState(null);
  const [whereBack, setWhereBack] = useState(null);
  // A blank bot's form: a copy's values, when it's a copy.
  const [form, setForm] = useState(null);
  // A bot package or file being reviewed: { review, source, error, busy }.
  const [botReview, setBotReview] = useState(null);
  const [made, setMade] = useState(null);
  // Uses AI, or No AI (TEAM-018 AC38), and the words an AI bot starts from.
  const [botKind, setBotKind] = useState("ai");
  const [aiWords, setAiWords] = useState("");
  const [bots, setBots] = useState(EMPTY);
  const formCancel = useRef(null);
  // The Widget Builder (a blank widget): its leave guard (unsaved work), and
  // whether it's finishing — its install is told by dash:widget-installed
  // just after it closes, so the made screen can follow.
  const builderGuard = useRef(null);
  const [builderOpened, setBuilderOpened] = useState(false);
  const [builderClosing, setBuilderClosing] = useState(false);
  const { ensureAuthed, authGate } = useRegistryAuthGate();

  useEffect(() => {
    const b = botsApi();
    if (!b || !b.list) return undefined;
    let gone = false;
    Promise.resolve(b.list())
      .then((list) => {
        if (!gone) setBots(Array.isArray(list) ? list : EMPTY);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);

  const close = () => onClose();
  useEffect(() => {
    if (!builderOpened) return undefined;
    const onInstalled = (e) => {
      const id = String((e && e.detail && e.detail.widgetName) || "");
      const name = id.split(/[/.]/).filter(Boolean).pop() || "Your widget";
      setMade({ name, installed: true });
      setBuilderClosing(false);
    };
    window.addEventListener("dash:widget-installed", onInstalled);
    return () =>
      window.removeEventListener("dash:widget-installed", onInstalled);
  }, [builderOpened]);
  // Closed without installing: Create closes (after a moment for the
  // install's own finish to say otherwise).
  useEffect(() => {
    if (!builderClosing || made) return undefined;
    const t = setTimeout(onClose, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builderClosing, made]);
  // ← Back and ✕ wait for the builder's own "leave without saving?".
  const guarded = (fn) => async () => {
    const g = builderGuard.current;
    if (way === "blank" && kind === "widget" && !made && g) {
      const ok = await g();
      if (!ok) return;
    }
    fn();
  };
  // A door out of the conversation (a page, a built dashboard, Settings):
  // Create steps aside first, so what it opens shows.
  const leaving = (fn) =>
    typeof fn === "function"
      ? (...args) => {
          onClose();
          fn(...args);
        }
      : null;

  const targetId =
    target && !target.none && target.id != null ? String(target.id) : null;
  const noAi = useNoAiBot(targetId);
  const making = kind
    ? {
        kind,
        from: door && door.kind === kind ? door.from : "create",
        ...(kind === "bot" && target ? { target } : {}),
      }
    : null;

  // The bot a door hears (a Workflow step's, DASH-321): the full bot.
  const tellMade = async (bot) => {
    if (!request || typeof request.onMade !== "function" || !bot) return;
    let full = bot;
    const b = botsApi();
    if (b && b.list && !(bot.instructions || bot.workspaceId !== undefined)) {
      try {
        const list = await b.list();
        full = (list || []).find((x) => x && x.id === bot.id) || bot;
      } catch (_e) {
        full = bot;
      }
    }
    request.onMade(full);
  };

  const toWays = () => {
    setWay(null);
    setPending(null);
    setForm(null);
    setBotReview(null);
  };
  const toKinds = () => {
    toWays();
    setKind(null);
    setAiKey((k) => k + 1);
  };
  const askAi = (words = "") => {
    setAiWords(typeof words === "string" ? words : "");
    setPending(null);
    setForm(null);
    setBotReview(null);
    setAiKey((k) => k + 1);
    setWay("ai");
  };
  // Pick first, where second: a bot whose dashboard isn't known asks where
  // after the pick (John, 2026-12-14).
  const thenWhere = (next) => {
    if (kind === "bot" && !target) {
      setPending(() => next);
      setWhereBack(way);
      setWay("where");
      return;
    }
    next(target);
  };
  const changeWhere = () => {
    setPending(null);
    setWhereBack(way);
    setWay("where");
  };
  const chooseWhere = (t) => {
    setTarget(t);
    const next = pending;
    setPending(null);
    if (next) next(t);
    else setWay(whereBack);
  };
  const goesOn =
    kind === "bot" && target ? (
      <GoesOn target={target} onChange={changeWhere} />
    ) : null;

  // A No AI bot: described, or its steps picked (NoAiBot).
  const makeNoAi = (screen) => {
    noAi.go(screen);
    setWay("no-ai");
  };
  const describeInstead = () => makeNoAi("describe");
  const saveNoAi = () =>
    thenWhere(async (t) => {
      const tid = t && !t.none && t.id != null ? String(t.id) : null;
      setWay("no-ai");
      noAi.setError(null);
      try {
        const saved = await botsApi().save({
          ...noAi.record(),
          workspaceId: tid,
        });
        if (!saved || saved.error)
          throw new Error((saved && saved.error) || "The bot wasn't saved.");
        await tellMade(saved);
        madeIt({ name: saved.name, installed: false, bots: 1 });
      } catch (e) {
        noAi.setError((e && e.message) || "The bot wasn't saved.");
      }
    });

  const pickWay = (w) => {
    if (kind === "bot" && botKind === "none" && (w === "ai" || w === "steps")) {
      makeNoAi(w === "ai" ? "describe" : "steps");
      return;
    }
    if (w === "ai") {
      askAi();
      return;
    }
    // A blank widget with no Widget Builder in this host: the builder the
    // old way (widgetBuilderRenderer's contract).
    if (kind === "widget" && w === "blank" && !getWidgetBuilderRenderer()) {
      window.dispatchEvent(new CustomEvent("dash:open-widget-builder"));
      onClose();
      return;
    }
    setForm(null);
    setBotReview(null);
    if (kind === "widget" && w === "blank") setBuilderOpened(true);
    setWay(w);
  };

  // ---- a bot package or file: today's review, then install -------------
  const reviewRegistryBot = async (ref) => {
    const b = botsApi();
    if (!b || !b.previewRegistryInstall) return;
    let r;
    try {
      r = (await b.previewRegistryInstall(targetId, ref)) || {};
      if (r.authRequired) {
        const ok = await ensureAuthed({
          message: "Sign in to the Dash registry to install.",
        });
        if (!ok) return;
        r = (await b.previewRegistryInstall(targetId, ref)) || {};
      }
    } catch (e) {
      r = { error: (e && e.message) || "That package couldn't be opened." };
    }
    if (r.error) {
      setBotReview({ error: [r.error, ...(r.errors || [])].join(" ") });
      return;
    }
    setBotReview({ review: r, source: "registry" });
  };
  // A registry bot ticked in Dashboard settings › Team's Add bots window
  // (DASH-334, `registryRef`): its review opens here, for that dashboard.
  const registryRef =
    request && kind === "bot" && request.registryRef
      ? request.registryRef
      : null;
  const reviewedRef = useRef(null);
  useEffect(() => {
    if (!registryRef || reviewedRef.current === registryRef) return;
    reviewedRef.current = registryRef;
    setWay("registry");
    reviewRegistryBot(registryRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registryRef]);
  const chooseBotFile = async () => {
    const b = botsApi();
    if (!b || !b.previewTeamImport) return;
    let r;
    try {
      r = (await b.previewTeamImport(targetId)) || {};
    } catch (e) {
      r = { error: (e && e.message) || "That file couldn't be read." };
    }
    if (r.canceled) return;
    if (r.error) {
      setBotReview({ error: [r.error, ...(r.errors || [])].join(" ") });
      return;
    }
    setBotReview({ review: r, source: "file" });
  };
  const installBots = (choices, roles = null, values = null) =>
    thenWhere(async (t) => {
      const b = botsApi();
      const rv = botReview && botReview.review;
      if (!b || !rv) return;
      const tid = t && !t.none && t.id != null ? String(t.id) : null;
      setWay(botReview.source === "file" ? "file" : "registry");
      setBotReview((x) => ({ ...x, busy: true, error: null }));
      try {
        const r =
          (rv.previewId
            ? await b.installFromRegistry(
                tid,
                rv.previewId,
                choices,
                roles,
                ...(values ? [values] : []),
              )
            : await b.installTeam(
                tid,
                rv.manifest,
                choices,
                roles,
                ...(values ? [values] : []),
              )) || {};
        if (r.error) {
          setBotReview((x) => ({
            ...x,
            busy: false,
            error: [r.error, ...(r.errors || [])].join(" "),
          }));
          return;
        }
        const list = r.installed || [];
        if (list[0]) await tellMade(list[0]);
        setMade({
          name: (rv.manifest && rv.manifest.name) || "It",
          installed: true,
          bots: list.length || 1,
          skipped: (r.unwired || []).filter((x) => typeof x === "string"),
        });
      } catch (e) {
        setBotReview((x) => ({
          ...x,
          busy: false,
          error: (e && e.message) || "It couldn't be installed.",
        }));
      }
    });

  const finish = () => {
    if (made && made.open && made.workspace && onOpenDashboard)
      onOpenDashboard(made.workspace);
    onClose();
  };
  const madeIt = (m) => setMade(m);

  // ---- the title bar ---------------------------------------------------
  const plainTitle = (
    <SettingsModal.Title
      padding="px-5 py-4"
      closeIconSize="h-[13px] w-[13px]"
      title={createTitle(kind)}
      onClose={close}
    />
  );
  const backTitle = (status) => (
    <SettingsModal.Title
      padding="px-5 py-4"
      closeIconSize="h-[13px] w-[13px]"
      avatar={<Button3 size="sm" title="← Back" onClick={guarded(toWays)} />}
      title={createTitle(kind)}
      status={status}
      onClose={guarded(close)}
    />
  );

  // ---- the body --------------------------------------------------------
  const ways =
    kind === "bot" ? botWays(botKind) : kind ? createWays(kind) : null;
  const wayInfo =
    ways && way ? ways.from.find((x) => x.way === way) || null : null;
  let title = plainTitle;
  let body = null;
  let wholeForm = false;

  if (made) {
    body = (
      <DoneScreen
        kind={kind}
        made={{ ...made, name: made.name }}
        onDone={finish}
      />
    );
  } else if (kind === "check") {
    // Making a check (DASH-350): its ways, each ending in Save check.
    const checkDoor = door && door.kind === "check" ? door : {};
    const step = checkDoor.step || null;
    body = (
      <CheckMaking
        way={way === "ai" ? "describe" : way}
        onWay={setWay}
        onBack={toKinds}
        making={checkDoor}
        forText={checkForText(checkDoor)}
        onSaved={(check) => {
          if (request && typeof request.onCheckMade === "function")
            request.onCheckMade(check);
          madeIt({
            name: check.name,
            title: `${check.name} is saved`,
            text: step
              ? `Its page is open in ${step.workflow || "the workflow"}: click Add check there to put it on ${step.botName || "the bot"}. It's in Settings › Workflow checks too, for any other workflow.`
              : "It's in Settings › Workflow checks. Pick it on any workflow's check step.",
          });
        }}
        onInstalled={(p) =>
          madeIt({
            name: p.ref,
            installed: true,
            text: "Its checks are under From packages in Settings › Workflow checks. Pick one on any workflow's check step.",
          })
        }
      />
    );
  } else if (!kind || way === "ai") {
    // A door's words go in the box of its first conversation only.
    const words =
      request &&
      typeof request.draft === "string" &&
      request.draft &&
      aiKey === 0
        ? { draft: request.draft }
        : aiWords
          ? { draft: aiWords }
          : {};
    const leadRequest = !kind
      ? { key: "role:dashlead", seq: aiKey, ...words }
      : cell
        ? { cell, seq: aiKey, way: "ai", ...words }
        : { key: "role:dashlead", seq: aiKey, making, way: "ai", ...words };
    body = (
      <div className="flex-1 min-h-0 flex flex-col" data-testid="create-ai">
        <LeadWorkspace
          key={`${kind || "kinds"}-${aiKey}`}
          layout="create"
          request={leadRequest}
          onClose={close}
          onPickKind={(k) => {
            setKind(k);
            setWay(null);
          }}
          onBack={
            !kind ? () => setAiKey((k) => k + 1) : cell ? null : () => toWays()
          }
          dashboards={dashboards}
          onDuplicateDashboard={onDuplicateDashboard}
          // A bot its build saves (Ask AI): the door hears it, as with the
          // blank bot — a Workflow step places it (DASH-321).
          onBotMade={tellMade}
          onOpenPage={leaving(leadProps.onOpenPage)}
          onOpenDashboard={leaving(leadProps.onOpenDashboard)}
          onOpenThemeEditor={leaving(leadProps.onOpenThemeEditor)}
          onPublishTheme={leaving(leadProps.onPublishTheme)}
          onStartWithoutAi={leaving(leadProps.onStartWithoutAi)}
          onOpenSettings={leaving(leadProps.onOpenSettings)}
        />
      </div>
    );
  } else if (!way) {
    body = (
      <CreateWays
        ways={ways}
        goesOn={
          kind === "bot" ? (
            <BotKind goesOn={goesOn} value={botKind} onChange={setBotKind} />
          ) : (
            goesOn
          )
        }
        onBack={toKinds}
        onPick={pickWay}
      />
    );
  } else if (way === "no-ai") {
    body = (
      <NoAiBot
        state={noAi}
        goesOn={goesOn}
        onBack={toWays}
        onSave={saveNoAi}
        onUseAi={(words) => {
          setBotKind("ai");
          askAi(words);
        }}
      />
    );
  } else if (way === "where") {
    body = (
      <WhereScreen
        dashboards={dashboards}
        bots={bots}
        onBack={() => {
          setPending(null);
          setWay(whereBack);
        }}
        onAskAi={askAi}
        onChoose={chooseWhere}
      />
    );
  } else if (
    kind === "bot" &&
    (way === "registry" || way === "file") &&
    botReview &&
    botReview.review
  ) {
    body = (
      <CreateScreen
        title={wayInfo ? wayInfo.title : "A bot"}
        onBack={() => setBotReview(null)}
        onAskAi={askAi}
        goesOn={goesOn}
        testId="create-bot-review"
      >
        <TeamImportReview
          key={
            botReview.review.previewId || botReview.review.fileName || "review"
          }
          preview={botReview.review}
          installing={!!botReview.busy}
          error={botReview.error || null}
          noDashboard={!!(target && target.none)}
          onInstall={installBots}
          onCancel={() => setBotReview(null)}
        />
      </CreateScreen>
    );
  } else if (way === "registry") {
    body = (
      <CreateRegistry
        kind={kind}
        onBack={toWays}
        onAskAi={askAi}
        goesOn={goesOn}
        error={botReview && botReview.error}
        onBotReview={reviewRegistryBot}
        onInstalled={(m) => madeIt({ ...m, open: kind === "dashboard" })}
      />
    );
  } else if (way === "copy") {
    body = (
      <CopyWay
        kind={kind}
        title={wayInfo ? wayInfo.title : "Copy"}
        dashboards={dashboards}
        bots={bots}
        goesOn={goesOn}
        onBack={toWays}
        onAskAi={askAi}
        onDuplicate={onDuplicateDashboard}
        onCopyBot={(bot) =>
          thenWhere((t) => {
            const tid = t && !t.none && t.id != null ? String(t.id) : null;
            const nameOf = (id) => {
              const d = dashboards.find(
                (x) => x && String(x.id) === String(id),
              );
              return d ? d.name || "" : "";
            };
            const c = botCopy(bot, {
              workspaceId: tid,
              dashboardName: tid ? nameOf(tid) : "",
              fromDashboardName:
                bot.workspaceId != null ? nameOf(bot.workspaceId) : "",
            });
            setForm({ initial: c.initial, note: c.note });
            setWay("blank");
          })
        }
        onMade={madeIt}
      />
    );
  } else if (way === "file" && kind === "widget") {
    body = (
      <WidgetFileWay
        title={wayInfo.title}
        onBack={toWays}
        onAskAi={askAi}
        onDone={onClose}
      />
    );
  } else if (way === "file" && kind === "bot") {
    body = (
      <CreateScreen
        title={wayInfo.title}
        onBack={toWays}
        onAskAi={askAi}
        goesOn={goesOn}
        testId="create-file-bot"
      >
        <span className={`text-sm ${muted}`}>
          A bot or team file someone shared with you.
        </span>
        {botReview && botReview.error ? (
          <span className={`text-sm ${muted}`} role="status">
            {botReview.error}
          </span>
        ) : null}
        <div>
          <Button2 size="sm" title="Choose a file…" onClick={chooseBotFile} />
        </div>
      </CreateScreen>
    );
  } else if (way === "file") {
    body = (
      <FileWay
        kind={kind}
        title={wayInfo.title}
        onBack={toWays}
        onAskAi={askAi}
        menuId={menuId}
        onMade={(m) => madeIt({ ...m, open: kind === "dashboard" })}
      />
    );
  } else if (way === "blank" && kind === "dashboard") {
    body = (
      <BlankDashboard
        title={wayInfo.title}
        onBack={toWays}
        onAskAi={askAi}
        onCreate={onCreateDashboard}
        onMade={madeIt}
      />
    );
  } else if (way === "blank" && kind === "skill") {
    body = (
      <BlankSkill
        title={wayInfo.title}
        onBack={toWays}
        onAskAi={askAi}
        onMade={madeIt}
      />
    );
  } else if (way === "blank" && kind === "theme") {
    title = backTitle(
      "Four steps, top to bottom. The preview on the right is how your dashboards will look.",
    );
    body = (
      <NewThemeModal
        open
        withinCreate
        onClose={toWays}
        onCreated={(m) => madeIt({ name: m.name, installed: false })}
      />
    );
  } else if (way === "blank" && kind === "widget") {
    const Builder = getWidgetBuilderRenderer();
    title = backTitle("Widget Builder · Build by hand");
    body = (
      <div
        className="flex-1 min-h-0 flex flex-col"
        data-testid="create-widget-builder"
      >
        {Builder ? (
          <Builder
            initialPrompt={null}
            resumeDraftId={null}
            // Done or close inside the builder: the made screen when it
            // installed, else Create closes.
            onClose={() => setBuilderClosing(true)}
            setLeaveGuard={(g) => {
              builderGuard.current = typeof g === "function" ? g : null;
            }}
          />
        ) : null}
      </div>
    );
  } else if (way === "blank" && kind === "bot") {
    // The whole New bot form, with Create's title bar (mark 74).
    wholeForm = true;
    body = (
      <NewBotModal
        request={{
          workspaceId: targetId,
          ...(form ? { initial: form.initial, note: form.note } : {}),
        }}
        workspaces={dashboards}
        onClose={close}
        onSaved={async (saved) => {
          await tellMade(saved);
          madeIt({ name: saved.name || "Your bot", installed: false, bots: 1 });
        }}
        withinCreate={{
          title: createTitle("bot"),
          // Where it goes, beside the title (the board's blank bot).
          status: target
            ? `Goes on: ${target.none ? "No dashboard" : target.name || "Your dashboard"}`
            : null,
          onBack: toWays,
          cancelRef: formCancel,
        }}
      />
    );
  }

  return (
    <Modal
      isOpen
      setIsOpen={(open) => {
        if (open) return;
        if (wholeForm && !made && formCancel.current) formCancel.current();
        else guarded(close)();
      }}
      width={WINDOW_WIDTH}
      height={WINDOW_HEIGHT}
    >
      <div
        className="flex flex-col h-full w-full"
        data-testid="create-window"
        data-making={kind || ""}
        aria-label={kind ? `Making ${kindWhat(kind)}` : "Create"}
      >
        {wholeForm && !made ? (
          body
        ) : (
          <SettingsModal inline>
            {title}
            {body}
          </SettingsModal>
        )}
      </div>
      {authGate}
    </Modal>
  );
};

export default CreateWindow;
