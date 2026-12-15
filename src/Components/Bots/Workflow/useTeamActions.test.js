/**
 * useTeamActions — a step's "make a new one" opens the Create window on
 * Making a bot for this dashboard (lead-workspace release 8, mark 66); the
 * bot made there lands in the step (DASH-321) and the Workflow says so.
 */
import { renderHook, act } from "@testing-library/react";
import { useTeamActions } from "./useTeamActions";

jest.mock("../../../hooks/useRegistryAuthGate", () => ({
  useRegistryAuthGate: () => ({
    ensureAuthed: jest.fn(),
    authGate: null,
    isAuthGateOpen: false,
  }),
}));

test("addBot opens Create (not the Add bot window or the side panel); the made bot is placed and named as step N", async () => {
  const heard = [];
  const onCreate = (e) => heard.push(e.detail);
  const onNewBot = jest.fn();
  window.addEventListener("dash:open-create", onCreate);
  window.addEventListener("dash:new-bot", onNewBot);
  const setNote = jest.fn();
  const { result } = renderHook(() =>
    useTeamActions({
      workspace: { id: 7, name: "Code Factory" },
      refresh: jest.fn(),
      setNote,
    }),
  );
  const place = jest.fn();
  act(() => result.current.addBot({ onMade: place, step: 2 }));
  expect(onNewBot).not.toHaveBeenCalled();
  expect(heard).toHaveLength(1);
  expect(heard[0].making).toEqual({
    kind: "bot",
    from: "step",
    target: { id: "7", name: "Code Factory" },
  });
  await act(async () => {
    await heard[0].onMade({ id: "b1", name: "Mail summarizer" });
  });
  expect(place).toHaveBeenCalledWith({ id: "b1", name: "Mail summarizer" });
  expect(setNote).toHaveBeenCalledWith({ text: "Mail summarizer is step 2." });
  window.removeEventListener("dash:open-create", onCreate);
  window.removeEventListener("dash:new-bot", onNewBot);
});
