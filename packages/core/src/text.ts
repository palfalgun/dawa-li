/*
 * Text matching for speech. Speech-to-text gives Hindi in Devanagari with small spelling
 * differences ("haan" with a chandrabindu or an anusvara, letters with or without a nukta),
 * so everything is folded to one form before it is compared. Word lists are folded the same
 * way, so both sides always agree.
 */

// Named by code point so no invisible characters sit in this file.
const NUKTA = String.fromCharCode(0x093c);
const CHANDRABINDU = String.fromCharCode(0x0901);
const ANUSVARA = String.fromCharCode(0x0902);
const CANDRA_O = String.fromCharCode(0x0949);
const AA = String.fromCharCode(0x093e);
const ZERO_WIDTH = new RegExp(`[${String.fromCharCode(0x200c, 0x200d)}]`, "g");
const DEVANAGARI_ZERO = 0x0966;

/** Fold case, Devanagari spelling variants, Devanagari digits and punctuation. */
export function norm(input: string): string {
  return input
    .normalize("NFD")
    .split(NUKTA)
    .join("") // za -> ja, fa -> pha
    .normalize("NFC")
    .split(CHANDRABINDU)
    .join(ANUSVARA)
    .split(CANDRA_O)
    .join(AA) // as in "doctor"
    .replace(ZERO_WIDTH, "")
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - DEVANAGARI_ZERO))
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function words(input: string): string[] {
  const n = norm(input);
  return n ? n.split(" ") : [];
}

/** True when the phrase appears in the text as whole words. Both are folded first. */
export function hasPhrase(text: string, phrase: string): boolean {
  const t = ` ${norm(text)} `;
  const p = norm(phrase);
  return p.length > 0 && t.includes(` ${p} `);
}

/** The longest phrase from the list that appears in the text, or null. */
export function findPhrase(text: string, phrases: readonly string[]): string | null {
  const t = ` ${norm(text)} `;
  let best: string | null = null;
  let bestLen = 0;
  for (const phrase of phrases) {
    const p = norm(phrase);
    if (p && p.length > bestLen && t.includes(` ${p} `)) {
      best = phrase;
      bestLen = p.length;
    }
  }
  return best;
}

/** Which key of a { key: phrases[] } table the text mentions; the longest match wins. */
export function findKey<K extends string>(text: string, table: Record<K, readonly string[]>): K | null {
  const t = ` ${norm(text)} `;
  let best: K | null = null;
  let bestLen = 0;
  for (const key of Object.keys(table) as K[]) {
    for (const phrase of table[key]) {
      const p = norm(phrase);
      if (p && p.length > bestLen && t.includes(` ${p} `)) {
        best = key;
        bestLen = p.length;
      }
    }
  }
  return best;
}

/** The digits of a phone number said aloud or typed: "98765 43210", or digit words. */
export function digitsOnly(input: string, digitWords?: Record<string, number>): string {
  let out = "";
  for (const w of words(input)) {
    if (/^\d+$/.test(w)) out += w;
    else if (digitWords && w in digitWords) out += String(digitWords[w]);
  }
  return out;
}

/**
 * Ids that sort by creation time and cannot be guessed. A patient's id is in the link to the
 * family's page and to the phone page, and that link is all that protects them.
 */
export function newId(prefix: string): string {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
  return `${prefix}_${Date.now().toString(36)}${random}`;
}
