/** A part's title over what it shows; nothing for a part without one. */
export function Title({ id, text }: { id?: string; text: string }) {
  return text ? (
    <div id={id} className="kasten-w-title">
      {text}
    </div>
  ) : null;
}
