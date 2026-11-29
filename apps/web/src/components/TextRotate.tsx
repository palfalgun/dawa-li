import { AnimatePresence, motion, type AnimatePresenceProps, type MotionProps, type Transition } from "framer-motion";
import { useCallback, useEffect, useImperativeHandle, useState, type Ref } from "react";

/*
 * A word that changes in place. The letters of the text that is leaving go up and out, one
 * after another, and the letters of the next one come up from below.
 *
 * Adapted from "Text Rotate" in Fancy Components by Daniel Petho, which is under the MIT
 * licence: https://github.com/danielpetho/fancy. It takes the same settings. What is ours:
 *
 *  - It is as wide as its widest text, always. The words beside it never move, and a line
 *    never breaks in a new place when the text changes.
 *  - A letter is what a reader sees as one. "पा" moves as one piece and so does a joined
 *    letter ("म्मा"), so a word in an Indian script does not come apart.
 *  - It is made of spans only and stands in the flow of a sentence. A screen reader, and
 *    someone who copies the line, gets the text whole and once, not letter by letter.
 *
 * It changes by itself only while `auto` is true. Whoever uses it decides when that is: not
 * for someone who has asked their device for less movement, and not off the screen.
 */

export interface TextRotateProps {
  /** The texts, shown one at a time. */
  texts: string[];
  /** How long each text stays, in milliseconds. */
  rotationInterval?: number;
  /** Where a piece comes from, where it rests, and where it goes. */
  initial?: MotionProps["initial"];
  animate?: MotionProps["animate"];
  exit?: MotionProps["exit"];
  /** "wait": the old text leaves before the new one comes. */
  animatePresenceMode?: AnimatePresenceProps["mode"];
  /** Whether the first text comes in too, or is simply there. */
  animatePresenceInitial?: boolean;
  /** Seconds between one piece and the next. */
  staggerDuration?: number;
  /** Which piece moves first: an end, the middle, any, or the piece at a place. */
  staggerFrom?: "first" | "last" | "center" | "random" | number;
  transition?: Transition;
  /** After the last text, begin again with the first. */
  loop?: boolean;
  /** Change by itself. When false it stands still, and only `ref` moves it. */
  auto?: boolean;
  /** What moves as one piece. Any other string is what the text is cut at. */
  splitBy?: "characters" | "words" | "lines" | (string & {});
  /** Called with the place of the text that is now shown. */
  onNext?: (index: number) => void;
  /** Classes for the whole box, for each word, and for each moving piece. */
  mainClassName?: string;
  splitLevelClassName?: string;
  elementLevelClassName?: string;
  ref?: Ref<TextRotateRef>;
}

export interface TextRotateRef {
  next(): void;
  previous(): void;
  jumpTo(index: number): void;
  reset(): void;
}

/** Tells where one letter ends, as a reader sees letters. Every browser of the last few years has it. */
const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
/** The sign that joins two letters into one in an Indian script (the halant). */
const JOINS_THE_NEXT = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D]$/;

/**
 * A word as the letters a reader sees. Where the browser cannot tell us, the word stays
 * whole: cut by code point, "पा" would fall into a letter and a loose vowel sign.
 */
export function letters(word: string): string[] {
  if (!segmenter) return [word];
  // An older browser ends a piece at the halant ("म्", then "मा"), which would draw one joined letter as two.
  const whole: string[] = [];
  for (const { segment: part } of segmenter.segment(word)) {
    const last = whole.length - 1;
    if (last >= 0 && JOINS_THE_NEXT.test(whole[last])) whole[last] += part;
    else whole.push(part);
  }
  return whole;
}

/** A text as words, and each word as the pieces that move. */
function pieces(text: string, splitBy: string): string[][] {
  if (splitBy === "characters") return text.split(" ").map((word) => letters(word));
  const parts = splitBy === "words" ? text.split(" ") : splitBy === "lines" ? text.split("\n") : text.split(splitBy);
  return parts.map((part) => [part]);
}

const join = (...names: Array<string | false | undefined>) => names.filter(Boolean).join(" ");

