import type { AnswerKind, CallOutcome, CallPurpose, Cue, Food, Medicine, Patient, Plan, Slot } from "./types";
import { SLOTS } from "./types";
import type { Pack } from "./packs/types";
import { classify } from "./classify";

/*
 * The reminder call, as a small state machine with no I/O. The on-screen phone, a real phone
 * call and the tests all drive this same code, so a call behaves the same everywhere.
 *
 * It only ever says fixed sentences from a language pack. No AI model writes what the
 * patient hears.
 */

/** One thing to say, independent of language. Render it with a pack. */
export type Line =
  | { t: "hello" | "intro" | "ask" | "yes" | "later" | "repeatLead" | "unwell" | "unclear" | "giveUp" }
  | { t: "practiceIntro" | "practiceOk" | "practiceDone" | "practiceFail" | "helperAsk" }
  | { t: "timeNow"; slot: Slot }
  /** "Abhi do dawa leni hain": said before two or more medicines. */
  | { t: "doseCount"; count: number; give?: boolean }
  | { t: "dose"; cue: Cue; slot: Slot; qty: number; food: Food; nth?: number; of?: number; give?: boolean }
  | { t: "boxDose"; slot: Slot; strips: number; qty: number; food: Food; give?: boolean }
  | { t: "practiceAsk"; cue: Cue; slot?: Slot }
  | { t: "helperLead"; label: string; slot: Slot };

export function renderLine(line: Line, pack: Pack): string {
  switch (line.t) {
    case "timeNow":
      return pack.call.timeNow[line.slot];
    case "doseCount":
      return pack.call.doseCount(line.count, line.give);
    case "dose":
      return pack.call.dose(line.cue, line.slot, line.qty, line.food, { nth: line.nth ?? 0, of: line.of ?? 1, give: Boolean(line.give) });
    case "boxDose":
      return pack.call.boxDose(line.slot, line.strips, line.qty, line.food, line.give);
    case "practiceAsk":
      return pack.call.practiceAsk(line.cue, line.slot);
    case "helperLead":
      return pack.call.helperLead(line.label, line.slot);
    default:
      return pack.call[line.t];
  }
}

export const renderLines = (lines: Line[], pack: Pack): string[] => lines.map((l) => renderLine(l, pack));

export interface CallContext {
  purpose: CallPurpose;
  patient: Pick<Patient, "label" | "callTo">;
  plan: Pick<Plan, "medicines">;
  /** Which dose this call is about. Not used for a practice call. */
  slot?: Slot;
  /** True on the very first call: say that this is a computer helper set up by the family. */
  first?: boolean;
}

export interface FlowState {
  step: "ask" | "practice" | "end";
  repeats: number;
  unclear: number;
  /** Which medicine the practice call is on. */
  item: number;
}

export interface FlowStep {
  state: FlowState;
  say: Line[];
  /** True when the call should now wait for the patient to speak. */
  listen: boolean;
  /** Set when the call is over. */
  outcome?: CallOutcome;
  /** How the last thing the patient said was sorted. */
  heardKind?: AnswerKind;
  because?: string;
}

const MAX_REPEATS = 2;
const MAX_UNCLEAR = 1;

/**
 * The dose sentences for one time of day. Each strip still gets a sentence of its own, with
 * its own number of tablets: the listener cannot read, and must never have to work out which
 * number goes with which strip. What changes with their place is how the sentences run on.
 * `give` is true when the call is to someone who gives the medicine.
 */
