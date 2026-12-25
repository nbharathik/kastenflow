import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ACK_BYTES, ACK_MS, Acks, Typed } from "./flow";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("what was drawn is told", () => {
  it("in one go for many small pieces, and at once when it is much", () => {
    const send = vi.fn(() => true);
    const acks = new Acks(send);
    acks.add(10);
    acks.add(20);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(ACK_MS);
    expect(send.mock.calls).toEqual([[30]]);
    acks.add(ACK_BYTES);
    expect(send).toHaveBeenLastCalledWith(ACK_BYTES);
    vi.runAllTimers();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("only once the terminal has its id, and then in full", () => {
    let ready = false;
    const send = vi.fn((_bytes: number) => ready);
    const acks = new Acks(send);
    acks.add(5);
    vi.runAllTimers();
    ready = true;
    acks.add(7);
    acks.flush();
    expect(send).toHaveBeenLastCalledWith(12);
  });
});

describe("what is typed is sent", () => {
  it("in its order, with what came meanwhile together", async () => {
    const sent: string[] = [];
    let arrive = () => {};
    const typed = new Typed((data) => {
      sent.push(data);
      return new Promise((done) => (arrive = done));
    });
    typed.add("a");
    typed.add("b");
    typed.add("c");
    expect(sent).toEqual(["a"]);
    arrive();
    await vi.waitFor(() => expect(sent).toEqual(["a", "bc"]));
  });

  it("after the terminal runs, when it was typed before", () => {
    const sent: string[] = [];
    let runs = false;
    const typed = new Typed((data) => (runs ? (sent.push(data), Promise.resolve()) : null));
    typed.add("ls");
    expect(sent).toEqual([]);
    runs = true;
    void typed.next();
    expect(sent).toEqual(["ls"]);
  });
});
