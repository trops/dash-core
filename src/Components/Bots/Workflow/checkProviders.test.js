import {
  callable,
  firstValues,
  lacksProvider,
  providerFor,
} from "./checkProviders";

const input = { key: "provider", label: "Provider", default: "jira" };
const atlassian = { name: "Work Jira", type: "atlassian" };
const slack = { name: "Slack", type: "slack" };
const connector = {
  name: "Atlassian MCP",
  type: "claude-connector",
  connector: true,
};

describe("a check's provider (TEAM-018 AC26)", () => {
  it("is the user's one provider for the service, by its own name", () => {
    expect(providerFor(input, [slack, atlassian, connector])).toBe("Work Jira");
    expect(firstValues({ inputs: [input] }, [atlassian])).toEqual({
      provider: "Work Jira",
    });
  });
  it("is left to choose with none, or more than one", () => {
    const second = { name: "Home Jira", type: "atlassian" };
    expect(providerFor(input, [slack])).toBe("");
    expect(providerFor(input, [atlassian, second])).toBe("");
    expect(firstValues({ inputs: [input] }, [slack])).toEqual({});
    expect(firstValues({ inputs: [] }, [atlassian])).toEqual({});
  });
  it("takes one with exactly the name it asks for", () => {
    expect(providerFor(input, [{ name: "jira" }, atlassian])).toBe("jira");
  });
  it("never offers a Claude connector", () => {
    expect(callable([connector, slack])).toEqual([slack]);
    expect(lacksProvider(input, "Atlassian MCP", [connector])).toBe(true);
  });
  it("lacks one until it names one of the user's; not while looking", () => {
    expect(lacksProvider(input, "jira", [atlassian])).toBe(true);
    expect(lacksProvider(input, "Work Jira", [atlassian])).toBe(false);
    expect(lacksProvider(input, "jira", null)).toBe(false);
  });
});
