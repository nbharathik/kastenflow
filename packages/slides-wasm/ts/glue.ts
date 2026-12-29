// The generated glue of the WebAssembly (../pkg, built by scripts/build-wasm.mjs) is taken in here and nowhere else. Its code comes with
// the engine: a window that never needs one (the presenter's, for a deck of plain slides) does not load it.

import type * as Glue from "../pkg/slides_wasm.js";

/** The engine's functions. Before `loadGlue` is through, using one throws. */
export let glue: typeof Glue = new Proxy({} as typeof Glue, {
  get(_, name) {
    throw new Error(`The slide engine is not loaded, so ${String(name)} cannot be asked: call loadSlides first.`);
  },
});

/** Loads the glue and the WebAssembly behind it, from `source` when it is given. */
export async function loadGlue(source?: Glue.InitInput | Promise<Glue.InitInput>): Promise<void> {
  const loaded = await import("../pkg/slides_wasm.js");
  await loaded.default(source === undefined ? undefined : { module_or_path: source });
  glue = loaded;
}
