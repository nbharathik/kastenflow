// "Follow the page in front", at the foot of the "+" menu: whether the
// thread's page chip changes with the page being looked at.

import { Icon } from "../../../ui/Icon";
import { useChat } from "../store";
import { following, type ComposerThread } from "../thread";

export function FollowToggle({ thread }: { thread: ComposerThread }) {
  const follow = following(thread);
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={follow}
      className="kasten-chat-follow"
      title={follow ? "The first chip changes with the page you are looking at. Press to keep the one it names." : "The first chip stays as it is. Press to follow the page you are looking at."}
      onClick={() => useChat.getState().setFollow(thread.id, !follow)}
    >
      <Icon name="link" className="size-4" />
      <span className="kasten-chat-menu-label">Follow the page in front</span>
      {follow && <Icon name="check" className="size-4" />}
    </button>
  );
}
