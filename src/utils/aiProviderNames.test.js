import { aiProviderNames } from "./aiProviderNames";

describe("aiProviderNames", () => {
  it("names each provider the way each place says it", () => {
    expect(aiProviderNames("claude-code")).toEqual({
      name: "Claude Code",
      label: "Claude Code (CLI)",
      source: "Claude Code (CLI)",
      billed: "Claude Code",
      inText: "Claude Code",
    });
    expect(aiProviderNames("anthropic")).toEqual({
      name: "Anthropic",
      label: "Anthropic",
      source: "Anthropic",
      billed: "Anthropic API",
      inText: "the Anthropic API",
    });
    expect(aiProviderNames("openai").billed).toBe("OpenAI");
    expect(aiProviderNames("xai").source).toBe("xAI");
    expect(aiProviderNames("xai").label).toBe("xAI (Grok)");
  });

  it("calls one it doesn't know by its id", () => {
    expect(aiProviderNames("mystery").name).toBe("mystery");
    expect(aiProviderNames("toString").name).toBe("toString");
    expect(aiProviderNames(undefined).billed).toBeUndefined();
  });
});