export function TextRotate({
  texts,
  rotationInterval = 2000,
  initial = { y: "100%", opacity: 0 },
  animate = { y: 0, opacity: 1 },
  exit = { y: "-120%", opacity: 0 },
  animatePresenceMode = "wait",
  animatePresenceInitial = false,
  staggerDuration = 0,
  staggerFrom = "first",
  transition = { type: "spring", damping: 25, stiffness: 300 },
  loop = true,
  auto = true,
  splitBy = "characters",
  onNext,
  mainClassName,
  splitLevelClassName,
  elementLevelClassName,
  ref,
}: TextRotateProps) {
  const [place, setPlace] = useState(0);
  const last = texts.length - 1;
  /** The list may have become shorter since the place was chosen. */
  const at = Math.max(0, Math.min(place, last));

  const cut = texts.map((text) => pieces(text, splitBy));
  const words = cut[at] ?? [];
  const count = words.reduce((sum, word) => sum + word.length, 0);

  /** How long piece `i` of the text waits before it moves. */
  function wait(i: number) {
    if (staggerFrom === "first") return i * staggerDuration;
    if (staggerFrom === "last") return (count - 1 - i) * staggerDuration;
    if (staggerFrom === "center") return Math.abs(Math.floor(count / 2) - i) * staggerDuration;
    if (staggerFrom === "random") return Math.abs(Math.floor(Math.random() * count) - i) * staggerDuration;
    return Math.abs(staggerFrom - i) * staggerDuration;
  }

  const show = useCallback(
    (to: number) => {
      if (to === at) return;
      setPlace(to);
      onNext?.(to);
    },
    [at, onNext],
  );
  const next = useCallback(() => show(at === last ? (loop ? 0 : at) : at + 1), [at, last, loop, show]);
  const previous = useCallback(() => show(at === 0 ? (loop ? last : at) : at - 1), [at, last, loop, show]);
  const jumpTo = useCallback((to: number) => show(Math.max(0, Math.min(to, last))), [last, show]);
  const reset = useCallback(() => show(0), [show]);
  useImperativeHandle(ref, () => ({ next, previous, jumpTo, reset }), [next, previous, jumpTo, reset]);

  useEffect(() => {
    if (!auto || last < 1) return;
    const timer = setInterval(next, rotationInterval);
    return () => clearInterval(timer);
  }, [next, rotationInterval, auto, last]);

  // Every text lies in the one spot of a grid. `justify-center` on the box centres them in it.
  const spot = join("col-start-1 row-start-1 flex flex-wrap [justify-content:inherit]", splitBy === "lines" && "w-full flex-col");

  return (
    <span>
      <span aria-hidden="true" className={join("inline-grid select-none", mainClassName)}>
        {/* Every text, unseen and cut the same way, so the box is as wide as the widest of them. */}
        {cut.map((each, i) => (
          <span key={i} className={join(spot, "invisible")}>
            {each.map((word, w) => (
              <span key={w} className={join("inline-flex", splitLevelClassName)}>
                {word.map((piece, p) => (
                  <span key={p} className={join("inline-block", elementLevelClassName)}>
                    {piece}
                  </span>
                ))}
                {w < each.length - 1 ? <span className="whitespace-pre"> </span> : null}
              </span>
            ))}
          </span>
        ))}
        {/* A new list of texts starts afresh: a text of the old list that was still leaving would hold the box open. */}
        <AnimatePresence key={texts.join("\n")} mode={animatePresenceMode} initial={animatePresenceInitial}>
          <motion.span key={at} className={spot}>
            {words.map((word, w) => {
              const before = words.slice(0, w).reduce((sum, earlier) => sum + earlier.length, 0);
              return (
                <span key={w} className={join("inline-flex", splitLevelClassName)}>
                  {word.map((piece, p) => (
                    <motion.span key={p} initial={initial} animate={animate} exit={exit} transition={{ ...transition, delay: wait(before + p) }} className={join("inline-block", elementLevelClassName)}>
                      {piece}
                    </motion.span>
                  ))}
                  {w < words.length - 1 ? <span className="whitespace-pre"> </span> : null}
                </span>
              );
            })}
          </motion.span>
        </AnimatePresence>
      </span>
      {/*
        The text whole, for a screen reader and for someone who copies the line. It takes no room. It comes
        after the box, so that what is copied does not break between the text and the words that follow it.
      */}
      <span className="-ml-px inline-block size-px overflow-hidden whitespace-nowrap [clip-path:inset(50%)]">{texts[at]}</span>
    </span>
  );
}
