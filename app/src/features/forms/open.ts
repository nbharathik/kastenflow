// Going to a form: from a tag's "New" and "More", Ctrl+K and the quick note.
// A form is a page, so it is opened as one; what is wanted of it once it is
// there (the first field, or its settings) waits here for it. The list of
// forms and the form itself load when they are asked for.

import { useWorkspace } from "../workspace/store";

type Wanted = { path: string; what: "fill" | "setup" };

let wanted: Wanted | null = null;
const waiting = new Set<() => void>();

/** What the form on this page is to begin with, once. */
export function takeWanted(path: string): Wanted["what"] | null {
  if (wanted?.path !== path) return null;
  const { what } = wanted;
  wanted = null;
  return what;
}

/** Tells a form that is on screen already. */
export function onWanted(listener: () => void): () => void {
  waiting.add(listener);
  return () => void waiting.delete(listener);
}

/** Opens the page and puts the keys in its form's first field. */
export function openForm(path: string, what: Wanted["what"] = "fill"): void {
  wanted = { path, what };
  useWorkspace.getState().openPath(path);
  for (const listener of [...waiting]) listener();
}

const failed = (err: unknown) => useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");

/** Makes a page with a form for `tag`, and opens it with its fields to choose. */
export async function makeForm(tag: string, project: string | null = null): Promise<void> {
  const [{ newFormLines, tagName }, { fenceOf }, { schemaOf }, { useTags }] = await Promise.all([import("./spec"), import("../widgets/ask/fence"), import("../panel/properties/schemas"), import("../tags/store")]);
  if (useTags.getState().schemas === null) await useTags.getState().load();
  const schema = schemaOf(useTags.getState().schemas, tag) ?? null;
  const made = await useWorkspace.getState().create({ kind: "page", title: `${tagName(tag)} form`, icon: "icon:list-plus", project, body: `${fenceOf(newFormLines(schema?.name ?? tag, schema))}\n` }, false);
  if (made) openForm(made.meta.path, "setup");
}

/** "New with a form…" of a tag: its form, a choice when it has several, a new one when it has none. */
export async function newWithForm(tag: string, project: string | null = null): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  try {
    const { findForms } = await import("./find");
    const forms = await findForms(client, tag);
    if (forms.length === 1) openForm(forms[0]!.path);
    else if (forms.length === 0) await makeForm(tag, project);
    else await chooseForm(tag, project);
  } catch (err) {
    failed(err);
  }
}

let choosing = false;

/** The forms to choose from, of the vault or of one tag, with a new one at the end. */
export async function chooseForm(tag: string | null = null, project: string | null = null): Promise<void> {
  if (choosing || !useWorkspace.getState().client) return;
  choosing = true;
  try {
    const [{ createRoot }, { createElement }, { FormPicker }] = await Promise.all([import("react-dom/client"), import("react"), import("./FormPicker")]);
    const root = createRoot(document.createElement("div"));
    root.render(
      createElement(FormPicker, {
        tag,
        project,
        onClose: () => {
          choosing = false;
          root.unmount();
        },
      }),
    );
  } catch (err) {
    choosing = false;
    failed(err);
  }
}
