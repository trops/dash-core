"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createConversationPictures } = require("./conversationPictures");
const { withLeadRun } = require("../controller/scheduleOnlyMethods");
const talk = require("../controller/talkPictureMethods");
const anthropic = require("./engines/adapters/anthropicAdapter");
const openai = require("./engines/adapters/openAICompatibleAdapter");

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const URL_ = `data:image/png;base64,${PNG}`;
const box = {
  seal: (s) => Buffer.from(s).toString("base64"),
  open: (s) => Buffer.from(s, "base64").toString(),
};
const shows = (...files) => [
  {
    conversation: { messages: [{ pictures: files.map((file) => ({ file })) }] },
  },
];

describe("pictures in a lead's conversation (LW-PIC)", () => {
  let dir;
  let at;
  let store;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "talk-pics-"));
    at = Date.now();
    store = createConversationPictures({ dir, box, now: () => at });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("keeps a picture sealed, and reads it back", () => {
    const { file } = store.keep(URL_);
    assert.deepEqual(store.read(file), { mimeType: "image/png", data: PNG });
    const raw = fs.readFileSync(path.join(dir, `${file}.json`), "utf8");
    assert.ok(!raw.includes(PNG));
  });

  it("refuses what isn't a picture, and names outside its folder", () => {
    const text = Buffer.from("hello there").toString("base64");
    assert.match(store.keep(`data:image/png;base64,${text}`).error, /PNG/);
    assert.match(store.keep("file:///etc/passwd").error, /PNG/);
    assert.equal(store.read("../../secret"), null);
    const big = Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64");
    assert.match(store.keep(`data:image/png;base64,${big}`).error, /5 MB/);
  });

  it("deletes one when no conversation shows it, and unsent ones after a day", () => {
    const a = store.keep(URL_).file;
    const b = store.keep(URL_).file;
    store.follow(shows(a, b));
    store.follow(shows(b));
    assert.equal(store.read(a), null);
    assert.ok(store.read(b));
    const unsent = store.keep(URL_).file;
    store.sweep(shows(b));
    assert.ok(store.read(unsent));
    at += 25 * 60 * 60 * 1000;
    store.sweep(shows(b));
    assert.equal(store.read(unsent), null);
    assert.ok(store.read(b));
  });

  it("asks a team's lead, or the Dash Lead, with the pictures", () => {
    const calls = [];
    const ctl = {
      ...talk.methods,
      _talkPictures: store,
      _store: {
        get: (id) => ({ id, role: id === "dl" ? "dashlead" : "lead" }),
      },
      run: (...a) => calls.push(["run", ...a]),
      askLead: (...a) => calls.push(["askLead", ...a]),
    };
    const { file } = store.keep(URL_);
    const ask = (botId) =>
      ctl.askWithPictures({
        botId,
        text: "What's this?",
        pictures: [file],
        conversationId: "plan_1",
      });
    ask("l1");
    ask("dl");
    const images = [{ mimeType: "image/png", data: PNG }];
    assert.deepEqual(calls, [
      [
        "askLead",
        "l1",
        "What's this?",
        {
          continueConversation: false,
          via: "create",
          conversationId: "plan_1",
          images,
        },
      ],
      [
        "run",
        "dl",
        "What's this?",
        { continueConversation: false, planId: "plan_1" },
        images,
      ],
    ]);
    // What was typed goes along when the text carries more (DASH-370).
    ctl.askWithPictures({
      botId: "l1",
      text: "Earlier…",
      shown: "And now?",
      pictures: [file],
    });
    assert.equal(calls[2][3].shown, "And now?");
    const gone = ctl.askWithPictures({
      botId: "l1",
      text: "x",
      pictures: ["pic_gone12345"],
    });
    assert.equal(gone.status, "failed");
    assert.equal(calls.length, 3);
  });

  it("a bot the lead asks gets the pictures with the request", () => {
    const images = [{ mimeType: "image/png", data: PNG }];
    const ctl = { ...talk.methods, _runVia: new Map([["l1", { images }]]) };
    assert.equal(ctl._picturesGiven("l1"), images);
    assert.equal(ctl._picturesGiven("other"), null);
    assert.deepEqual(withLeadRun({ trigger: "ask" }, "j1", { images }), {
      trigger: "ask",
      jobId: "j1",
      images,
    });
  });

  it("each kind of model gets its own shape; words alone stay words", () => {
    const images = [{ mimeType: "image/png", data: PNG }];
    assert.equal(anthropic.formatPrompt("Hi", null), "Hi");
    assert.equal(openai.formatPrompt("Hi", []), "Hi");
    assert.deepEqual(anthropic.formatPrompt("Hi", images), [
      {
        type: "image",
        source: { type: "base64", media_type: "image/png", data: PNG },
      },
      { type: "text", text: "Hi" },
    ]);
    assert.deepEqual(openai.formatPrompt("Hi", images), [
      { type: "text", text: "Hi" },
      { type: "image_url", image_url: { url: URL_ } },
    ]);
  });
});
