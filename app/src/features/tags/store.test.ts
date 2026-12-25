import { beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { useTags } from "./store";

const yaml = (name: string, option: string) => `name: ${name}\nproperties:\n  - {key: status, type: select, options: [${option}]}\n`;

beforeEach(async () => {
  useTags.setState({ schemas: null });
  await useWorkspace.getState().connect({ client: new MemoryVault({ "tags/a.yaml": yaml("a", "Todo"), "tags/b.yaml": yaml("b", "Todo") }) });
  await useTags.getState().load();
});

it("keeps the schemas that say the same when they are read again", async () => {
  const before = useTags.getState().schemas!;
  await useTags.getState().load();
  expect(useTags.getState().schemas).toBe(before);
  await useWorkspace.getState().connect({ client: new MemoryVault({ "tags/a.yaml": yaml("a", "Todo"), "tags/b.yaml": yaml("b", "Done") }) });
  await useTags.getState().load();
  const after = useTags.getState().schemas!;
  expect(after[0]).toBe(before[0]);
  expect(after[1]!.properties[0]!.options).toEqual(["Done"]);
});
