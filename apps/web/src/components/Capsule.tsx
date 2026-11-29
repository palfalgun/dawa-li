import { animate, useInView, useReducedMotion } from "framer-motion";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

/*
 * A capsule, like the pill in our logo, that comes together. Its body drops in and lands on
 * its shadow with a small hop, its white cap comes down and closes it, and it rests whole.
 *
 * The idea is from the "Pestle Pharmacy Hero" by Kedhareswer Naidu, which is under the MIT
 * licence: https://21st.dev/@kedhareswer/components/pestle-pharmacy-hero. There a closed
 * capsule drops in and is pulled open, in two photographs fetched from its maker's site.
 * Here the movement runs the other way, so that the capsule is not left in two pieces, and
 * the capsule is our own drawing, in the app's colours: the page needs nothing from the
 * internet.
 *
 * It is a picture and says nothing: a screen reader skips it. It moves once.
 *  - In view as the page opens: the whole of it, from the drop on.
 *  - Further down the page: it lies there open, a whole picture, and closes when it is
 *    scrolled to. Nothing waits out of sight for an animation to show it.
 *  - For someone who has asked their device for less movement: it is simply closed.
 */

/** The drawing's own measure. The floor is the line the capsule lies on. */
const WIDE = 440;
const TOP = 40;
const HIGH = 316;
const FLOOR = 332;

/** The coloured half: it lies on the floor, its open end to the right. */
const BODY = { r: 58, long: 232, mouth: { x: 268, y: FLOOR - 58 }, rim: 13 };
/** The white half. `open` is how wide its open end looks while it is turned towards us. */
const CAP = { r: 62, long: 168, open: 15, shut: 1.5 };
/** Closed, the cap sits over the end of the body by this much. */
const SLEEVE = 26;
/** Where the cap's open end waits in the air, and how far it is turned there (degrees). */
const HOVER = { x: 276, y: 176, turn: -26 };
/** Closed, the capsule is shown in the middle of the picture: everything moves up by this much as the cap comes down. */
const RISE = 76;

/**
 * The body's drop and hop, the cap's coming into the air, its way down, and the push as it goes
 * home: milliseconds. The cap appears only when the body has all but fallen past where it waits.
 */
const DROP = [0, 540] as const;
const HOP = [540, 740] as const;
const ARRIVE = [440, 800] as const;
const CLOSE = [860, 1500] as const;
const SEAT = [1500, 1680] as const;
const END = SEAT[1];
/** How far the body falls and how high it hops; how far the cap drifts down as it appears; how far the capsule is pushed as it shuts. */
const FALL = 200;
const HOP_HIGH = 9;
const DRIFT = 20;
const PUSH = 4;

const clamp = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** How far through a stretch of time we are, from 0 to 1. */
const through = (ms: number, [from, to]: readonly [number, number]) => clamp((ms - from) / (to - from));
const easeOut = (n: number) => 1 - (1 - n) ** 3;
const easeInOut = (n: number) => (n < 0.5 ? 4 * n ** 3 : 1 - (-2 * n + 2) ** 3 / 2);
/** A point on a curve from `a` to `b` that bends towards `via`. */
const curve = (n: number, a: number, via: number, b: number) => (1 - n) ** 2 * a + 2 * (1 - n) * n * via + n ** 2 * b;

/** Where things stand at one moment. Each number goes from 0 to 1. */
interface Moment {
  /** The body: how far it has fallen, and how far through its hop it is. */
  fallen: number;
  hopped: number;
  /** The cap: how far it has come into view, and how far it has come down onto the body. */
  arrived: number;
  closed: number;
  /** How far through the small push the capsule gets as the cap goes home. */
  seated: number;
}

interface Frame {
  /** Everything together: pushed sideways as the cap goes home, and moved up as it closes. */
  push: number;
  rise: number;
  /** The body: how far above the floor, how far tilted, how much of it is there. */
  lift: number;
  tilt: number;
  shown: number;
  /** The cap: where its open end is, how far it is turned, how wide its open end looks, how much of it is there. */
  cap: { x: number; y: number; turn: number; mouth: number; shown: number };
  /** The shadow under the body, which grows to lie under the whole capsule, and the cap's own shadow on the floor. */
  ground: { x: number; wide: number; dark: number };
  capShadow: number;
}

