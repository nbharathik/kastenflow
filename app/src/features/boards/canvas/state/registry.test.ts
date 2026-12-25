import { afterEach, describe, expect, it, vi } from "vitest";

import type { BoardController } from "./controller";
import { KEPT, heldBoards, leaseBoard, rekeyBoard } from "./registry";

const fake = (path: string) => ({ path }) as unknown as BoardController;

afterEach(() => {
  rekeyBoard("a.canvas");
  rekeyBoard("b.canvas");
});

describe("the board registry", () => {
  it("gives a tab and an embed of the same path the same controller, across a remount", async () => {
    const load = vi.fn(async () => fake("a.canvas"));
    const tab = leaseBoard("a.canvas", load);
    const embed = leaseBoard("a.canvas", load);
    expect(await tab.board).toBe(await embed.board);
    tab.release();
    expect(heldBoards(), "the embed still holds it").toBe(1);
    embed.release();
    const again = leaseBoard("a.canvas", load);
    expect(await again.board).toBe(await embed.board);
    expect(load).toHaveBeenCalledTimes(1);
    again.release();
  });

  it("keeps the last boards nobody shows, and lets the one left longest ago go", async () => {
    const paths = Array.from({ length: KEPT + 1 }, (_, i) => `n${i}.canvas`);
    const load = vi.fn(async () => fake("n0.canvas"));
    for (const path of paths) {
      const lease = leaseBoard(path, path === "n0.canvas" ? load : async () => fake(path));
      await lease.board;
      lease.release();
      lease.release();
    }
    expect(heldBoards()).toBe(KEPT);
    leaseBoard("n0.canvas", load).release();
    expect(load, "the first one was let go").toHaveBeenCalledTimes(2);
    paths.forEach(rekeyBoard);
  });

  it("never lets go of a board with something unsaved, and lets go of those of another vault", async () => {
    const other = {};
    const lease = leaseBoard("a.canvas", async () => ({ path: "a.canvas", unsaved: true }) as unknown as BoardController);
    const old = leaseBoard("b.canvas", async () => fake("b.canvas"));
    await Promise.all([lease.board, old.board]);
    lease.release();
    old.release();
    leaseBoard("c.canvas", async () => fake("c.canvas"), other).release();
    expect(heldBoards()).toBe(2);
    rekeyBoard("c.canvas");
  });

  it("does not mix two boards, and a renamed board starts clean", async () => {
    const a = leaseBoard("a.canvas", async () => fake("a.canvas"));
    const b = leaseBoard("b.canvas", async () => fake("b.canvas"));
    expect(await a.board).not.toBe(await b.board);
    rekeyBoard("a.canvas");
    const fresh = leaseBoard("a.canvas", async () => fake("a.canvas"));
    expect(await fresh.board).not.toBe(await a.board);
    a.release();
    b.release();
    fresh.release();
  });

  it("forgets a board that could not be read", async () => {
    const lease = leaseBoard("a.canvas", () => Promise.reject(new Error("gone")));
    await expect(lease.board).rejects.toThrow("gone");
    expect(heldBoards()).toBe(0);
  });
});
