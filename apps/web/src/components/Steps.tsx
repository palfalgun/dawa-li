import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { Icon, useLanguage } from "./ui";

/*
 * The product in three steps. The names stand on the left, large; the step that is chosen
 * shows its picture on the right. The picture arrives in pieces: a set of boxes grows into
 * place, holds for a moment, then closes up into the whole picture, so that nothing in it
 * stays cut by a gap.
 *
 * Pointing at a name, moving to it with the keyboard, or tapping it chooses the step. The
 * names never move when that happens: what changes is the picture and the few lines under
 * the list, so nothing slides out from under a finger or a mouse.
 *
 * Scrolling chooses too. Where the names and the picture stand side by side and all of it
 * fits on the screen, the steps stay where they are under the header while the page scrolls
 * on, and the choice moves down the list: 01, then 02, then 03. On a phone, where the
 * picture comes under the names, the page scrolls as any page does.
 */

/** A rounded box the picture is seen through, in a frame of 500 by 500. */
export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Step {
  /** When it happens: "Once a month". */
  when: string;
  /** Two short words, set on two lines. */
  title: [string, string];
  body: string;
  /** Where the step can be tried, and what that link says. */
  to: string;
  cta: string;
  /** A picture of the step, and what it shows, for someone who cannot see it. */
  image: string;
  alt: string;
  tiles: Tile[];
}

/** Three ways of cutting the frame into boxes: wide bands, one large box with small ones, and a grid. */
export const TILES: Record<"bands" | "tall" | "grid", Tile[]> = {
  bands: [
    { x: 20, y: 20, w: 460, h: 170 },
    { x: 20, y: 210, w: 220, h: 130 },
    { x: 260, y: 210, w: 220, h: 130 },
    { x: 20, y: 360, w: 460, h: 120 },
  ],
  tall: [
    { x: 20, y: 20, w: 130, h: 200 },
    { x: 170, y: 20, w: 310, h: 290 },
    { x: 20, y: 240, w: 130, h: 240 },
    { x: 170, y: 330, w: 145, h: 150 },
    { x: 335, y: 330, w: 145, h: 150 },
  ],
  grid: Array.from({ length: 9 }, (_, i) => ({ x: (i % 3) * 160 + 20, y: Math.floor(i / 3) * 160 + 20, w: 140, h: 140 })),
};

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
/** How far each box grows past its edges at the end, so the boxes overlap and no gap or corner is left between them. */
const CLOSE_UP = 30;
/**
 * The pieces arrive, hold, then close up: how long all of it takes (seconds), where in it each
 * of those ends, and how much later the last box starts than the first. The picture is whole
 * in a little over a second: any longer and it looks as if the page were slow to answer.
 */
const ARRIVAL = 1;
const BEATS = [0, 0.46, 0.58, 1];
const LAST_STARTS = 0.16;

/** While the page scrolls through them the steps stay under the header, with at least this much air above and below (pixels), and at most so much above. */
const AIR = 12;
const MOST_AIR = 56;
/** After the last step is chosen the steps stay a little longer, this share of one step's scroll, before the page moves on. */
const LINGER = 0.9;

