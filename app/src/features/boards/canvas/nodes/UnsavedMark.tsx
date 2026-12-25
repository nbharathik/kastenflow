// The mark on something whose words its file did not take: they are shown, and
// kept on this computer, and a click tries to save them again.

import { useBoard, useBoardState } from "../context";

export function UnsavedMark({ id }: { id: string }) {
  const board = useBoard();
  const unsaved = useBoardState((s) => s.unsaved.has(id));
  if (!unsaved) return null;
  return (
    <button
      type="button"
      className="kasten-unsaved-mark nodrag nopan"
      aria-label="Not saved. Try again"
      title="These words are not in the file yet. Try again"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        void board.flush();
      }}
    >
      Not saved
    </button>
  );
}
