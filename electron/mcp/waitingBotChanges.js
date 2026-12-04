/**
 * waitingBotChanges.js — bot creates and changes asked for over MCP that
 * wait for the user (DASH-42, DASH-43). Kept in memory only, each for 10
 * minutes. The user answers one in Dash (Needs you: Confirm or Deny) or
 * gives their task passphrase to the app that asked (confirm_bot).
 *
 * The store remembers how the last answered ones ended, so an app that
 * calls confirm_bot after the user confirmed in Dash hears so.
 *
 * setupIpc() lets Dash's windows list and answer them; every change is
 * broadcast so Needs you stays current.
 */
"use strict";

const {
  BOTS_LIST_WAITING_CHANGES,
  BOTS_ANSWER_WAITING_CHANGE,
  BOT_WAITING_CHANGES_CHANGED,
} = require("../events/botEvents");

// How many answered requests are remembered for confirm_bot.
const KEEP_ANSWERED = 50;

/**
 * @param {{ now?: () => number }} [opts]
 */
function createWaitingStore({ now = () => Date.now() } = {}) {
  const pending = new Map();
  const answered = new Map();
  const listeners = new Set();
  const changed = () => {
    for (const fn of listeners) {
      try {
        fn();
      } catch (_e) {
        // a listener's failure isn't the store's
      }
    }
  };
  // One past its time is dropped whenever the list is looked at.
  const dropExpired = () => {
    const t = now();
    let any = false;
    for (const [id, r] of pending) {
      if (Date.parse(r.expiresAt) <= t) {
        pending.delete(id);
        any = true;
      }
    }
    if (any) changed();
  };
  return {
    add(request) {
      pending.set(request.id, request);
      changed();
    },
    get: (id) => pending.get(id) || null,
    /**
     * Off the list: "confirmed" or "denied" (remembered for confirm_bot),
     * or "dropped". False when it wasn't waiting (answered elsewhere).
     */
    take(id, outcome) {
      if (!pending.delete(id)) return false;
      if (outcome === "confirmed" || outcome === "denied") {
        answered.set(id, { outcome, at: new Date(now()).toISOString() });
        while (answered.size > KEEP_ANSWERED) {
          answered.delete(answered.keys().next().value);
        }
      }
      changed();
      return true;
    },
    /** A confirmed one that couldn't be saved. */
    failed(id, message) {
      answered.set(id, {
        outcome: "failed",
        message,
        at: new Date(now()).toISOString(),
      });
    },
    /** How an answered one ended: { outcome, at } or null. */
    answeredOf: (id) => answered.get(id) || null,
    dropExpired,
    list() {
      dropExpired();
      return [...pending.values()];
    },
    size: () => pending.size,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** A waiting request as Dash shows it — never a passphrase or a grant. */
function waitingView(r) {
  const def = r.definition || {};
  return {
    id: r.id,
    kind: r.kind,
    botId: r.botId != null ? String(r.botId) : null,
    name: r.kind === "settings" ? null : r.name || def.name || null,
    teamId: r.teamId != null ? String(r.teamId) : null,
    from: r.from || null,
    summary: r.summary || "",
    createdAt: r.createdAt || null,
    expiresAt: r.expiresAt,
  };
}

/** The tool a request came from. */
function toolOf(r) {
  if (r.kind === "create") return "create_bot";
  if (r.kind === "settings") return "set_team_settings";
  return "update_bot";
}

/**
 * What the app is told to do with a waiting request. Dash's Needs you
 * always works; the passphrase only when one is set and not locked.
 * @param {{ set: boolean, lockedUntil: string|null, clock: (iso) => string }} p
 */
function waitingMessage({ set, lockedUntil, clock }) {
  const dash =
    "Show the user this whole summary. They can confirm or deny it in Dash (Needs you)";
  const check =
    "Call confirm_bot(requestId) with no passphrase to hear whether they answered in Dash.";
  if (!set) {
    return `${dash}. No task passphrase is set, so it's confirmed only there. ${check}`;
  }
  if (lockedUntil) {
    return `${dash}. Passphrases are locked after 5 wrong ones until ${clock(
      lockedUntil,
    )}, so it's confirmed only there. ${check}`;
  }
  return `${dash}, or say their task passphrase for you to pass to confirm_bot(requestId, passphrase). ${check}`;
}

/** The OS notice when one starts waiting: who asks, for what. */
function waitingNotice(r) {
  const who = r.from || "An app over MCP";
  const name = r.name || (r.definition && r.definition.name) || "a bot";
  const what =
    r.kind === "create"
      ? `create ${name}`
      : r.kind === "settings"
        ? "change a team's settings"
        : `change ${name}`;
  // No botId: a click opens Needs you, where it's answered, not the bot.
  return {
    kind: "mcp-waiting",
    title: "A bot change is waiting for you",
    body: `${who} wants to ${what}. Confirm or deny it in Needs you within 10 minutes.`,
  };
}

/** confirm_bot after the user answered in Dash. */
function answeredReply(id, a) {
  if (a.outcome === "confirmed") {
    return {
      requestId: id,
      status: "confirmed-in-dash",
      message: "The user confirmed it in Dash, and it's saved.",
    };
  }
  if (a.outcome === "failed") {
    return {
      requestId: id,
      status: "failed",
      message: `The user confirmed it in Dash, but it couldn't be saved: ${a.message || "no reason given"}.`,
    };
  }
  return {
    requestId: id,
    status: "denied",
    message: "The user denied it in Dash; nothing was saved.",
  };
}

/**
 * The user's Confirm or Deny in Dash's Needs you (DASH-42): no passphrase —
 * they're at Dash. (id, allow) → { status, message, error? }.
 * @param {{ waiting, isOn, offText, commit, logAudit }} deps
 */
function dashAnswer({ waiting, isOn, offText, commit, logAudit }) {
  const gone = {
    status: "gone",
    message: "It's no longer waiting: it was answered or it expired.",
  };
  return async (id, allow) => {
    waiting.dropExpired();
    const request = waiting.get(id);
    if (!request) return gone;
    if (!allow) {
      if (!waiting.take(id, "denied")) return gone;
      logAudit({
        type: "bot-change-denied",
        via: "mcp",
        ...(request.botId ? { botId: request.botId } : {}),
        ...(request.from ? { from: request.from } : {}),
      });
      return { status: "denied", message: "Denied; nothing was saved." };
    }
    const tool = toolOf(request);
    if (!isOn(tool)) {
      waiting.take(id, "dropped");
      return { status: "off", error: true, message: offText(tool) };
    }
    if (!waiting.take(id, "confirmed")) return gone;
    let body = null;
    let failed = false;
    try {
      const res = await commit(request);
      failed = !!(res && res.isError);
      body = JSON.parse(res.content[0].text);
    } catch (err) {
      failed = true;
      body = body || { error: (err && err.message) || String(err) };
    }
    const message = (body && (body.error || body.message)) || "";
    if (failed || (body && body.error)) {
      waiting.failed(id, message);
      return { status: "failed", error: true, message };
    }
    return { status: (body && body.status) || "saved", message };
  };
}

/**
 * confirm_bot's answer when the passphrase doesn't save it: none given,
 * none set, locked or wrong. Null when it's right.
 */
function passphraseReply({ id, request, said, verify, clock }) {
  const still = (message) => ({
    requestId: id,
    status: "waiting",
    expiresAt: request.expiresAt,
    message,
  });
  const text = said == null ? "" : String(said);
  if (!text.trim()) {
    return still(
      "The user hasn't answered it yet. They can confirm it in Dash (Needs you), or say their task passphrase.",
    );
  }
  const check = verify(text);
  if (check.notSet) {
    return still(
      "No task passphrase is set, so it's confirmed only in Dash (Needs you).",
    );
  }
  if (check.locked) {
    const why = check.wrong
      ? "That passphrase isn't right either, and that was 5 wrong ones"
      : "There were 5 wrong passphrases";
    return {
      requestId: id,
      status: "locked",
      message: `${why}: passphrases are locked until ${clock(
        check.locked,
      )}. It still waits for the user in Dash (Needs you), and they can unlock passphrases in Settings › MCP Server.`,
    };
  }
  if (check.wrong) {
    return still(
      `That passphrase isn't right. ${check.triesLeft} ${
        check.triesLeft === 1 ? "try" : "tries"
      } left before passphrases lock for 15 minutes. Ask the user to say it again, or to confirm it in Dash.`,
    );
  }
  return null;
}

/**
 * Show the waiting notice (DASH-43) as Dash's other bot notices are shown,
 * but straight from here: the host's bot notifier only takes notices about
 * a bot, and this one opens Needs you (the bots list) when clicked.
 * @param {object} notice  waitingNotice()
 * @param {{ requestOpen: (botId) => void }} deps
 */
function showNotice(notice, { requestOpen }) {
  try {
    const { BrowserWindow } = require("electron");
    const notifications = require("../controller/notificationController");
    notifications.send(null, {
      widgetId: "@bots",
      widgetName: "Bot Factory",
      type: `bot-${notice.kind}`,
      title: notice.title,
      body: notice.body,
      onClick: () => {
        requestOpen(null);
        const win = (BrowserWindow.getAllWindows() || []).find(
          (w) => !w.isDestroyed(),
        );
        if (!win) return;
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      },
    });
  } catch (err) {
    console.error("[waitingBotChanges] notice failed:", err);
  }
}

/** The bot tools' sendNotice: a waiting one by showNotice, the rest as usual. */
function noticeSender(botController) {
  return (notice) =>
    notice && notice.kind === "mcp-waiting"
      ? showNotice(notice, {
          requestOpen: (id) => botController.requestOpen(id),
        })
      : botController.sendNotice(notice);
}

let ipcSet = false;

/**
 * Dash's side (registerBotTools): list them, answer one, and tell every
 * window when the list changes.
 * @param {{ store, answer: (id, allow) => Promise<object> }} deps
 */
function setupIpc({ store, answer }) {
  if (ipcSet) return;
  let electron;
  try {
    electron = require("electron");
  } catch (_e) {
    return;
  }
  const { ipcMain, BrowserWindow } = electron || {};
  if (!ipcMain || typeof ipcMain.handle !== "function") return;
  ipcSet = true;
  ipcMain.handle(BOTS_LIST_WAITING_CHANGES, () =>
    store.list().map(waitingView),
  );
  ipcMain.handle(BOTS_ANSWER_WAITING_CHANGE, (_e, msg) =>
    answer(String((msg && msg.id) || ""), !!(msg && msg.allow)),
  );
  store.onChange(() => {
    for (const w of (BrowserWindow && BrowserWindow.getAllWindows()) || []) {
      try {
        if (!w.isDestroyed())
          w.webContents.send(BOT_WAITING_CHANGES_CHANGED, {});
      } catch (_e) {
        // a closing window
      }
    }
  });
}

module.exports = {
  createWaitingStore,
  waitingView,
  toolOf,
  waitingMessage,
  waitingNotice,
  answeredReply,
  dashAnswer,
  passphraseReply,
  showNotice,
  noticeSender,
  setupIpc,
};
