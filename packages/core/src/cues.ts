import { COLOURS, PURPOSES, SLOTS, type Colour, type Cue, type CueKind, type Medicine, type Purpose, type Slot } from "./types";
import type { Pack } from "./packs/types";
import { findKey, norm } from "./text";

/*
 * "Pehchaan": how the patient recognises each medicine. Studies in India show most patients
 * go by how a tablet or its pack looks, and many who never went to school rely on someone
 * else, so the family chooses the way that suits the patient. See docs/RESEARCH.md.
 */

export interface CueOption {
  kind: CueKind;
  title: string;
  hint: string;
  /** True when we add the mark ourselves, so it stays the same when the supplier changes. */
  weAddIt: boolean;
}

export const CUE_OPTIONS: CueOption[] = [
  { kind: "lines", title: "Pen lines", hint: "One line on the first strip, two on the second", weAddIt: true },
  { kind: "colour", title: "A colour mark", hint: "A red, blue or yellow mark on each strip", weAddIt: true },
  { kind: "bands", title: "Rubber bands", hint: "By touch, for weak eyesight", weAddIt: true },
  { kind: "box", title: "A box for each time", hint: "Morning box, afternoon box, night box", weAddIt: true },
  { kind: "look", title: "How the tablet looks", hint: "\"Small white tablet\", in your own words", weAddIt: false },
  { kind: "purpose", title: "What it is for", hint: "\"Sugar ki goli\", \"BP ki goli\"", weAddIt: false },
];

/** Two medicines must never share a description. This is the form they are compared in. */
export function cueKey(cue: Cue): string {
  return cue.kind === "box" ? "box" : `${cue.kind}:${norm(cue.value)}`;
}

/** True when this cue would be confused with one already in the plan. Boxes never clash. */
export function clashes(cue: Cue, existing: Array<Pick<Medicine, "cue">>): boolean {
  if (cue.kind === "box") return false;
  const key = cueKey(cue);
  return existing.some((m) => cueKey(m.cue) === key);
}

/**
 * True when a call in this language would name the medicine in the same words as one already
 * in the plan. "sugar" and "शुगर" are written differently, but he hears "sugar ki goli" twice.
 */
export function soundsTheSame(cue: Cue, existing: Array<Pick<Medicine, "cue">>, pack: Pack): boolean {
  if (cue.kind === "box") return false;
  const name = norm(pack.cue(cue, "name"));
  return existing.some((m) => m.cue.kind !== "box" && norm(pack.cue(m.cue, "name")) === name);
}

/**
 * True when a strip with these doses can go in the boxes. The call says one number for a
 * whole box ("subah wale dibbe ke har patte se ek goli"), so at each time of day a strip
 * must have the same number of tablets as the strips already in that box.
 */
export function fitsBox(doses: Record<Slot, number>, existing: Array<Pick<Medicine, "cue" | "doses">>): boolean {
  const boxed = existing.filter((m) => m.cue.kind === "box");
  return SLOTS.every((slot) => !doses[slot] || boxed.every((m) => !m.doses[slot] || m.doses[slot] === doses[slot]));
}

/** The next free number of lines or rubber bands. */
export function nextCount(kind: "lines" | "bands", existing: Array<Pick<Medicine, "cue">>): number {
  const taken = new Set(existing.filter((m) => m.cue.kind === kind).map((m) => Number(m.cue.value)));
  let n = 1;
  while (taken.has(n)) n++;
  return n;
}

export function parseColour(said: string, pack: Pack): Colour | null {
  return findKey(said, pack.hear.colours);
}

export function parsePurpose(said: string, pack: Pack): Purpose | null {
  return findKey(said, pack.hear.purposes);
}

export function parseCueKind(said: string, pack: Pack): CueKind | "helper" | null {
  return findKey(said, pack.hear.cueKinds);
}

export const isColour = (v: string): v is Colour => (COLOURS as readonly string[]).includes(v);
export const isPurpose = (v: string): v is Purpose => (PURPOSES as readonly string[]).includes(v);

/** Hex colours for drawing a colour mark on screen. */
export const COLOUR_HEX: Record<Colour, string> = {
  red: "#d92d20",
  blue: "#1d4ed8",
  green: "#15803d",
  yellow: "#eab308",
  black: "#18181b",
  white: "#ffffff",
  pink: "#ec4899",
  orange: "#ea580c",
};
