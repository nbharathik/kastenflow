import { describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../../lib/vault/types";
import { givenName, givenVersions, keepGiven, onGiven } from "./given";

const client = (parts: object) => parts as unknown as VaultClient;

describe("a version that was given", () => {
  it("is named by its day when nobody says otherwise, and whoever lists them hears of it", async () => {
    const nameVersion = vi.fn(async () => "c1");
    const heard = vi.fn();
    const stop = onGiven(heard);
    await keepGiven(client({ nameVersion }), "library/a.deck", "  ");
    expect(nameVersion).toHaveBeenCalledWith("library/a.deck", givenName());
    await keepGiven(client({ nameVersion }), "library/a.deck", " Given at the seminar ");
    expect(nameVersion).toHaveBeenLastCalledWith("library/a.deck", "Given at the seminar");
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    expect(givenName(new Date(2026, 11, 25))).toBe("Given on Friday 25 December");
  });

  it("is listed from the named entries alone, or picked out of the history", async () => {
    const entry = { id: "c1", label: "Given at the seminar", time: 7 };
    const listed = [{ id: "c1", name: "Given at the seminar", at: 7 }];
    expect(await givenVersions(client({ namedVersions: async () => [entry] }), "a.deck")).toEqual(listed);
    expect(await givenVersions(client({ history: async () => [{ id: "c2", time: 9 }, entry] }), "a.deck")).toEqual(listed);
  });
});
