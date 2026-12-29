/**
 * replyMethods.js — answering Dash by replying to its message, for the bot
 * controller (app-navigation AC22a, bot-teams AC31a), spread into
 * botController like messageMethods.
 *
 * A message about a step that waits keeps its thread. While one is open,
 * Dash reads those threads, and only those. The user's own reply is the
 * answer to a question, an OK, or what to change (messageReplies.moveOf);
 * Dash says in the thread what it did. No AI reads anything here, and a
 * reply can do nothing but answer the one wait its thread is about.
 */
"use strict";

const { cleanWays, messageArgs } = require("../bots/messageWays");
const {
  isYes,
  moveOf,
  readMessages,
  replyToolOf,
  same,
  sentId,
} = require("../bots/messageReplies");

const LOOK_MS = 15_000;
const MAX_THREADS = 50;
const MAX_KEPT = 100;

const HELLO = {
  title: "Is this you?",
  body: 'Reply "ok" to this message, so Dash knows which account is yours. After that, your replies to Dash\'s messages answer the job that waits.',
};
const IN_DASH = "This step must be approved in Dash.";
const OVER = "This isn't waiting any more, so there's nothing to answer.";

/** The last line of a message about `answer` (null: only Dash can). */
function endsFor(answer, dash) {
  if (!answer) return { dash, reply: dash };
  if (answer.dashOnly) return { dash, reply: IN_DASH };
  return {
    dash,
    reply:
      answer.kind === "question"
        ? "Reply in this message's thread with your answer, or answer in Dash."
        : 'Reply "approved" in this message\'s thread, or say there what to change. You can also answer in Dash.',
  };
}