export function Steps({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const { lang, t } = useLanguage();
  const id = useId();
  const still = useReducedMotion();
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const step = steps[Math.min(active, steps.length - 1)];

  /** The stretch of page the steps are held through, and the steps themselves. */
  const track = useRef<HTMLDivElement>(null);
  const held = useRef<HTMLDivElement>(null);
  /** When the steps can be held: their height, how far under the top of the screen they stay, and how far the page scrolls for each step. Null where they cannot. */
  const [hold, setHold] = useState<{ high: number; top: number; each: number } | null>(null);
  /** The step that the place of the page last chose. */
  const byScroll = useRef(0);

  // The steps are held only where the names and the picture stand side by side, and all of it fits under the header.
  useEffect(() => {
    const el = held.current;
    if (!el) return;
    const measure = () => {
      const high = el.offsetHeight;
      // The header stays at the top of a wide screen, and the steps go under it, in the middle of what is left.
      const header = document.querySelector("header");
      const under = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
      const spare = window.innerHeight - under - high;
      const fits = window.matchMedia("(min-width: 768px)").matches && spare >= 2 * AIR;
      const top = Math.round(under + Math.min(MOST_AIR, spare / 2));
      const each = Math.round(Math.min(420, Math.max(260, window.innerHeight * 0.45)));
      setHold((was) => (!fits ? null : was && was.high === high && was.top === top && was.each === each ? was : { high, top, each }));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Pointing chooses a step only when the pointer itself has moved. When the page scrolls, the names slide under a
  // pointer that is lying still, and the browser reports that as pointing too: there the place of the page decides.
  const pointer = useRef({ x: -1, y: -1, moved: false });
  useEffect(() => {
    const note = (event: globalThis.PointerEvent) => {
      const was = pointer.current;
      pointer.current = { x: event.screenX, y: event.screenY, moved: was.x !== event.screenX || was.y !== event.screenY };
    };
    window.addEventListener("pointermove", note, { capture: true, passive: true });
    return () => window.removeEventListener("pointermove", note, { capture: true });
  }, []);
  function pointedAt(event: PointerEvent, index: number) {
    if (event.pointerType === "touch" || !pointer.current.moved) return;
    setActive(index);
  }

  /** How far the page has scrolled since the steps came to rest under the header. */
  const scrolledPast = () => (hold?.top ?? 0) - (track.current?.getBoundingClientRect().top ?? 0);

  // As the page scrolls on, the choice moves down the list. It changes only when the page crosses into the next step's
  // stretch, so a step chosen by pointing stays chosen while the page moves a little.
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", () => {
    if (!hold) return;
    const index = Math.max(0, Math.min(steps.length - 1, Math.floor(scrolledPast() / hold.each)));
    if (index === byScroll.current) return;
    byScroll.current = index;
    setActive(index);
  });

  /**
   * Chooses a step by a tap or a key. While the steps are held, the page's place is brought in step with the choice,
   * so that scrolling on leads to the step after this one. Nothing is seen to move: the steps are held where they are.
   */
  function choose(index: number) {
    setActive(index);
    if (!hold) return;
    const past = scrolledPast();
    if (past < 0 || past > (steps.length - 1 + LINGER) * hold.each) return;
    byScroll.current = index;
    window.scrollTo({ top: window.scrollY - past + index * hold.each + 1, behavior: "instant" });
  }

  // Fetch every picture at once, so the second and third are there when their boxes open.
  useEffect(() => {
    for (const s of steps) new Image().src = s.image;
  }, [steps]);

  // The boxes open one after another, in a new order each time.
  const order = useMemo(() => {
    const places = step.tiles.map((_, i) => i);
    for (let i = places.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [places[i], places[j]] = [places[j], places[i]];
    }
    return places;
    // a new order for each step that is chosen
  }, [active, step.tiles]);

  /** Up and Down move between the names, as in any list of tabs. */
  function onKey(event: KeyboardEvent, index: number) {
    const move = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    const next = event.key === "Home" ? 0 : event.key === "End" ? steps.length - 1 : move ? (index + move + steps.length) % steps.length : -1;
    if (next < 0) return;
    event.preventDefault();
    choose(next);
    tabs.current[next]?.focus({ preventScroll: true });
  }

  return (
    <div ref={track} style={hold ? { height: hold.high + (steps.length - 1 + LINGER) * hold.each } : undefined}>
      <div ref={held} style={hold ? { position: "sticky", top: hold.top } : undefined} className="grid items-center gap-x-10 gap-y-9 md:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className="min-w-0">
          <div role="tablist" aria-orientation="vertical" aria-label={t.home.stepsLabel} className="grid gap-7 sm:gap-8">
            {steps.map((s, i) => {
              const on = i === active;
              return (
                <button
                  key={s.title.join(" ")}
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${i}`}
                  aria-selected={on}
                  aria-controls={`${id}-panel`}
                  tabIndex={on ? 0 : -1}
                  onPointerMove={(event) => pointedAt(event, i)}
                  onFocus={() => setActive(i)}
                  onClick={() => choose(i)}
                  onKeyDown={(event) => onKey(event, i)}
                  className="flex w-full items-start gap-4 rounded-2xl text-left sm:gap-6"
                >
                  <motion.span
                    animate={{ scale: on ? 1.1 : 1 }}
                    transition={{ duration: 0.5, ease: EASE_OUT }}
                    className={`mt-[0.35em] origin-left text-[1.35rem] leading-none font-[760] tabular-nums transition-colors duration-500 ${on ? "text-teal" : "text-muted/55"}`}
                  >
                    {String(i + 1).padStart(2, "0")}
                  </motion.span>
                  <motion.span
                    animate={{ x: on ? 10 : 0, opacity: on ? 1 : 0.38 }}
                    transition={{ duration: 0.6, ease: EASE_OUT }}
                    className={`block text-[clamp(2rem,1.35rem+3vw,3.4rem)] font-[820] text-ink ${lang === "hi" ? "leading-[1.2]" : "leading-[0.92] tracking-[-0.045em] uppercase"}`}
                  >
                    {s.title[0]}
                    <br />
                    {s.title[1]}
                  </motion.span>
                </button>
              );
            })}
          </div>

          {/* What the chosen step is, and where to try it. It keeps its height, so the page does not jump. */}
          <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${active}`} className="mt-7 min-h-[10.5rem] border-t border-line pt-5 sm:min-h-[9.5rem]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={active} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: "easeOut" }}>
                <p className="text-[0.8rem] font-[680] tracking-[0.08em] text-teal uppercase">{step.when}</p>
                <p className="mt-1.5 max-w-[31rem] text-[1rem] leading-relaxed text-muted">{step.body}</p>
                <Link to={step.to} className="group mt-3 inline-flex min-h-11 items-center gap-2 font-[660] text-teal-deep">
                  {step.cta} <Icon name="arrow" size={18} className="transition-transform group-hover:translate-x-1" />
                </Link>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* The picture: boxes grow from their middles, then close up into the whole of it. */}
        <div className="relative mx-auto w-full max-w-[29rem]">
          <div aria-hidden="true" className="absolute inset-[6%] rounded-full bg-teal/12 blur-3xl" />
          <motion.svg
            viewBox="0 0 500 500"
            role="img"
            aria-label={step.alt}
            animate={still ? undefined : { scale: [1, 1.012, 1] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
            className="relative block h-auto w-full drop-shadow-[0_18px_30px_rgba(21,24,28,0.16)]"
          >
            <defs>
              {/* the rounded square the whole picture ends up in */}
              <clipPath id={`${id}-frame`}>
                <rect x="10" y="10" width="480" height="480" rx="30" />
              </clipPath>
              <clipPath id={`${id}-clip`}>
                {step.tiles.map((tile, i) => {
                  const cx = tile.x + tile.w / 2;
                  const cy = tile.y + tile.h / 2;
                  const whole = { attrX: tile.x - CLOSE_UP, attrY: tile.y - CLOSE_UP, width: tile.w + 2 * CLOSE_UP, height: tile.h + 2 * CLOSE_UP };
                  return still ? (
                    <motion.rect key={`${active}-${i}`} rx="18" initial={false} animate={whole} />
                  ) : (
                    <motion.rect
                      key={`${active}-${i}`}
                      rx="18"
                      initial={{ attrX: cx, attrY: cy, width: 0, height: 0 }}
                      animate={{
                        attrX: [cx, tile.x, tile.x, whole.attrX],
                        attrY: [cy, tile.y, tile.y, whole.attrY],
                        width: [0, tile.w, tile.w, whole.width],
                        height: [0, tile.h, tile.h, whole.height],
                      }}
                      transition={{ duration: ARRIVAL, times: BEATS, ease: [EASE_OUT, "linear", "easeInOut"], delay: (order.indexOf(i) / step.tiles.length) * LAST_STARTS }}
                    />
                  );
                })}
              </clipPath>
            </defs>
            <g clipPath={`url(#${id}-frame)`}>
              <g clipPath={`url(#${id}-clip)`}>
                <image href={step.image} width="500" height="500" preserveAspectRatio="xMidYMid slice" />
              </g>
            </g>
          </motion.svg>
        </div>
      </div>
    </div>
  );
}
