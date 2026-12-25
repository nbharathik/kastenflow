// Tells the page when columns were made in it, so it can offer them more room.

import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

import { linksOf } from "../links";
import { COLUMNS_MADE } from "./edit";

const key = new PluginKey<number>("KASTEN_COLUMNS_OFFER");

export const columnsOffer = $prose(
  (ctx) =>
    new Plugin<number>({
      key,
      state: { init: () => 0, apply: (tr, made) => (tr.getMeta(COLUMNS_MADE) ? made + 1 : made) },
      view: () => ({
        update(view, before) {
          if (key.getState(view.state) !== key.getState(before)) linksOf(ctx).madeColumns?.();
        },
      }),
    }),
);