const methods = {
  /** What a message about this wait can be answered with, or null. */
  _answerFor(goalId, check, botName) {
    const wait =
      goalId && this._checkJobs.waitOf ? this._checkJobs.waitOf(goalId) : null;
    if (!wait) return null;
    return {
      goalId,
      kind: wait.kind,
      mark: wait.mark,
      botName: botName || "The bot",
      ...(wait.kind === "ok" && check && check.dashOnly
        ? { dashOnly: true }
        : {}),
    };
  },

  _messagePrefs() {
    return this._messageSettings ? this._messageSettings.getPreferences() : {};
  },
  _threads() {
    return this._messagePrefs().threads || [];
  },
  /** One thread changed (null: it's over), over what's saved now. */
  _keepThread(id, next) {
    if (!this._messageSettings) return;
    const rest = this._threads().filter((t) => t.id !== id);
    const threads = (next ? [...rest, next] : rest).slice(-MAX_THREADS);
    this._messageSettings.setGlobal({ threads });
    this._watchReplies();
  },

  _watchReplies() {
    const open = this._threads().length > 0;
    if (open && !this._replyTimer) {
      this._replyTimer = setInterval(() => this._readReplies(), LOOK_MS);
      if (this._replyTimer.unref) this._replyTimer.unref();
    } else if (!open && this._replyTimer) {
      clearInterval(this._replyTimer);
      this._replyTimer = null;
    }
  },

  /** A message that can be answered was sent: its thread is kept. */
  _messageSent(way, notice, text) {
    const id = sentId(text);
    if (!id) {
      console.error(
        `[botController] ${way.name} didn't say which message it sent, so replies to it aren't read.`,
      );
      return;
    }
    const { answer } = notice;
    this._keepThread(id, { id, way: way.id, answer, seen: [], mine: [] });
  },

  async _sayInThread(way, thread, text) {
    // Ours to skip when it's read back: the account may be the user's own.
    const mine = [...thread.mine, text].slice(-MAX_KEPT);
    const next = { ...thread, mine };
    if (this._threads().some((t) => t.id === thread.id))
      this._keepThread(thread.id, next);
    const args = messageArgs(way, { title: "Dash", body: text });
    args[way.textArg] = text;
    args[way.replies.sendThreadArg] = thread.id;
    try {
      const r = await this._sendWithConnection(way, args);
      if (r && r.isError) throw new Error(r.text);
    } catch (err) {
      console.error("[botController] a reply wasn't sent:", err);
    }
    return next;
  },

  async _threadMessages(way, thread) {
    const args = messageArgs(way, { title: "", body: "" });
    delete args[way.textArg];
    if (way.subjectArg) delete args[way.subjectArg];
    args[way.replies.threadArg] = thread.id;
    const r = await this._useConnection(way.connection, way.replies.tool, args);
    if (!r || r.isError) throw new Error((r && r.text) || "No answer.");
    return readMessages(r.text).filter(
      (m) =>
        m.id !== thread.id &&
        !m.bot &&
        m.user &&
        !thread.seen.includes(m.id) &&
        !thread.mine.some((t) => same(t, m.text)),
    );
  },

  /** Each open thread, one look. */
  async _readReplies() {
    if (this._readingReplies) return;
    this._readingReplies = true;
    try {
      for (const thread of this._threads()) {
        const way = cleanWays(this._messagePrefs().ways).find(
          (w) => w.id === thread.way,
        );
        if (!way || !way.replies || (!thread.hello && !way.replies.user)) {
          this._keepThread(thread.id, null);
          continue;
        }
        try {
          await (thread.hello
            ? this._readHello(way, thread)
            : this._readThread(way, thread));
        } catch (err) {
          // It's tried again at the next look.
          console.error("[botController] replies weren't read:", err);
        }
      }
    } finally {
      this._readingReplies = false;
    }
  },

  /** The first "ok" says whose replies count from now on. */
  async _readHello(way, thread) {
    const from = (await this._threadMessages(way, thread)).find((m) =>
      isYes(m.text),
    );
    if (!from) return;
    const now = cleanWays(this._messagePrefs().ways);
    const saved = now.find((w) => w.id === way.id);
    // Turned off while it was read.
    if (!saved || !saved.replies || saved.replies.user) {
      this._keepThread(thread.id, null);
      return;
    }
    const name = from.name || from.user;
    saved.replies = { ...saved.replies, user: { id: from.user, name } };
    this._messageSettings.setGlobal({ ways: now });
    this._keepThread(thread.id, null);
    // On this Mac too: it's how you'd notice it was someone else.
    if (this._notify)
      this._notify({
        kind: "trigger",
        title: `${name} can now answer Dash in ${way.name}`,
        body: "Not you? Turn it off in Settings › Notifications.",
      });
    await this._sayInThread(
      way,
      thread,
      `Thanks, ${name}. Only your replies count from now on.`,
    );
  },

  async _readThread(way, given) {
    const { answer } = given;
    const waits = () => {
      const w = this._checkJobs.waitOf(answer.goalId);
      return w && w.mark === answer.mark ? w : null;
    };
    const over = () => {
      this._keepThread(given.id, null);
      return this._sayInThread(way, given, OVER);
    };
    if (!waits()) return void (await over());
    let thread = given;
    for (const m of await this._threadMessages(way, given)) {
      thread = { ...thread, seen: [...thread.seen, m.id].slice(-MAX_KEPT) };
      const { user } = way.replies;
      if (m.user !== user.id || !m.text.trim() || answer.dashOnly) {
        const stranger = m.user !== user.id;
        const say = stranger
          ? `Only ${user.name}'s replies count here.`
          : answer.dashOnly
            ? IN_DASH
            : "Dash can only read words. Reply with text, or answer in Dash.";
        this._keepThread(thread.id, thread);
        // Once: it isn't a conversation.
        if (!thread.mine.includes(say))
          thread = await this._sayInThread(way, thread, say);
        continue;
      }
      const wait = waits();
      if (!wait) return void (await over());
      const move = moveOf(wait.kind, m.text);
      const r = this._takeAnswer(wait.taskId, move);
      if (r && r.error) {
        this._keepThread(thread.id, thread);
        thread = await this._sayInThread(
          way,
          thread,
          `That didn't work: ${r.error} Answer in Dash.`,
        );
        continue;
      }
      this._keepThread(thread.id, null);
      const said = {
        answer: `${answer.botName} has your answer and goes on.`,
        done: "Approved. The job carries on.",
        "send-back": `Sent back to ${answer.botName} with your words.`,
      }[move.type];
      await this._sayInThread(way, thread, said);
      return;
    }
  },

  /** The same move as Dash's own Approve, Send back and Send answer. */
  _takeAnswer(taskId, move) {
    return require("./goalController").taskAction(taskId, move);
  },

  /**
   * "Approve by replying in <way>" on or off. On: a message goes there, and
   * whoever answers it "ok" is the one whose replies count.
   * → { ways } or { error }
   */
  async setMessageReplies(wayId, on) {
    if (!this._messageSettings) return { error: "Settings aren't ready yet." };
    const save = (replies) => {
      const ways = cleanWays(this._messagePrefs().ways);
      const way = ways.find((w) => w.id === wayId);
      if (!way || way.kind === "mac") return null;
      if (replies) way.replies = replies;
      else delete way.replies;
      this._messageSettings.setGlobal({ ways });
      return { ways, way };
    };
    const way = cleanWays(this._messagePrefs().ways).find(
      (w) => w.id === wayId,
    );
    if (!way || way.kind === "mac") return { error: "That way is gone." };
    if (!on) {
      for (const t of this._threads().filter((x) => x.way === wayId))
        this._keepThread(t.id, null);
      return { ways: save(null).ways };
    }
    if (way.replies) return { ways: cleanWays(this._messagePrefs().ways) };
    let tools;
    try {
      tools = await this._messageServer(way.connection);
    } catch (e) {
      return { error: (e && e.message) || `${way.name} didn't start.` };
    }
    const found = replyToolOf(tools.tools, way, tools.allowed);
    if (!found) {
      const off = replyToolOf(tools.tools, way);
      return {
        error: off
          ? `${way.name} isn't allowed to read replies. Turn on ${off.tool} in Settings › Connections.`
          : `${way.name} has no way to read replies, so answer in Dash.`,
      };
    }
    const sent = await this._messenger.test(way, HELLO);
    if (sent.error) return { error: sent.error };
    const id = sentId(sent.text);
    if (!id)
      return {
        error: `${way.name} didn't say which message it sent, so Dash can't read replies to it.`,
      };
    const saved = save({ ...found, user: null });
    if (!saved) return { error: "That way is gone." };
    this._keepThread(id, {
      ...{ id, way: wayId, hello: true, seen: [] },
      mine: [`${HELLO.title} ${HELLO.body}`],
    });
    return { ways: saved.ways };
  },
};

module.exports = { methods, endsFor, HELLO };
