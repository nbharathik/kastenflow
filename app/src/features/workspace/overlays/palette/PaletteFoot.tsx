import { Icon } from "../../../../ui/Icon";
import { editorKeys } from "../../../shortcuts/editor-keys";

interface Props {
  /** The list shows what else can be done with a row. */
  acting: boolean;
  /** The chosen row has more to it. */
  more: boolean;
  commands: boolean;
  /** The rows keep the words after a `+`. */
  keeping: boolean;
  onCommands(): void;
  /** Whether the preview is shown; null where there is no room for one. */
  preview: boolean | null;
  onPreview(): void;
}

function Key({ does, keys, off }: { does: string; keys: string; off?: boolean }) {
  return (
    <span data-off={off || undefined}>
      {does} <kbd>{editorKeys(keys)}</kbd>
    </span>
  );
}

/** The quiet line under the list. */
export function PaletteFoot({ acting, more, commands, keeping, onCommands, preview, onPreview }: Props) {
  return (
    <div className="kasten-palette-keys">
      {acting ? (
        <>
          <Key does="Do it" keys="Enter" />
          <Key does="Back" keys="Tab" />
        </>
      ) : keeping ? (
        <>
          <Key does="Keep" keys="Enter" />
          <Key does="Keep and open" keys="Ctrl+Enter" />
        </>
      ) : (
        <>
          <Key does="Open" keys="Enter" />
          <Key does="Beside" keys="Shift+Enter" />
          <Key does="New tab" keys="Ctrl+Enter" />
          <Key does="More" keys="Tab" off={!more} />
        </>
      )}
      <span className="kasten-palette-keys-end">
        <button type="button" aria-pressed={commands} onClick={onCommands}>
          Only commands <kbd>&gt;</kbd>
        </button>
        {preview !== null && (
          <button type="button" aria-label="Preview" aria-pressed={preview} title={preview ? "Hide the preview" : "Show a preview"} onClick={onPreview}>
            <Icon name="panel" />
          </button>
        )}
      </span>
    </div>
  );
}
