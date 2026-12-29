// The chat's latest words could not be saved (a full disk, most likely): said
// above the message box for as long as it is so. It is tried again on its own;
// the button tries at once.

import "../harness.css";

import { Button } from "../../../ui/Button";
import { flushSaves, useChat } from "../store";

export function NotKept({ id }: { id: string }) {
  const why = useChat((s) => s.notKept[id]);
  if (why === undefined) return null;
  return (
    <div className="kasten-chat-notkept" role="alert">
      <p>
        This chat could not be saved. It stays here while the app is open, and is tried again. <small>{why}</small>
      </p>
      <Button size="sm" onClick={() => void flushSaves()}>
        Try now
      </Button>
    </div>
  );
}
