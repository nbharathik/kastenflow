// Writing an animation in rounds: what goes to the model, which try is kept, and that it can be stopped at any point. The model and the
// check are stand-ins.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkCode } from "../draw";
import { useChat } from "../../chat/store";
import { found, modelAnswering, programSaying } from "./testing";
import { CUT_OFF } from "./parse";
import { inWords, isBetter, NoModel, writeProgram } from "./writer";

vi.mock("../draw", async (actual) => ({ ...(await actual<typeof import("../draw")>()), checkCode: vi.fn() }));
const check = vi.mocked(checkCode);

beforeEach(() => check.mockReset());

describe("writing a program", () => {
  it("gives it with the name, the steps and the still its file keeps", async () => {
    const { asked, vault } = await modelAnswering([`\`\`\`js\n${programSaying("A queue")}\`\`\``]);
    check.mockResolvedValue(found(0));
    const made = await writeProgram({ words: "how a queue works", context: "Queues are fair." });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ action: "animate", instruction: "how a queue works", selection: "Queues are fair." });
    expect(made).toMatchObject({ code: programSaying("A queue"), still: "<circle/>", rounds: 0 });
    expect(made.settings).toMatchObject({ title: "A queue", steps: [{ name: "One", at: 0 }, { name: "Two", at: 1 }], still: { step: 1, time: 2 } });
    expect(await vault.animations()).toEqual([]);
  });

  it("sends what is wrong back, and gives the mended one", async () => {
    const { asked } = await modelAnswering([programSaying("Broken"), programSaying("Mended")]);
    check.mockResolvedValueOnce(found(0, "ball is not defined")).mockResolvedValueOnce(found(0));
    const said: string[] = [];
    const made = await writeProgram({ words: "a ball", onRound: (now) => said.push(inWords(now)) });
    expect(asked[1]).toMatchObject({ program: programSaying("Broken"), instruction: "a ball" });
    expect(asked[1]!.check).toContain("ball is not defined");
    expect(made).toMatchObject({ rounds: 1, settings: { title: "Mended" } });
    expect(said).toEqual(["Writing", "Trying it", "Putting one thing right"]);
  });

  it("stops after two rounds and keeps the best try", async () => {
    const { asked } = await modelAnswering(["One", "Two", "Three"].map(programSaying));
    check.mockResolvedValueOnce(found(3)).mockResolvedValueOnce(found(1)).mockResolvedValueOnce(found(0, "worse"));
    const made = await writeProgram({ words: "a ball" });
    expect(asked).toHaveLength(3);
    expect(made.settings.title).toBe("Two");
    expect(made.result.warnings).toHaveLength(1);
  });

  it("keeps what it has when the model fails while mending", async () => {
    await modelAnswering([programSaying("One"), new Error("The provider is busy")]);
    check.mockResolvedValue(found(2));
    expect((await writeProgram({ words: "a ball" })).settings.title).toBe("One");
  });

  it("says plainly that an answer was cut off, and that there is no model", async () => {
    await modelAnswering([async () => ({ text: programSaying("Half"), stopped: false, note: "The answer reached its length limit" })]);
    await expect(writeProgram({ words: "a ball" })).rejects.toThrow(CUT_OFF);
    useChat.setState({ providers: [] });
    await expect(writeProgram({ words: "a ball" })).rejects.toBeInstanceOf(NoModel);
  });

  it("changes one there is: a name the person gave stays, and the inputs are told", async () => {
    const { asked } = await modelAnswering([programSaying("Sales")]);
    check.mockResolvedValue(found(0));
    const settings = { title: "My sales", loop: true, inputs: [{ name: "sales", kind: "table" as const, value: "month,amount\nMay,3" }] };
    const made = await writeProgram({ words: "slower", current: { settings, code: programSaying("Sales") } });
    expect(asked[0]).toMatchObject({ program: programSaying("Sales"), instruction: "slower" });
    expect(asked[0]!.inputs).toContain("sales (table): begins\nmonth,amount");
    expect(made.settings).toMatchObject({ title: "My sales", loop: true, inputs: settings.inputs });
  });
});

describe("stopping", () => {
  const never = () => new Promise<never>(() => {});

  it("ends a program being written, and tells the model", async () => {
    const { asked, stops } = await modelAnswering([never]);
    const stop = new AbortController();
    const work = writeProgram({ words: "a ball", signal: stop.signal });
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    stop.abort();
    await expect(work).rejects.toMatchObject({ name: "AbortError" });
    expect(stops).toEqual([asked[0]!.id]);
  });

  it("ends a check, a round, and one that never began; the best try was handed on", async () => {
    const { asked } = await modelAnswering([programSaying("One"), programSaying("Two"), never]);
    const early = new AbortController();
    early.abort();
    await expect(writeProgram({ words: "a ball", signal: early.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(asked).toHaveLength(0);

    check.mockImplementationOnce(never);
    const during = new AbortController();
    const trying = writeProgram({ words: "a ball", signal: during.signal, onRound: ({ doing }) => doing === "trying" && setTimeout(() => during.abort()) });
    await expect(trying).rejects.toMatchObject({ name: "AbortError" });

    check.mockResolvedValue(found(1));
    const mending = new AbortController();
    const best = vi.fn();
    const work = writeProgram({ words: "a ball", signal: mending.signal, onBest: best, onRound: ({ doing }) => doing === "mending" && setTimeout(() => mending.abort()) });
    await expect(work).rejects.toMatchObject({ name: "AbortError" });
    expect(best).toHaveBeenCalledOnce();
  });
});

it("one that runs is better than one that does not, and fewer remarks than more", () => {
  expect(isBetter(found(9), found(0, "no"))).toBe(true);
  expect(isBetter(found(0, "no"), found(9))).toBe(false);
  expect(isBetter(found(1), found(2))).toBe(true);
  expect(isBetter(found(2), found(2))).toBe(false);
});