export function doseLines(medicines: Medicine[], slot: Slot, give = false): Line[] {
  const due = medicines.filter((m) => m.doses[slot] > 0);
  const boxed = due.filter((m) => m.cue.kind === "box");
  const loose = due.filter((m) => m.cue.kind !== "box");
  const lines: Line[] = [];
  // Two or more strips: say how many first, as a person would. A box is one thing to reach
  // for, whatever is in it, so a plan with a box is not counted aloud.
  if (!boxed.length && loose.length > 1) lines.push({ t: "doseCount", count: loose.length, give });
  if (boxed.length) {
    const sameFood = boxed.every((m) => m.food === boxed[0].food) ? boxed[0].food : "any";
    lines.push({ t: "boxDose", slot, strips: boxed.length, qty: boxed[0].doses[slot], food: sameFood, give });
  }
  const before = boxed.length ? 1 : 0;
  loose.forEach((m, i) => lines.push({ t: "dose", cue: m.cue, slot, qty: m.doses[slot], food: m.food, nth: before + i, of: before + loose.length, give }));
  return lines;
}

/** What the practice call asks him to pick up, one at a time. */
export function practiceItems(medicines: Medicine[]): Array<{ cue: Cue; slot?: Slot }> {
  const items: Array<{ cue: Cue; slot?: Slot }> = [];
  const boxSlots = new Set<Slot>();
  for (const m of medicines) {
    const first = SLOTS.find((s) => m.doses[s] > 0);
    if (m.cue.kind === "box") {
      for (const s of SLOTS) if (m.doses[s] > 0) boxSlots.add(s);
    } else items.push({ cue: m.cue, slot: first });
  }
  for (const s of SLOTS) if (boxSlots.has(s)) items.push({ cue: { kind: "box", value: "" }, slot: s });
  return items;
}

function opening(ctx: CallContext): Line[] {
  const lines: Line[] = [{ t: "hello" }];
  if (ctx.first) lines.push({ t: "intro" });
  return lines;
}

function doseAsk(ctx: CallContext): Line[] {
  const slot = ctx.slot ?? "morning";
  const helper = ctx.patient.callTo === "helper";
  return [
    helper ? { t: "helperLead", label: ctx.patient.label, slot } : { t: "timeNow", slot },
    ...doseLines(ctx.plan.medicines, slot, helper),
    { t: helper ? "helperAsk" : "ask" },
  ];
}

/** The first thing the call says after it is picked up. */
export function begin(ctx: CallContext): FlowStep {
  const state: FlowState = { step: ctx.purpose === "practice" ? "practice" : "ask", repeats: 0, unclear: 0, item: 0 };
  if (ctx.purpose === "practice") {
    const items = practiceItems(ctx.plan.medicines);
    if (!items.length) return { state: { ...state, step: "end" }, say: opening(ctx), listen: false, outcome: "practice_ok" };
    return { state, say: [...opening(ctx), { t: "practiceIntro" }, { t: "practiceAsk", ...items[0] }], listen: true };
  }
  return { state, say: [...opening(ctx), ...doseAsk(ctx)], listen: true };
}

const end = (state: FlowState, say: Line[], outcome: CallOutcome, heardKind: AnswerKind, because?: string): FlowStep => ({
  state: { ...state, step: "end" },
  say,
  listen: false,
  outcome,
  heardKind,
  because,
});

