import "./live.css";

import { memo, useMemo, useRef, type CSSProperties } from "react";

import { useInView, useTick } from "../../data/tick";
import { all, pick, yes } from "../../model/table";
import type { PartProps } from "../host";
import { differenceTo, faceAt, handsAt, zoneOf, type Zone } from "./clock-time";
import { Title } from "./Title";

/** The time here, or in the zones it names: one large, several side by side. */
export const ClockPart = memo(function ClockPart({ part }: PartProps) {
  const box = useRef<HTMLDivElement>(null);
  const seconds = yes(part, "seconds");
  const now = useTick(seconds ? "second" : "minute", useInView(box));
  const zones = useMemo(() => {
    const named = all(part, "zone").map(zoneOf);
    return named.length > 0 ? named : [{ name: "", zone: undefined }];
  }, [part]);
  const hours = pick(part, "hours");
  const shown = { hours: hours === "12" || hours === "24" ? hours : undefined, seconds, date: yes(part, "date"), dial: pick(part, "face") === "dial", many: zones.length > 1 } as const;
  return (
    <div ref={box} className="kasten-w-clock">
      <Title text={part.title} />
      <div className="kasten-w-clock-row" data-many={shown.many || undefined}>
        {zones.map((zone, i) => (
          <Face key={i} at={now} zone={zone} {...shown} />
        ))}
      </div>
    </div>
  );
});

interface FaceProps {
  at: number;
  zone: Zone;
  hours: "12" | "24" | undefined;
  seconds: boolean;
  date: boolean;
  dial: boolean;
  many: boolean;
}

function Face({ at, zone: { name, zone }, hours, seconds, date, dial, many }: FaceProps) {
  const face = faceAt(at, zone, { hours, seconds, brief: many });
  if (!face) {
    return (
      <div className="kasten-w-clock-face">
        {name && many && <div className="kasten-w-fact">{name}</div>}
        <div className="kasten-w-big">–</div>
        <div className="kasten-w-fact">No time zone called “{zone}”</div>
      </div>
    );
  }
  const difference = zone === undefined ? "" : differenceTo(at, zone);
  const facts = [name && !many ? name : "", date ? face.day : "", difference].filter(Boolean).join(" · ");
  return (
    // One picture with the time to the minute: a region that is read out each second would talk without end.
    <div className="kasten-w-clock-face" role="img" aria-label={[name, face.minute, date ? face.day : "", difference].filter(Boolean).join(", ")}>
      {name && many && <div className="kasten-w-fact">{name}</div>}
      {dial ? <Dial at={at} zone={zone} seconds={seconds} /> : <div className="kasten-w-big">{face.time}</div>}
      {facts && <div className="kasten-w-fact">{facts}</div>}
    </div>
  );
}

const TICKS = Array.from({ length: 12 }, (_, i) => i * 30);
const turned = (degrees: number): CSSProperties => ({ transform: `rotate(${degrees}deg)` });

function Dial({ at, zone, seconds }: { at: number; zone: string | undefined; seconds: boolean }) {
  const hands = handsAt(at, zone);
  return (
    <svg viewBox="0 0 96 96" className="kasten-w-dial" aria-hidden="true">
      <circle cx="48" cy="48" r="46.5" />
      {TICKS.map((degrees) => (
        <line key={degrees} className="is-tick" x1="48" x2="48" y1="6" y2={degrees % 90 === 0 ? 12 : 9} style={turned(degrees)} />
      ))}
      <line className="is-hand is-hour" x1="48" x2="48" y1="48" y2="25" style={turned(hands.hour)} />
      <line className="is-hand" x1="48" x2="48" y1="48" y2="14" style={turned(hands.minute)} />
      {seconds && <line className="is-hand is-second" x1="48" x2="48" y1="55" y2="13" style={turned(hands.second)} />}
      <circle className="is-pin" cx="48" cy="48" r="2" />
    </svg>
  );
}
