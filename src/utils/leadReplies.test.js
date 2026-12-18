import {
  extractReplies,
  withoutReplies,
  leadAnswer,
  leadText,
} from "./leadReplies";

describe("leadReplies — the replies a lead's answer offers (DASH-330)", () => {
  const answer =
    'Nothing started yet. Want me to queue it after #12, or run it tonight?\n<replies>["Queue after #12", "Tonight"]</replies>';

  it("reads the replies and shows the answer without them", () => {
    expect(extractReplies(answer)).toEqual(["Queue after #12", "Tonight"]);
    expect(leadText(answer)).toBe(
      "Nothing started yet. Want me to queue it after #12, or run it tonight?",
    );
    expect(leadAnswer(answer)).toEqual({
      text: "Nothing started yet. Want me to queue it after #12, or run it tonight?",
      replies: ["Queue after #12", "Tonight"],
    });
  });

  it("none, or a broken list, is no replies; a half-streamed marker is hidden", () => {
    expect(extractReplies("Done.")).toEqual([]);
    expect(extractReplies("<replies>not json</replies>")).toEqual([]);
    expect(extractReplies('<replies>{"a":1}</replies>')).toEqual([]);
    expect(withoutReplies('Hi <replies>["Que')).toBe("Hi");
    expect(withoutReplies("Hi <repl")).toBe("Hi");
    expect(leadAnswer("Done.")).toEqual({ text: "Done." });
  });

  it("at most four, each cut to 60 characters, no repeats", () => {
    const many = `<replies>${JSON.stringify(["a", "a", "b", "c", "d", "e", "x".repeat(80)])}</replies>`;
    expect(extractReplies(many)).toEqual(["a", "b", "c", "d"]);
    expect(
      extractReplies(
        `<replies>${JSON.stringify(["x".repeat(80)])}</replies>`,
      )[0],
    ).toHaveLength(60);
  });
});
