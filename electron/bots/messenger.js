/**
 * messenger.js — sends Dash's messages to the user (bot-teams TEAM-018
 * AC30–AC33, app-navigation AC22): which are wanted, which way each goes,
 * and when. The words are Dash's own; no AI runs for them.
 *
 * - Notifications off, or Do Not Disturb: nothing is sent.
 * - Outside the set hours it's kept, and what waited comes as one message
 *   per way when they start. An OK already given by then isn't in it.
 * - A way that fails: the message shows on this Mac instead, and the way
 *   keeps what went wrong for Settings › Notifications to say.
 * - `about`: what a message is about. The same thing isn't told twice in
 *   the same place (a step's own message and the job's).
 *
 * Pure apart from the injected settings, clock, timer and senders.
 */
"use strict";

const { MAC, inHours, messageArgs, waysFor } = require("./messageWays");

const MAX_HELD = 50;
const MAX_TOLD = 500;
const CHECK_MS = 60000;
// Which of "Tell me when" a kind of message is. None: always (the user
// asked for it where it's set).
const WANTS = {
  approval: "approval",
  failed: "failed",
  finished: "finished",
  "budget-warn": "budget",
  "budget-exceeded": "budget",
};
const DEFAULT_WHEN = {
  approval: true,
  failed: true,
  finished: false,
  budget: true,
};

const cleanWhen = (w) =>
  Object.fromEntries(
    Object.entries(DEFAULT_WHEN).map(([k, on]) => [
      k,
      w && typeof w[k] === "boolean" ? w[k] : on,
    ]),
  );

/**
 * @param {object} deps
 * @param {() => object} deps.getPrefs   { globalEnabled, doNotDisturb, ways,
 *   defaultWay, when, hours, held, problems }
 * @param {(patch) => void} deps.savePrefs
 * @param {(notice) => void} deps.mac    show a Mac notification
 * @param {(way, args) => Promise<{ isError?, text? }>} deps.call  send with
 *   the way's connection
 * @param {(notice) => boolean} [deps.stillTrue]  a kept message's still so
 */
function createMessenger({
  getPrefs,
  savePrefs,
  mac,
  call,
  stillTrue = () => true,
  now = () => new Date(),
  setTimer = setInterval,
  clearTimer = clearInterval,
}) {
  let timer = null;
  const told = new Set(); // "<about>|<way id>"
  const prefs = () => getPrefs() || {};
  const quiet = (p) => p.globalEnabled === false || p.doNotDisturb === true;

  const problem = (way, error) => {
    const problems = { ...(prefs().problems || {}) };
    if (error)
      problems[way.id] = { at: now().toISOString(), error: String(error) };
    else if (problems[way.id]) delete problems[way.id];
    else return;
    savePrefs({ problems });
  };

  async function deliver(way, notice) {
    if (way.id === MAC) {
      mac(notice);
      return { ok: true };
    }
    let error = null;
    try {
      const r = await call(way, messageArgs(way, notice));
      if (r && r.isError) error = r.text || "It didn't take the message.";
    } catch (e) {
      error = (e && e.message) || "It didn't take the message.";
    }
    problem(way, error);
    // On this Mac whatever window is in front: it was meant to be seen.
    if (error) mac({ ...notice, kind: "trigger" });
    return error ? { ok: false, error } : { ok: true };
  }

  function watch() {
    if (timer) return;
    timer = setTimer(flush, CHECK_MS);
    if (timer && typeof timer.unref === "function") timer.unref();
  }

  function keep(way, notice) {
    const held = [
      ...(prefs().held || []),
      { way: way.id, at: now().toISOString(), notice },
    ].slice(-MAX_HELD);
    savePrefs({ held });
    watch();
  }

  /** What waited, once the hours start: one message per way. */
  async function flush() {
    const p = prefs();
    const held = p.held || [];
    if (!held.length) {
      if (timer) clearTimer(timer);
      timer = null;
      return;
    }
    if (quiet(p) || !inHours(p.hours, now())) return;
    savePrefs({ held: [] });
    const by = new Map();
    for (const h of held) {
      if (!h || !h.notice || !stillTrue(h.notice)) continue;
      const [way] = waysFor(p, [h.way]);
      if (!by.has(way.id)) by.set(way.id, { way, notices: [] });
      by.get(way.id).notices.push(h.notice);
    }
    for (const { way, notices } of by.values()) {
      const [first] = notices;
      await deliver(
        way,
        notices.length === 1
          ? first
          : {
              kind: "trigger",
              botId: first.botId,
              title: "While you were away",
              body: notices.map((n) => `${n.title}: ${n.body}`).join("\n\n"),
            },
      );
    }
  }

  /**
   * Send `notice` ({ kind, botId, title, body, about? }).
   * @param {{ ways?: string[]|null, always?: boolean }} [opts]  the ways
   *   picked for it (null: the default), and whether it's sent whatever
   *   "Tell me when" says
   */
  async function send(notice, { ways = null, always = false } = {}) {
    const p = prefs();
    if (!notice || quiet(p)) return { sent: [] };
    const want = WANTS[notice.kind];
    if (want && !always && !cleanWhen(p.when)[want]) return { sent: [] };
    const open = inHours(p.hours, now());
    const sent = [];
    for (const way of waysFor(p, ways)) {
      if (notice.about) {
        const key = `${notice.about}|${way.id}`;
        if (told.has(key)) continue;
        told.add(key);
        if (told.size > MAX_TOLD) told.delete(told.values().next().value);
      }
      sent.push(way.id);
      if (open) await deliver(way, notice);
      else keep(way, notice);
    }
    return { sent };
  }

  if ((prefs().held || []).length) watch();
  return {
    send,
    flush,
    /** One message now, whatever the settings: a way being added. */
    test: (way, notice) =>
      Promise.resolve()
        .then(() => call(way, messageArgs(way, notice)))
        .then(
          (r) =>
            r && r.isError
              ? { error: r.text || "It didn't take the message." }
              : { ok: true },
          (e) => ({ error: (e && e.message) || "It couldn't be sent." }),
        ),
    stop: () => {
      if (timer) clearTimer(timer);
      timer = null;
    },
  };
}

module.exports = { createMessenger, cleanWhen, DEFAULT_WHEN };
