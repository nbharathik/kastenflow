// One field beside a suggested change: what the person would rather have.

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "../../ui/Button";
import { Popup } from "../pages/page/Popup";

const WIDTH = 340;
const EDGE = 8;
const HEIGHT = 60;

export function WishPopup({ anchor, name, onClose, onSend }: { anchor: HTMLElement; name: string; onClose: () => void; onSend: (wish: string) => void }) {
  const [wish, setWish] = useState("");
  const at = useRef<HTMLElement | null>(anchor);
  const [spot, setSpot] = useState({ left: EDGE, top: EDGE });
  // Under its button, inside the window.
  useLayoutEffect(() => {
    const box = anchor.getBoundingClientRect();
    const under = box.bottom + 6;
    setSpot({
      left: Math.max(EDGE, Math.min(box.left, window.innerWidth - WIDTH - EDGE)),
      top: under + HEIGHT > window.innerHeight ? Math.max(EDGE, box.top - HEIGHT) : under,
    });
  }, [anchor]);
  return createPortal(
    <Popup label="Change this" className="sg-wish-popup" style={spot} anchor={at} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (wish.trim()) onSend(wish);
        }}
      >
        <input className="ui-field" value={wish} onChange={(event) => setWish(event.target.value)} placeholder="Shorter, keep the first sentence…" aria-label={`What ${name} should do instead`} />
        <Button type="submit" size="sm" disabled={!wish.trim()}>
          Send
        </Button>
      </form>
    </Popup>,
    document.body,
  );
}