function frame({ fallen, hopped, arrived, closed, seated }: Moment): Frame {
  const hop = fallen >= 1 ? Math.sin(Math.PI * hopped) * (1 - hopped) : 0;
  const lift = -FALL * (1 - fallen * fallen) - hop * HOP_HIGH;
  const home = { x: BODY.mouth.x - SLEEVE, y: BODY.mouth.y };
  // The cap comes down beside the body's end and then slides on along it: the curve bends out to the right.
  const beside = { x: Math.max(home.x, HOVER.x) + CAP.long / 4, y: home.y - 8 };
  const open = 1 - closed;
  const near = clamp(1 + lift / FALL);
  return {
    push: -PUSH * Math.sin(Math.PI * seated),
    rise: -RISE * closed,
    lift,
    tilt: -16 * (1 - easeOut(fallen)) + 2.2 * hop,
    shown: clamp(fallen * 4.5),
    cap: {
      x: curve(open, home.x, beside.x, HOVER.x),
      y: curve(open, home.y, beside.y, HOVER.y) - DRIFT * (1 - easeOut(arrived)),
      turn: HOVER.turn * open,
      mouth: CAP.shut + (CAP.open - CAP.shut) * open,
      shown: arrived,
    },
    ground: { x: 160 + 64 * closed, wide: 132 + 62 * closed, dark: near * near },
    capShadow: open * arrived,
  };
}

/** The whole movement, from the first moment of the drop. */
const at = (ms: number) =>
  frame({ fallen: through(ms, DROP), hopped: through(ms, HOP), arrived: through(ms, ARRIVE), closed: easeInOut(through(ms, CLOSE)), seated: through(ms, SEAT) });
/** Only the end of it, for a capsule that has been lying open: the cap comes down, and the push. `n` goes from 0 to 1. */
const closing = (n: number) => {
  const ms = CLOSE[0] + n * (END - CLOSE[0]);
  return frame({ fallen: 1, hopped: 1, arrived: 1, closed: easeInOut(through(ms, CLOSE)), seated: through(ms, SEAT) });
};
const LYING_OPEN = closing(0);
const WHOLE = closing(1);

const sceneAt = (f: Frame) => `translate(${f.push.toFixed(2)} ${f.rise.toFixed(2)})`;
const bodyAt = (f: Frame) => `translate(0 ${f.lift.toFixed(2)}) rotate(${f.tilt.toFixed(2)} ${BODY.mouth.x} ${BODY.mouth.y})`;
const capAt = (f: Frame) => `translate(${f.cap.x.toFixed(2)} ${f.cap.y.toFixed(2)}) rotate(${f.cap.turn.toFixed(2)})`;

