import {
  allSaved,
  holdUntilDone,
  saveRecent,
  watchUnsaved,
} from "./unsavedWork";

afterEach(() => {
  delete window.mainApi;
});

test("nothing to save: says so at once, and the main process can ask", async () => {
  expect(globalThis.__dashAllSaved).toBe(allSaved);
  expect(await allSaved({ timeoutMs: 0 })).toBe(true);
});

test("waits while a screen has something unsaved", async () => {
  let dirty = true;
  const stop = watchUnsaved(() => dirty);
  expect(await allSaved({ timeoutMs: 20, pollMs: 5 })).toBe(false);
  setTimeout(() => (dirty = false), 20);
  expect(await allSaved({ pollMs: 5 })).toBe(true);
  dirty = true;
  stop();
  expect(await allSaved({ timeoutMs: 0 })).toBe(true);
});

test("waits for a save that's on its way, a failed one included", async () => {
  let finish;
  window.mainApi = {
    bots: {
      saveCreateRecent: jest.fn(() => new Promise((_r, no) => (finish = no))),
    },
  };
  const saving = saveRecent({ id: "a" });
  expect(await allSaved({ timeoutMs: 20, pollMs: 5 })).toBe(false);
  finish(new Error("disk"));
  expect(await saving).toBeNull();
  expect(await allSaved({ timeoutMs: 100, pollMs: 5 })).toBe(true);
});

test("held work that fails doesn't hold Dash, and a broken check neither", async () => {
  await holdUntilDone(Promise.reject(new Error("x"))).catch(() => {});
  const stop = watchUnsaved(() => {
    throw new Error("x");
  });
  expect(await allSaved({ timeoutMs: 100, pollMs: 5 })).toBe(true);
  stop();
});
