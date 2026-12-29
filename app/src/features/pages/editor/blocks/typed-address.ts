// What is typed into the small field of Ctrl+K. People leave the start of an
// address away: `example.com/a` would be saved as a file of that name beside
// the page, and the link would lead nowhere. So it is completed on the way in.

import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

const SITE = /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/u;
const MAIL = /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/;
/** Endings of files, which a site may have too (`.md`, `.zip`): alone, such a name is a file. */
const FILE = /^[^/]*\.(?:md|markdown|txt|pdf|csv|json|zip|png|jpe?g|gif|webp|svg|html?|docx?|xlsx?|pptx?|mp3|mp4|py|rs|sh)(?:#.*)?$/i;

/** The whole address for what was typed: `https://` before a site, `mailto:` before a mail address, anything else as it is. */
export function wholeAddress(typed: string): string {
  const text = typed.trim();
  if (MAIL.test(text)) return `mailto:${text}`;
  return SITE.test(text) && !FILE.test(text) ? `https://${text}` : text;
}

export const typedAddress = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_TYPED_ADDRESS"),
      view(view) {
        const root = view.dom.parentElement;
        // Before the field's own listener takes the address.
        const complete = (event: Event) => {
          const field = event.target instanceof Element ? event.target.closest(".milkdown-link-edit")?.querySelector("input") : null;
          if (!field || (event instanceof KeyboardEvent ? event.key !== "Enter" || event.isComposing : !(event.target as Element).closest(".confirm"))) return;
          const whole = wholeAddress(field.value);
          if (whole === field.value) return;
          field.value = whole;
          field.dispatchEvent(new Event("input", { bubbles: true }));
        };
        root?.addEventListener("keydown", complete, true);
        root?.addEventListener("click", complete, true);
        return {
          destroy() {
            root?.removeEventListener("keydown", complete, true);
            root?.removeEventListener("click", complete, true);
          },
        };
      },
    }),
);