export function Capsule({ className }: { className?: string }) {
  const calm = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const seen = useInView(svg, { once: true, amount: 0.7 });
  /** Further down the page than the first screen: it lies open until it is scrolled to. */
  const [waiting, setWaiting] = useState(false);

  /** Puts every moving part where one moment of the movement has it. */
  function draw(f: Frame) {
    const root = svg.current;
    if (!root) return;
    const part = (name: string) => root.querySelector<SVGElement>(`[data-part="${name}"]`);
    part("scene")?.setAttribute("transform", sceneAt(f));
    const body = part("body");
    body?.setAttribute("transform", bodyAt(f));
    body?.setAttribute("opacity", f.shown.toFixed(3));
    const cap = part("cap");
    cap?.setAttribute("transform", capAt(f));
    cap?.setAttribute("opacity", f.cap.shown.toFixed(3));
    part("cap-rim")?.setAttribute("rx", f.cap.mouth.toFixed(2));
    part("cap-inside")?.setAttribute("rx", (f.cap.mouth * 0.74).toFixed(2));
    const ground = part("ground");
    ground?.setAttribute("cx", f.ground.x.toFixed(1));
    ground?.setAttribute("rx", f.ground.wide.toFixed(1));
    ground?.setAttribute("opacity", (f.ground.dark * f.shown).toFixed(3));
    part("cap-shadow")?.setAttribute("opacity", f.capShadow.toFixed(3));
  }

  // Before the first paint, so that the capsule is never seen in one place and then in another.
  useLayoutEffect(() => {
    const root = svg.current;
    if (!root) return;
    if (calm) {
      draw(WHOLE);
      return;
    }
    const box = root.getBoundingClientRect();
    const onScreen = box.bottom > 0 && box.top + box.height * 0.7 < window.innerHeight;
    if (!onScreen) {
      draw(LYING_OPEN);
      setWaiting(true);
      return;
    }
    draw(at(0));
    // A moment later than the page, which is still easing in.
    const run = animate(0, END, { duration: END / 1000, delay: 0.3, ease: "linear", onUpdate: (ms) => draw(at(ms)) });
    return () => run.stop();
  }, [calm]);

  useEffect(() => {
    if (!waiting || !seen || calm) return;
    const run = animate(0, 1, { duration: (END - CLOSE[0]) / 1000, delay: 0.15, ease: "linear", onUpdate: (n) => draw(closing(n)) });
    return () => run.stop();
  }, [waiting, seen, calm]);

  const body = BODY.long - BODY.r;
  const cap = CAP.long - CAP.r;
  /** The colours are named once for each capsule on a page. */
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const paint = (name: string) => `url(#${id}-${name})`;

  return (
    <svg ref={svg} viewBox={`0 ${TOP} ${WIDE} ${HIGH}`} aria-hidden="true" focusable="false" className={className} style={{ overflow: "visible" }}>
      <defs>
        {/* Light comes from above: a bright top, the colour itself, a dark underside, and a little light back from the floor. */}
        <linearGradient id={`${id}-body`} gradientUnits="userSpaceOnUse" x1="0" y1={-BODY.r} x2="0" y2={BODY.r}>
          <stop offset="0" stopColor="#3aa99c" />
          <stop offset="0.2" stopColor="#17857a" />
          <stop offset="0.56" stopColor="#0f6b62" />
          <stop offset="0.9" stopColor="#083f3a" />
          <stop offset="1" stopColor="#0c564e" />
        </linearGradient>
        <linearGradient id={`${id}-body-inside`} gradientUnits="userSpaceOnUse" x1={-BODY.rim} y1="0" x2={BODY.rim} y2="0">
          <stop offset="0" stopColor="#04211e" />
          <stop offset="1" stopColor="#0a4a43" />
        </linearGradient>
        <linearGradient id={`${id}-cap`} gradientUnits="userSpaceOnUse" x1="0" y1={-CAP.r} x2="0" y2={CAP.r}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.34" stopColor="#fbfaf7" />
          <stop offset="0.66" stopColor="#ebe7df" />
          <stop offset="0.92" stopColor="#c9c3b7" />
          <stop offset="1" stopColor="#d8d3c9" />
        </linearGradient>
        <linearGradient id={`${id}-cap-inside`} gradientUnits="userSpaceOnUse" x1={-CAP.open} y1="0" x2={CAP.open} y2="0">
          <stop offset="0" stopColor="#b9b1a4" />
          <stop offset="1" stopColor="#8f8779" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.12" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.86" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-shadow`}>
          <stop offset="0" stopColor="#15181c" stopOpacity="0.5" />
          <stop offset="0.55" stopColor="#15181c" stopOpacity="0.2" />
          <stop offset="1" stopColor="#15181c" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g data-part="scene" transform={sceneAt(WHOLE)}>
        <ellipse data-part="cap-shadow" cx="352" cy={FLOOR + 5} rx="84" ry="9" fill={paint("shadow")} fillOpacity="0.5" opacity={WHOLE.capShadow} />
        <ellipse data-part="ground" cx={WHOLE.ground.x} cy={FLOOR + 1} rx={WHOLE.ground.wide} ry="11" fill={paint("shadow")} opacity={WHOLE.ground.dark} />

        <g data-part="body" transform={bodyAt(WHOLE)} opacity={WHOLE.shown}>
          <g transform={`translate(${BODY.mouth.x} ${BODY.mouth.y})`}>
            <path d={`M0 ${-BODY.r}H${-body}A${BODY.r} ${BODY.r} 0 0 0 ${-body} ${BODY.r}H0Z`} fill={paint("body")} />
            <rect x={-body - BODY.r * 0.42} y={-BODY.r * 0.76} width={body + BODY.r * 0.2} height={BODY.r * 0.2} rx={BODY.r * 0.1} fill={paint("shine")} opacity="0.5" />
            <rect x={-body - BODY.r * 0.1} y={-BODY.r * 0.44} width={body - BODY.r * 0.2} height={BODY.r * 0.06} rx={BODY.r * 0.03} fill={paint("shine")} opacity="0.16" />
            <ellipse rx={BODY.rim} ry={BODY.r} fill="#1c8e82" />
            <ellipse rx={BODY.rim * 0.74} ry={BODY.r * 0.88} fill={paint("body-inside")} />
          </g>
        </g>
        <g data-part="cap" transform={capAt(WHOLE)} opacity={WHOLE.cap.shown}>
          <path d={`M0 ${-CAP.r}H${cap}A${CAP.r} ${CAP.r} 0 0 1 ${cap} ${CAP.r}H0Z`} fill={paint("cap")} stroke="#15181c" strokeOpacity="0.12" />
          <rect x={CAP.r * 0.3} y={-CAP.r * 0.78} width={cap + CAP.r * 0.1} height={CAP.r * 0.2} rx={CAP.r * 0.1} fill={paint("shine")} opacity="0.95" />
          <ellipse data-part="cap-rim" rx={WHOLE.cap.mouth} ry={CAP.r} fill="#f1eee7" stroke="#15181c" strokeOpacity="0.14" />
          <ellipse data-part="cap-inside" rx={WHOLE.cap.mouth * 0.74} ry={CAP.r * 0.88} fill={paint("cap-inside")} />
        </g>
      </g>
    </svg>
  );
}
