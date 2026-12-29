// A web address typed or pasted into an empty picture.

import type { EditorView } from "@milkdown/kit/prose/view";

import type { WebPictures } from "../files";
import { webAddress } from "./address";
import { keepPictures } from "./state";

/** An address given to an empty picture is a picture asked for: it is kept at once. Listened for here and not seen in the
 * document, as a page an agent wrote or an undo brings addresses too, and those wait for a press. */
export function keepWhatIsGiven(dom: HTMLElement, view: EditorView, getPos: () => number | undefined, webOf: () => WebPictures | undefined): void {
  const take = (event: Event, text: string): void => {
    const web = webOf();
    const address = webAddress(text);
    const pos = getPos();
    if (!address || !web || pos === undefined || !view.editable) return;
    event.preventDefault();
    event.stopPropagation();
    view.dispatch(view.state.tr.setNodeAttribute(pos, "src", address));
    void keepPictures(view, web, [address]);
  };
  const field = (event: Event) => (event.target instanceof HTMLInputElement && event.target.classList.contains("link-input-area") ? event.target : null);
  dom.addEventListener(
    "keydown",
    (event) => {
      const input = field(event);
      if (input && event.key === "Enter" && !event.isComposing) take(event, input.value);
    },
    true,
  );
  dom.addEventListener(
    "paste",
    (event) => {
      if (field(event)?.value === "") take(event, event.clipboardData?.getData("text/plain").trim() ?? "");
    },
    true,
  );
  dom.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Element && event.target.closest(".confirm")) take(event, dom.querySelector<HTMLInputElement>(".link-input-area")?.value ?? "");
    },
    true,
  );
  // The field's own small preview could not load it, and would show a broken picture.
  dom.addEventListener("input", (event) => {
    const input = field(event);
    if (input) dom.classList.toggle("is-web-address", webAddress(input.value) !== null);
  });
}
