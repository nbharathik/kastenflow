import { describe, expect, it } from "vitest";

import type { PropDef } from "../../../../lib/vault/types";
import { addOption, addProperty, hasOptions, moveOption, removeOption, renameOption } from "./option-edit";

const defs: PropDef[] = [
  { key: "status", type: "select", options: ["Todo", "Doing", "Done"] },
  { key: "points", type: "number", options: [] },
];
const status = (next: PropDef[] | null) => next?.find((d) => d.key === "status")?.options;

describe("option edits", () => {
  it("knows which types have options", () => {
    expect(hasOptions("select")).toBe(true);
    expect(hasOptions("multi_select")).toBe(true);
    expect(hasOptions("text")).toBe(false);
  });

  it("adds an option at the end, once, without regard to case", () => {
    expect(status(addOption(defs, "status", " Blocked "))).toEqual(["Todo", "Doing", "Done", "Blocked"]);
    expect(addOption(defs, "status", "done")).toBeNull();
    expect(addOption(defs, "status", "  ")).toBeNull();
    expect(addOption(defs, "nope", "x")).toBeNull();
  });

  it("renames an option in place, refusing empty and taken names", () => {
    expect(status(renameOption(defs, "status", "Doing", "Active"))).toEqual(["Todo", "Active", "Done"]);
    expect(renameOption(defs, "status", "Doing", "done")).toBeNull();
    expect(renameOption(defs, "status", "Doing", " ")).toBeNull();
    expect(renameOption(defs, "status", "Doing", "Doing")).toBeNull();
    // Only the case changes.
    expect(status(renameOption(defs, "status", "Doing", "doing"))).toEqual(["Todo", "doing", "Done"]);
  });

  it("moves an option one place, and not past the ends", () => {
    expect(status(moveOption(defs, "status", "Done", -1))).toEqual(["Todo", "Done", "Doing"]);
    expect(moveOption(defs, "status", "Todo", -1)).toBeNull();
    expect(moveOption(defs, "status", "Done", 1)).toBeNull();
  });

  it("removes an option and leaves other properties as they were", () => {
    const next = removeOption(defs, "status", "Doing")!;
    expect(status(next)).toEqual(["Todo", "Done"]);
    expect(next[1]).toBe(defs[1]);
  });

  it("adds a property by name and type, refusing an empty, reserved or taken name", () => {
    expect(addProperty(defs, " owner ", "select")).toEqual({ key: "owner", defs: [...defs, { key: "owner", type: "select", options: [] }] });
    expect(addProperty(defs, "STATUS", "text")).toBeNull();
    expect(addProperty(defs, "Title", "text")).toBeNull();
    expect(addProperty(defs, " ", "text")).toBeNull();
    // A name the core or the Tag Database editor would refuse.
    for (const bad of ["a:b", "#x", "Due date", "1st"]) expect(addProperty(defs, bad, "text"), bad).toBeNull();
  });
});
