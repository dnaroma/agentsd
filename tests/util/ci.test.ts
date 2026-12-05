import { describe, expect, it } from "vitest";
import { isGithubUrl, parsePrView, summarizeChecks } from "../../src/util/ci";

const run = (status: string, conclusion: string | null) => ({ __typename: "CheckRun", status, conclusion });

describe("summarizeChecks", () => {
  it("reports none for an empty or missing rollup", () => {
    expect(summarizeChecks([])).toBe("none");
    expect(summarizeChecks(undefined)).toBe("none");
  });

  it("passes when every run succeeded, was skipped or neutral", () => {
    expect(summarizeChecks([run("COMPLETED", "SUCCESS"), run("COMPLETED", "SKIPPED"), run("COMPLETED", "NEUTRAL")])).toBe("pass");
  });

  it("fails on any failed conclusion, even while others still run", () => {
    expect(summarizeChecks([run("IN_PROGRESS", null), run("COMPLETED", "FAILURE")])).toBe("fail");
    expect(summarizeChecks([run("COMPLETED", "CANCELLED")])).toBe("fail");
  });

  it("is pending while a run has not completed", () => {
    expect(summarizeChecks([run("COMPLETED", "SUCCESS"), run("QUEUED", null)])).toBe("pending");
  });

  it("understands legacy status contexts", () => {
    expect(summarizeChecks([{ __typename: "StatusContext", state: "SUCCESS" }])).toBe("pass");
    expect(summarizeChecks([{ __typename: "StatusContext", state: "PENDING" }])).toBe("pending");
    expect(summarizeChecks([{ __typename: "StatusContext", state: "ERROR" }])).toBe("fail");
  });
});

describe("parsePrView", () => {
  it("extracts the PR number, url and merged flag", () => {
    const out = JSON.stringify({
      number: 20,
      url: "https://github.com/paultyng/agentsd/pull/20",
      state: "OPEN",
      statusCheckRollup: [run("COMPLETED", "SUCCESS")],
    });
    expect(parsePrView(out)).toEqual({
      prNumber: 20,
      prUrl: "https://github.com/paultyng/agentsd/pull/20",
      merged: false,
      checks: "pass",
    });
    expect(parsePrView(JSON.stringify({ number: 3, state: "MERGED", statusCheckRollup: [] }))?.merged).toBe(true);
  });

  it("returns null for garbage", () => {
    expect(parsePrView("not json")).toBeNull();
    expect(parsePrView("{}")).toBeNull();
  });
});

describe("isGithubUrl", () => {
  it("accepts only github pull request pages", () => {
    expect(isGithubUrl("https://github.com/a/b/pull/1")).toBe(true);
    expect(isGithubUrl("https://evil.example/a/b/pull/1")).toBe(false);
    expect(isGithubUrl("file:///etc/passwd")).toBe(false);
    expect(isGithubUrl("https://github.com/a/b/pull/1 --flag")).toBe(false);
  });
});
