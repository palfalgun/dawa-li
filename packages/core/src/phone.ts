import type { Pack } from "./packs/types";
import { norm, words } from "./text";

/*
 * A phone number as it is said aloud. People say ten digits in many ways: one by one, in
 * two halves with a pause, "double seven", in pairs, in Hindi or in English. Whatever cannot
 * be read as digits is left out, and the number is always read back before it is used.
 */

const folded = new WeakMap<object, Map<string, number>>();

/** A word list with its words folded the way heard words are folded (text.ts). */
function table(list: Record<string, number>): Map<string, number> {
  let map = folded.get(list);
  if (!map) {
    map = new Map(Object.entries(list).map(([word, value]) => [norm(word), value]));
    folded.set(list, map);
  }
  return map;
}

/**
 * The digits in what was said or typed, in order: "98765 43210", "nine eight double seven",
 * "नौ आठ सात", "ninety eight seventy six". Words that are not part of a number are skipped.
 */
export function phoneDigits(said: string, pack: Pack): string {
  const digit = table(pack.hear.phone.digits);
  const repeat = table(pack.hear.phone.repeats);
  const pair = table(pack.hear.phone.pairs);
  const heard = words(said);
  let out = "";
  // "double" or "triple": how many times the next digit is said
  let times = 1;
  for (let i = 0; i < heard.length; i++) {
    const word = heard[i];
    let piece: string | null = null;
    if (/^\d+$/.test(word)) piece = word;
    else if (digit.has(word)) piece = String(digit.get(word));
    else if (pair.has(word)) {
      const tens = pair.get(word)!;
      const next = heard[i + 1] ?? "";
      const unit = /^[1-9]$/.test(next) ? Number(next) : digit.get(next);
      // "ninety eight" is 98. "Ninety" on its own, or before a zero, is 90. A Hindi round
      // ten never joins the next digit: 98 is one word there, not "nabbe aath".
      if (/^[a-z]+$/.test(word) && tens >= 20 && unit) {
        piece = String(tens + unit);
        i++;
      } else piece = String(tens);
    } else if (repeat.has(word)) {
      times = repeat.get(word)!;
      continue;
    }
    if (piece === null) {
      times = 1;
      continue;
    }
    out += piece[0].repeat(times) + piece.slice(1);
    times = 1;
  }
  return out;
}

/**
 * The ten digits of an Indian phone number, when the digits are a whole number: ten of
 * them, or ten with "0" or "91" in front. Null for anything else; nothing is cut to fit.
 */
export function wholeNumber(digits: string): string | null {
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return null;
}