/** What the call does with what the patient said. Pass null for silence. */
export function onHeard(ctx: CallContext, state: FlowState, said: string | null, pack: Pack, confidence?: number): FlowStep {
  if (state.step === "end") return { state, say: [], listen: false };
  const { kind, because } = classify(said, pack, confidence);

  if (kind === "unwell") return end(state, [{ t: "unwell" }], "unwell", kind, because);

  if (state.step === "practice") {
    const items = practiceItems(ctx.plan.medicines);
    const current = items[state.item];
    if (kind === "yes") {
      const next = state.item + 1;
      if (next >= items.length) return end(state, [{ t: "practiceOk" }, { t: "practiceDone" }], "practice_ok", kind, because);
      return {
        state: { ...state, item: next, repeats: 0, unclear: 0 },
        say: [{ t: "practiceOk" }, { t: "practiceAsk", ...items[next] }],
        listen: true,
        heardKind: kind,
        because,
      };
    }
    if (kind === "repeat" && state.repeats < MAX_REPEATS)
      return { state: { ...state, repeats: state.repeats + 1 }, say: [{ t: "practiceAsk", ...current }], listen: true, heardKind: kind, because };
    // "nahi mila", an unclear answer or silence: ask once more, then tell the family.
    if (state.unclear < MAX_UNCLEAR)
      return { state: { ...state, unclear: state.unclear + 1 }, say: [{ t: "practiceAsk", ...current }], listen: true, heardKind: kind, because };
    return end(state, [{ t: "practiceFail" }], "practice_failed", kind, because);
  }

  if (kind === "yes") return end(state, [{ t: "yes" }], "said_yes", kind, because);
  if (kind === "later") return end(state, [{ t: "later" }], "later", kind, because);
  if (kind === "repeat" && state.repeats < MAX_REPEATS)
    return {
      state: { ...state, repeats: state.repeats + 1 },
      say: [{ t: "repeatLead" }, ...doseAsk(ctx)],
      listen: true,
      heardKind: kind,
      because,
    };
  // Unclear, silence, or a third "what?": ask once more in the simplest words, then stop.
  if (state.unclear < MAX_UNCLEAR)
    return { state: { ...state, unclear: state.unclear + 1 }, say: [{ t: "unclear" }], listen: true, heardKind: kind, because };
  return end(state, [{ t: "giveUp" }], "unclear", kind, because);
}

/**
 * Every sentence this patient's calls can say, each once, in the pack's language. A page
 * speaks a call one sentence at a time, so these are what a speech service is asked for, and
 * they can all be made before the phone rings: dose calls at each time of day the plan has,
 * every reply, and the practice call.
 */
export function callSentences(patient: CallContext["patient"], plan: CallContext["plan"], pack: Pack): string[] {
  const lines: Line[] = [{ t: "repeatLead" }, { t: "yes" }, { t: "later" }, { t: "unwell" }, { t: "unclear" }, { t: "giveUp" }];
  for (const slot of SLOTS) {
    // the first call also says who is calling, so it holds every opening line
    if (plan.medicines.some((m) => m.doses[slot] > 0)) lines.push(...begin({ purpose: "dose", patient, plan, slot, first: true }).say);
  }
  const items = practiceItems(plan.medicines);
  if (items.length) {
    lines.push(...begin({ purpose: "practice", patient, plan, first: true }).say);
    for (const item of items) lines.push({ t: "practiceAsk", ...item });
    lines.push({ t: "practiceOk" }, { t: "practiceDone" }, { t: "practiceFail" });
  }
  return [...new Set(renderLines(lines, pack))];
}

/**
 * Replays what the patient said through the flow and returns the outcome. Used when a
 * calling service runs the call and hands back a transcript: our rules, not theirs, decide
 * whether the dose counts as "said yes".
 */
export function judge(ctx: CallContext, utterances: Array<string | null>, pack: Pack): CallOutcome {
  let step = begin(ctx);
  for (const said of utterances) {
    if (step.outcome) break;
    step = onHeard(ctx, step.state, said, pack);
  }
  return step.outcome ?? (ctx.purpose === "practice" ? "practice_failed" : "unclear");
}

/** Every sentence a dose call may need, already in the patient's language. */
export function callScript(ctx: CallContext, pack: Pack) {
  const r = (lines: Line[]) => renderLines(lines, pack).join(" ");
  return {
    opening: r(begin(ctx).say),
    repeat: r([{ t: "repeatLead" }, ...doseAsk(ctx)]),
    yes: r([{ t: "yes" }]),
    later: r([{ t: "later" }]),
    unwell: r([{ t: "unwell" }]),
    unclear: r([{ t: "unclear" }]),
    giveUp: r([{ t: "giveUp" }]),
    // for "who is calling?": it is a computer helper, and it never pretends to be a person
    who: r([{ t: "intro" }]),
  };
}
