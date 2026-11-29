import type { AnswerKind } from "./types";
import type { Pack } from "./packs/types";
import { findKey, findPhrase, norm } from "./text";

/*
 * Sorts what the patient said into one of five kinds. This is the part that must never go
 * wrong, so it is plain rules with a table of test sentences per language (test/classify).
 *
 * Order matters:
 *   1. unwell   "chakkar aa raha hai", "do baar kha li": always wins, even after a "haan"
 *   2. repeat   "kya?", "kaun si goli?"
 *   3. later    "abhi nahi", "nahi li", "leta hoon": any "no" or "not yet" beats a "yes"
 *   4. yes      "haan", "le li"
 *   5. unclear  anything else, silence, or speech the recogniser was unsure about
 *
 * Silence is never a yes.
 */

export interface Sorted {
  kind: AnswerKind;
  /** The word or phrase that decided it. */
  because?: string;
}

/** Below this confidence from the speech recogniser, a "yes" is asked again. */
export const MIN_CONFIDENCE = 0.5;

export function classify(said: string | null | undefined, pack: Pack, confidence?: number): Sorted {
  const text = norm(said ?? "");
  if (!text) return { kind: "unclear" };

  const unwell = findPhrase(text, pack.hear.unwell);
  if (unwell) return { kind: "unwell", because: unwell };

  const repeat = findPhrase(text, pack.hear.repeat);
  if (repeat) return { kind: "repeat", because: repeat };

  const later = findPhrase(text, pack.hear.later);
  if (later) return { kind: "later", because: later };

  const yes = findPhrase(text, pack.hear.yes);
  if (yes) {
    if (confidence !== undefined && confidence < MIN_CONFIDENCE) return { kind: "unclear", because: `low confidence (${confidence.toFixed(2)})` };
    return { kind: "yes", because: yes };
  }

  return { kind: "unclear" };
}

/** A tablet, in the ways it gets written. */
const TABLET = ["गोली", "गोलियां", "गोलियाँ", "टैबलेट", "कैप्सूल", "goli", "goliyan", "tablet", "tablets", "capsule", "capsules"];
/** "1-0-1", with any dash and either kind of digit. */
const SHORTHAND = /[0-9०-९]\s*[-–—]\s*[0-9०-९]\s*[-–—]\s*[0-9०-९]/;

/** True when the words carry a medicine instruction: a time of day, a tablet, or "1-0-1". */
function namesADose(said: string, pack: Pack): boolean {
  return Boolean(findKey(said, pack.hear.slots)) || Boolean(findPhrase(said, TABLET)) || SHORTHAND.test(said);
}

/**
 * Yes or no at the counter: "sahi hai" / "galat". A "no" beats a "yes" here too.
 *
 * "Theek hai, agli dawa subah ek goli" is somebody still dictating, and the page's own
 * read-back picked up by a microphone ("... subah ek goli. Sahi hai?") sounds the same.
 * Neither confirms anything, so words that carry a medicine instruction are never a yes.
 */
export function confirms(said: string, pack: Pack): boolean | null {
  if (findPhrase(said, pack.hear.reject)) return false;
  if (namesADose(said, pack)) return null;
  if (findPhrase(said, pack.hear.confirm)) return true;
  return null;
}

export function saysDone(said: string, pack: Pack): boolean {
  return Boolean(findPhrase(said, pack.hear.done));
}

/** "Aur dawa hai?" -> true for more, false for "bas", null if unclear. */
export function wantsMore(said: string, pack: Pack): boolean | null {
  if (findPhrase(said, pack.hear.noMore)) return false;
  if (findPhrase(said, pack.hear.confirm) || findPhrase(said, ["है", "हैं", "और है", "और", "hai", "hain", "aur hai", "aur", "one more", "more", "another"])) return true;
  return null;
}
