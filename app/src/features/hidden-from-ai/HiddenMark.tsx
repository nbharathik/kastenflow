import { Icon } from "../../ui/Icon";
import { useHiddenFromAi } from "./store";

export const HIDDEN_LABEL = "Hidden from AI";

/** The quiet mark on something no AI sees; nothing on all the rest. */
export function HiddenMark({ path, folder, className = "", iconClass = "size-3.5" }: { path: string | null | undefined; folder?: boolean; className?: string; iconClass?: string }) {
  if (!useHiddenFromAi(path, folder)) return null;
  return (
    <span role="img" aria-label={HIDDEN_LABEL} title={HIDDEN_LABEL} data-hidden-mark="" className={`inline-grid shrink-0 place-items-center text-muted ${className}`}>
      <Icon name="eye-off" className={iconClass} />
    </span>
  );
}
