// A live thing as plain blocks with the pictures they show, for whoever writes a page without collecting it (publishing).

import type { Block } from "@kastenflow/web-viewer/render";

import { Assets } from "../collect/assets";
import { blocksOfStill } from "../collect/expand";
import type { Asset } from "../types";
import { kindOf, stillOf, type StillContext, type Thing } from "./registry";

export interface StillBlocks {
  blocks: Block[];
  /** The pictures in `blocks`, by the path a figure names them with. */
  assets: Map<string, Asset>;
}

/** What stands for `thing`; null for one the app does not draw as anything else (code is code). */
export async function stillBlocks(thing: Thing, ctx: StillContext): Promise<StillBlocks | null> {
  const kind = kindOf(thing, ctx);
  if (!kind) return null;
  const assets = new Assets((path) => ctx.client.readAsset(path));
  const blocks = await blocksOfStill(await stillOf(kind, thing, ctx), thing.target, assets);
  return { blocks, assets: assets.found };
}
