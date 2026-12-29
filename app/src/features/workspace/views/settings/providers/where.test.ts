import { describe, expect, it } from "vitest";

import { onThisComputer, sameServer, whereLine } from "./where";

describe("where a question goes", () => {
  it("knows this computer from any other", () => {
    for (const url of ["http://localhost:11434/v1", "http://127.0.0.1:8000", "http://[::1]:1234/v1", "HTTP://LOCALHOST/"]) expect(onThisComputer(url)).toBe(true);
    for (const url of ["http://localhost.example.com/v1", "http://192.168.1.4:8000/v1", "http://127.0.0.1.example.com", "localhost:8000", ""]) expect(onThisComputer(url)).toBe(false);
  });

  it("says it in one line", () => {
    expect(whereLine("anthropic", "https://api.anthropic.com", "", false)).toBe("Your question and the pages it needs go to Anthropic. The key stays in this computer's keychain.");
    expect(whereLine("openai", "http://localhost:11434/v1", "llama3", false)).toBe("Nothing leaves this computer.");
    // Asked here, but answered elsewhere.
    expect(whereLine("openai", "http://localhost:11434/v1", "gpt-oss:120b-cloud", false)).toContain("runs in the cloud");
    expect(whereLine("openai", "http://192.168.1.4:8000/v1", "", false)).toBe("Your question and the pages it needs go to 192.168.1.4.");
    expect(whereLine("openai", "", "", false)).toBe("Your question and the pages it needs go to the server you name.");
  });

  it("keeps one key for each server, whatever the path", () => {
    expect(sameServer("https://ai.example.org/v1", "https://ai.example.org/v2/")).toBe(true);
    expect(sameServer("https://ai.example.org/v1", "http://ai.example.org/v1")).toBe(false);
    expect(sameServer("", "")).toBe(false);
  });
});
