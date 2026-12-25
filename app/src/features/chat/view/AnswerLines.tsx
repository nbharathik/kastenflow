// What an answer says about how it ended, besides its text: paused with a way
// to go on, or finished with nothing to say. (Failed is in Failure.tsx.)

import { useChat } from "../store";
import type { Answer } from "../thread";
import { useNewest } from "./use-newest";

/** An answer that stopped short for a reason that is no failure (a limit, a loop, the app closing): a calm
 * line that says why, and Continue to let it go on where it stopped. Only the newest can be continued. */
export function PausedLine({ answer, thread }: { answer: Answer; thread: string }) {
  const pause = useChat((s) => s.threads[thread]?.pause);
  const newest = useNewest(answer, thread);
  if (!pause || !newest) return <p className="kasten-chat-status">Paused</p>;
  return (
    <div className="kasten-chat-paused" role="status">
      <span>{pause.detail}</span>
      <button type="button" onClick={() => void useChat.getState().continueThread(thread)}>
        Continue
      </button>
    </div>
  );
}

/** An answer that ended well and said nothing. */
export function EmptyLine({ answer, thread }: { answer: Answer; thread: string }) {
  const newest = useNewest(answer, thread);
  return (
    <div className="kasten-chat-failure">
      <span className="kasten-chat-status">No reply came back</span>
      {newest && (
        <button type="button" onClick={() => void useChat.getState().retry(thread)}>
          Retry
        </button>
      )}
    </div>
  );
}
