// The animations in a chat's answers: a new one is put right once, and nothing that is only looked at again asks the model.

import { beforeEach, expect, it, vi } from "vitest";

import { checkCode } from "../draw";
import { mendBlock, nameOf, openBlock, stopBlock, useBlocks } from "./blocks";
import { found, modelAnswering, programSaying } from "./testing";

vi.mock("../draw", async (actual) => ({ ...(await actual<typeof import("../draw")>()), checkCode: vi.fn() }));
const check = vi.mocked(checkCode);
const code = programSaying("Broken");
const FRESH = { fresh: true, words: "a ball" };
const runOf = () => useBlocks.getState().runs[nameOf(code)];
const ready = () => vi.waitFor(() => expect(runOf()).toMatchObject({ doing: null }));

beforeEach(() => {
  check.mockReset();
  localStorage.clear();
  useBlocks.setState({ runs: {} });
});

it("a new block is mended once, and seen again it asks nobody", async () => {
  const { asked } = await modelAnswering([programSaying("Mended")]);
  check.mockResolvedValueOnce(found(0, "no")).mockResolvedValue(found(0));
  openBlock(code, FRESH);
  await ready();
  expect(runOf()?.made?.settings.title).toBe("Mended");
  openBlock(code, FRESH);
  // After the app was started again, what was put right is still there.
  useBlocks.setState({ runs: {} });
  openBlock(code, { ...FRESH, fresh: false });
  await ready();
  expect(runOf()?.made?.settings.title).toBe("Mended");
  expect(asked).toHaveLength(1);
});

it("a block of an old chat is only tried, until the person asks", async () => {
  const { asked } = await modelAnswering([programSaying("Mended")]);
  check.mockResolvedValueOnce(found(0, "no")).mockResolvedValue(found(0));
  openBlock(code, { ...FRESH, fresh: false });
  await ready();
  expect(asked).toHaveLength(0);
  expect(runOf()?.made?.result.error?.message).toBe("no");
  check.mockReset();
  check.mockResolvedValueOnce(found(0, "no")).mockResolvedValue(found(0));
  mendBlock(code, FRESH);
  await vi.waitFor(() => expect(runOf()?.made?.settings.title).toBe("Mended"));
  expect(asked).toHaveLength(1);
});

it("stopped while it is mended, it shows what there is", async () => {
  await modelAnswering([() => new Promise(() => {})]);
  check.mockResolvedValue(found(1));
  openBlock(code, FRESH);
  await vi.waitFor(() => expect(runOf()?.doing?.doing).toBe("mending"));
  stopBlock(code);
  await ready();
  expect(runOf()).toMatchObject({ error: null, made: { settings: { title: "Broken" } } });
});
