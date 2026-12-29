import { closeSlideAsk, useSlideAsk } from "./asks";
import { CopyToDialog } from "./CopyToDialog";
import { InsertKept } from "./InsertKept";
import { KeepSlideDialog } from "./KeepSlideDialog";
import { KeepVersionDialog } from "./KeepVersionDialog";
import { VersionView } from "./VersionView";

/** The dialog for what is asked now. */
export default function SlideAsks() {
  const ask = useSlideAsk((s) => s.ask);
  switch (ask?.kind) {
    case "copy":
      return <CopyToDialog slides={ask.slides} onDone={ask.onDone} onClose={closeSlideAsk} />;
    case "keep":
      return <KeepSlideDialog slide={ask.slide} onClose={closeSlideAsk} />;
    case "insert":
      return <InsertKept path={ask.path} after={ask.after} onClose={closeSlideAsk} />;
    case "version":
      return <KeepVersionDialog path={ask.path} onClose={closeSlideAsk} />;
    case "look":
      return <VersionView key={ask.version.id} deck={ask.path} version={ask.version} onClose={closeSlideAsk} />;
    default:
      return null;
  }
}
