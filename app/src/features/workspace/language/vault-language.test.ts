import { describe, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { setVaultLanguage, vaultLanguage } from "./vault-language";

describe("the vault's language", () => {
  it("is none until one is set, and keeps the other settings", async () => {
    const vault = new MemoryVault({});
    const before = await vault.getConfig();
    expect(await vaultLanguage(vault)).toBeNull();
    await setVaultLanguage(vault, "da");
    expect(await vaultLanguage(vault)).toBe("da");
    await expect(setVaultLanguage(vault, "danish please")).rejects.toThrow("not a language");
    await setVaultLanguage(vault, null);
    expect(await vaultLanguage(vault)).toBeNull();
    expect({ ...(await vault.getConfig()), language: undefined }).toEqual({ ...before, language: undefined });
  });

  it("is read from a page's head, and only a code is written there", async () => {
    const vault = new MemoryVault({ "library/a.md": "---\ntitle: A\n---\nHej.\n" });
    expect((await vault.setMeta("library/a.md", "language", "da")).text).toContain("\nlanguage: da\n");
    await expect(vault.setMeta("library/a.md", "language", "da_DK")).rejects.toThrow("code");
    expect((await vault.setMeta("library/a.md", "language", null)).text).not.toContain("language");
  });
});
