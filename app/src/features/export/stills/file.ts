import type { Still } from "../types";
import type { StillContext, Thing } from "./registry";

export async function stillOf(thing: Thing, _ctx: StillContext): Promise<Still> {
  return { title: thing.label, description: thing.label };
}
