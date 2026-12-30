const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createGoalStore } = require("./goalStore");
const { handleGoalTool } = require("./goalTools");
const { pictureProblems, picturesOfGoals } = require("./pictures");
const { runCheck } = require("../checks/checkRunner");
const { checksFlow, WORK_STEP } = require("../bots/botChecks");

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function setup() {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "dash-pics-")),
  );
  const work = path.join(dir, "work");
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, "a.png"), PNG);
  fs.writeFileSync(path.join(work, "words.png"), "not a picture");
  fs.writeFileSync(path.join(dir, "secret.png"), PNG);
  fs.symlinkSync(path.join(dir, "secret.png"), path.join(work, "link.png"));
  const box = {
    seal: (s) => Buffer.from(s).toString("base64"),
    open: (s) => Buffer.from(s, "base64").toString("utf8"),
  };
  const store = createGoalStore({ root: path.join(dir, "goals"), box });
  const flow = checksFlow({
    id: "bot_coder",
    name: "Coder",
    checks: {
      steps: [
        {
          id: "c1",
          kind: "check",
          name: "Pictures",
          check: { kind: "command", command: "true" },
        },
      ],
      onFail: "retry",
    },
  });
  const { goal } = store.createGoal({
    workspaceId: 1,
    title: "Job",
    flow,
    startAfter: {
      stepId: WORK_STEP,
      botId: "bot_coder",
      botName: "Coder",
      output: { answer: "done" },
      pictures: { list: [{ label: "Drawing", path: "a.png" }], roots: [work] },
    },
  });
  return { dir, work, store, goal };
}

test("a step's pictures are copied, sealed and read back", () => {
  const { work, store, goal, dir } = setup();
  const [p] = goal.tasks[0].history[0].pictures;
  assert.equal(p.label, "Drawing");
  assert.equal(p.width, 1);
  fs.rmSync(path.join(work, "a.png"));
  assert.equal(store.readPicture(goal.id, p.file).data, PNG.toString("base64"));
  assert.equal(store.readPicture(goal.id, "../goal"), null);
  const raw = fs.readFileSync(
    path.join(dir, "goals", goal.id, "evidence", `${p.file}.json`),
    "utf8",
  );
  assert.ok(!raw.includes(PNG.toString("base64")));
});

test("only a real picture inside the folders counts", () => {
  const { work, dir } = setup();
  const says = (p) => pictureProblems([{ label: "X", path: p }], [work])[0];
  assert.equal(says("a.png"), undefined);
  assert.match(says("gone.png"), /isn't there/);
  assert.match(says("words.png"), /isn't a PNG/);
  assert.match(says("link.png"), /isn't inside/);
  assert.match(says("../secret.png"), /isn't inside/);
  assert.match(says(path.join(dir, "secret.png")), /isn't inside/);
});

test("a command check keeps the pictures its last line names", async () => {
  const { work } = setup();
  const run = (file) =>
    runCheck(
      {
        kind: "command",
        command: `echo '{"reason":"Took 1","pictures":[{"label":"After","path":"${file}"}]}'`,
      },
      {},
      { cwd: work },
    );
  const good = await run("a.png");
  assert.equal(good.pass, true);
  assert.equal(good.pictures[0].label, "After");
  const bad = await run("gone.png");
  assert.equal(bad.pass, false);
  assert.match(bad.reason, /"After" \(gone.png\) isn't there/);
});

test("a handoff naming a picture that isn't there is sent back", async () => {
  const { work } = setup();
  const answer = (file) =>
    '```json\n{"summary":"Drew it","pictures":[{"label":"Drawing","path":"' +
    file +
    '"}]}\n```';
  const run = (file) =>
    runCheck(
      { kind: "handoff", folders: [work] },
      { input: { answer: answer(file) } },
      {},
    );
  assert.equal((await run("a.png")).pass, true);
  assert.match((await run("gone.png")).reason, /isn't there/);
});

test("see_pictures shows the job's pictures, one by its name", () => {
  const { store, goal, work } = setup();
  store.writeStepRecord(goal.tasks[0].id, {
    stepId: goal.tasks[0].stepId,
    status: "passed",
    pictures: { list: [{ label: "After", path: "a.png" }], roots: [work] },
  });
  const ctx = {
    workspaceId: 1,
    botId: "bot_tester",
    pictures: () => picturesOfGoals([store.getGoal(goal.id)]),
  };
  const all = handleGoalTool(store, ctx, "see_pictures", {});
  assert.equal(all.images.length, 2);
  assert.match(all.text, /"Drawing", from Coder/);
  assert.match(all.text, /"After", from Pictures/);
  const one = handleGoalTool(store, ctx, "see_pictures", { label: "after" });
  assert.equal(one.images.length, 1);
  assert.match(
    handleGoalTool(store, ctx, "see_pictures", { label: "Zed" }).text,
    /No picture is called "Zed"/,
  );
});

test("see_pictures: more than fit shows the user's first and names the rest", () => {
  const { store } = setup();
  const pic = (label, given) => ({
    label,
    by: "x",
    given,
    read: () => ({ data: "eA==", mimeType: "image/png" }),
  });
  const pictures = () => [
    ...["Your picture", "Your picture 2", "Your picture 3"].map((l) =>
      pic(l, true),
    ),
    ...["Drawing", "Before", "After"].map((l) => pic(l)),
  ];
  const r = handleGoalTool(
    store,
    { workspaceId: 1, botId: "bot_tester", pictures },
    "see_pictures",
    {},
  );
  assert.equal(r.images.length, 5);
  assert.match(r.text, /Picture 1: "Your picture"/);
  assert.match(r.text, /"Before"[^]*"After"/);
  assert.match(r.text, /Not shown, ask for one by its label: Drawing\./);
});
