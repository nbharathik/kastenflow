import { describe, expect, it } from "vitest";

import type { VaultConfig } from "../../../../lib/vault/status-types";
import { copiedConfig } from "./copied-config";

const config = (remote: string, base_url: string) => ({ name: "Notes", git: { remote }, ai: { providers: [{ name: "Mine", kind: "openai", base_url, model: "m" }] } }) as unknown as VaultConfig;

describe("The vault's settings as they are copied", () => {
  it("have no password, token or key from an address written by hand", () => {
    const text = copiedConfig(config("https://me:secret-1@example.org/notes.git", "https://ai.example.org/v1?api-key=secret-2&version=3"));
    expect(text).not.toMatch(/secret|me:/);
    expect(JSON.parse(text).git.remote).toBe("https://example.org/notes.git");
    expect(copiedConfig(config("https://secret-3@example.org/notes.git", ""))).not.toContain("secret");
  });

  it("are otherwise what is in the vault, letter for letter", () => {
    for (const remote of ["https://example.org/notes.git", "git@example.org:me/notes.git", "ssh://git@example.org/me/notes.git", "/mnt/backup/notes.git"]) {
      const plain = config(remote, "http://localhost:8000/v1");
      expect(copiedConfig(plain)).toBe(JSON.stringify(plain, null, 2));
    }
  });
});
