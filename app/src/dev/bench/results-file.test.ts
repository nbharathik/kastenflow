import { describe, expect, it } from "vitest";

import { resultsFile } from "./results-file";

describe("resultsFile", () => {
  it("names the file by date, scenario, env and time", () => {
    const now = new Date(2026, 11, 5, 9, 4, 7);
    expect(resultsFile({ scenario: "open", env: "preview" }, now)).toBe("dev/perf/results/2026-12-05-open-preview-090407.json");
  });

  it("refuses a bad scenario or env", () => {
    const now = new Date();
    expect(() => resultsFile({ scenario: "Open", env: "dev" }, now)).toThrow();
    expect(() => resultsFile({ scenario: "", env: "dev" }, now)).toThrow();
    expect(() => resultsFile({ scenario: "a".repeat(41), env: "dev" }, now)).toThrow();
    expect(() => resultsFile({ scenario: "open", env: "dev/x" }, now)).toThrow();
    expect(() => resultsFile({ scenario: 3, env: "dev" }, now)).toThrow();
  });

  it("refuses a path with ..", () => {
    expect(() => resultsFile({ scenario: "../../x", env: "dev" }, new Date())).toThrow();
    expect(() => resultsFile({ scenario: "open", env: ".." }, new Date())).toThrow();
  });
});
