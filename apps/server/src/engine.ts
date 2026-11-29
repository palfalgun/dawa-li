import {
  begin,
  callScript,
  en,
  getPack,
  judge,
  minutesOf,
  newId,
  onHeard,
  renderLines,
  RULES,
  SLOT_TIME,
  slotsOf,
  supply,
  type CallChannel,
  type CallContext,
  type CallOutcome,
  type CallPurpose,
  type CallRecord,
  type CallStepView,
  type DoseEvent,
  type FlowState,
  type Line,
  type Patient,
  type Plan,
  type Slot,
  type Spoken,
} from "@dawa/core";
import { config, enabled } from "./config";
import * as sarvam from "./sarvam";
import { SAMPLE_ID, activePlan, addAlert, callById, db, dosesOn, ensureDose, local, localOf, now, openCall, patientById, save } from "./store";

/*
 * Runs calls and the schedule. The call itself is decided by the flow in @dawa/core; this
 * file only connects it to storage, the clock and the two channels: the on-screen phone
 * ("simulator") and a real phone call placed through Sarvam ("sarvam_phone").
 */

type StepOut = CallStepView;

/** Seconds of real time an on-screen call rings before it counts as not picked up. */
const RING_SECONDS = 45;
const ringStarted = new Map<string, number>();

function context(call: CallRecord): { ctx: CallContext; patient: Patient; plan: Plan } {
  const patient = patientById(call.patientId);
  const plan = patient && activePlan(patient.id);
  if (!patient || !plan) throw new Error("This call's patient or plan no longer exists");
  // The first call a patient ever answers says that this is a computer helper.
  const first = !db.calls.some((c) => c.patientId === patient.id && c.id !== call.id && c.turns.length > 0);
  return { ctx: { purpose: call.purpose, patient, plan, slot: call.slot, first }, patient, plan };
}

function speak(call: CallRecord, lines: Line[], patient: Patient): Spoken[] {
  const pack = getPack(patient.language);
  const text = renderLines(lines, pack);
  const gloss = pack.code === "en" ? [] : renderLines(lines, en);
  const said = text.map((t, i) => ({ text: t, gloss: gloss[i] }));
  for (const s of said) call.turns.push({ who: "system", text: s.text, gloss: s.gloss, at: now().toISOString() });
  return said;
}

/** Starts a call. It rings until someone answers it or it times out. */
export function startCall(opts: { patient: Patient; purpose: CallPurpose; slot?: Slot; dose?: DoseEvent; channel?: CallChannel }): CallRecord {
  const previous = openCall(opts.patient.id);
  if (previous) {
    previous.status = "ended";
    previous.endedAt = now().toISOString();
  }
  const call: CallRecord = {
    id: newId("call"),
    patientId: opts.patient.id,
    doseId: opts.dose?.id,
    slot: opts.slot,
    purpose: opts.purpose,
    channel: opts.channel ?? "simulator",
    status: "ringing",
    turns: [],
    startedAt: now().toISOString(),
  };
  db.calls.push(call);
  ringStarted.set(call.id, Date.now());
  save();
  if (call.channel === "sarvam_phone") void placeRealCall(call);
  return call;
}

/** The patient picked up. */
export function answer(callId: string): StepOut {
  const call = callById(callId);
  if (!call) throw new Error("No such call");
  if (call.status !== "ringing") return { call, say: [], listen: call.status === "active", ended: call.status === "ended", outcome: call.outcome };
  const { ctx, patient } = context(call);
  const step = begin(ctx);
  call.status = "active";
  call.state = step.state;
  const say = speak(call, step.say, patient);
  if (step.outcome) finish(call, step.outcome);
  save();
  return { call, say, listen: step.listen, ended: Boolean(step.outcome), outcome: step.outcome };
}

/** The patient said something, or stayed silent (null). */
export function heard(callId: string, text: string | null, confidence?: number): StepOut {
  const call = callById(callId);
  if (!call) throw new Error("No such call");
  if (call.status !== "active") return { call, say: [], listen: false, ended: call.status === "ended", outcome: call.outcome };
  const { ctx, patient } = context(call);
  const step = onHeard(ctx, call.state as FlowState, text, getPack(patient.language), confidence);
  call.turns.push({ who: "patient", text: text?.trim() || "(silence)", kind: step.heardKind, at: now().toISOString() });
  call.state = step.state;
  const say = speak(call, step.say, patient);
  if (step.outcome) finish(call, step.outcome);
  save();
  return { call, say, listen: step.listen, ended: Boolean(step.outcome), outcome: step.outcome, heardKind: step.heardKind };
}

/** Nobody picked up, or the line dropped. */
export function hangUp(callId: string): CallRecord {
  const call = callById(callId);
  if (!call) throw new Error("No such call");
  if (call.status !== "ended") finish(call, call.status === "ringing" ? "no_answer" : "unclear");
  save();
  return call;
}

/** Ends a call and records what it means for the dose and for the family. */
function finish(call: CallRecord, outcome: CallOutcome) {
  call.status = "ended";
  call.outcome = outcome;
  call.endedAt = now().toISOString();
  ringStarted.delete(call.id);
  const patient = patientById(call.patientId);
  if (!patient) return;
  const pack = getPack(patient.language);
  const tell = (type: Parameters<typeof addAlert>[1], make: (p: typeof pack) => string) =>
    addAlert(patient.id, type, make(pack), pack.code === "en" ? undefined : make(en));

  if (outcome === "unwell") tell("unwell", (p) => p.family.unwell(patient.label));

  if (call.purpose === "practice") {
    if (outcome === "practice_ok") patient.practiceDone = true;
    if (outcome === "practice_failed") tell("practice_failed", (p) => p.family.practiceFailed(patient.label));
    return;
  }

  const dose = db.doses.find((d) => d.id === call.doseId);
  if (!dose) return;
  const slot = dose.slot;
  const inMinutes = (m: number) => new Date(now().getTime() + m * 60_000).toISOString();
  dose.updatedAt = now().toISOString();

  if (outcome === "said_yes") dose.status = "said_yes";
  else if (outcome === "unwell") dose.status = "unwell";
  else if (outcome === "later") {
    dose.laterCount += 1;
    if (dose.laterCount > RULES.maxLater) {
      dose.status = "missed";
      tell("missed", (p) => p.family.missed(patient.label, slot));
    } else {
      dose.status = "later";
      dose.nextCallAt = inMinutes(RULES.laterRetryMin);
    }
  } else {
    // no clear answer, or the phone was not picked up
    dose.failedTries += 1;
    if (dose.failedTries >= RULES.maxFailedTries) {
      dose.status = "missed";
      if (outcome === "no_answer") tell("no_answer", (p) => p.family.noAnswer(patient.label, slot));
      else tell("missed", (p) => p.family.missed(patient.label, slot));
    } else dose.nextCallAt = inMinutes(RULES.unclearRetryMin);
  }
}

/** "Call now" from the pages: start a dose or practice call straight away. */
export function callNow(patientId: string, purpose: CallPurpose, slot?: Slot, channel?: CallChannel): CallRecord {
  const patient = patientById(patientId);
  const plan = patient && activePlan(patient.id);
  if (!patient || !plan) throw new Error("No such patient, or no plan yet");
  if (purpose === "practice") return startCall({ patient, purpose, channel });
  const wanted = slot ?? slotsOf(plan)[0] ?? "morning";
  const dose = ensureDose(plan, local().date, wanted);
  // a demo control: asking again starts that dose afresh
  Object.assign(dose, { status: "pending", failedTries: 0, laterCount: 0, nextCallAt: undefined });
  return startCall({ patient, purpose, slot: wanted, dose, channel });
}

/** One pass of the schedule. Safe to run as often as you like. */
export function tick() {
  const here = local();
  const at = now();

  // on-screen calls that rang out
  for (const call of db.calls) {
    if (call.status !== "ringing" || call.channel !== "simulator") continue;
    const since = ringStarted.get(call.id);
    if (since === undefined) ringStarted.set(call.id, Date.now());
    else if (Date.now() - since > RING_SECONDS * 1000) finish(call, "no_answer");
  }

  for (const patient of db.patients) {
    const plan = activePlan(patient.id);
    if (!plan || here.date < plan.startDate) continue;

    // On a plan's first day, times that had already passed when it was confirmed are skipped.
    const confirmed = localOf(new Date(plan.confirmedAt));
    for (const slot of slotsOf(plan)) {
      if (here.date === confirmed.date && minutesOf(SLOT_TIME[slot]) < confirmed.minutes) continue;
      ensureDose(plan, here.date, slot);
    }

    // doses left open on earlier days
    for (const dose of db.doses) {
      if (dose.patientId !== patient.id || dose.date >= here.date) continue;
      if (dose.status === "pending" || dose.status === "later") dose.status = "missed";
    }

    for (const dose of dosesOn(patient.id, here.date)) {
      if (dose.planId !== plan.id || (dose.status !== "pending" && dose.status !== "later")) continue;
      const due = minutesOf(SLOT_TIME[dose.slot]);
      if (here.minutes < due) continue;
      if (here.minutes > due + RULES.missedAfterMin) {
        dose.status = "missed";
        const pack = getPack(patient.language);
        addAlert(patient.id, "missed", pack.family.missed(patient.label, dose.slot), pack.code === "en" ? undefined : en.family.missed(patient.label, dose.slot));
        continue;
      }
      if (dose.nextCallAt && at < new Date(dose.nextCallAt)) continue;
      if (openCall(patient.id)) continue; // one call at a time
      // Live, with the calling keys and a counter PIN set, the patient's own phone rings. In demo
      // mode, with no keys, or with a counter anyone can use, it is the phone on the screen. The
      // sample patient's made-up number is never rung.
      const real = !config.demoMode && enabled.sarvamCalls && Boolean(config.counterPin) && patient.id !== SAMPLE_ID;
      startCall({ patient, purpose: "dose", slot: dose.slot, dose, channel: real ? "sarvam_phone" : "simulator" });
    }

    // five days before the tablets run out, tell the family once
    const left = supply(plan, here.date);
    if (left.warn && left.daysLeft >= 0 && !db.meta.refillWarned.includes(plan.id)) {
      db.meta.refillWarned.push(plan.id);
      const pack = getPack(patient.language);
      const days = Math.max(1, left.daysLeft);
      addAlert(patient.id, "refill", pack.family.refill(patient.label, days), pack.code === "en" ? undefined : en.family.refill(patient.label, days), plan.id);
    }
  }
  save();
}

/* ---------- real phone calls through Sarvam ---------- */

const pollTimers = new Map<string, NodeJS.Timeout>();

/** What Sarvam reports for a call nobody picked up. Any other status may be a phone that is still ringing. */
const NOT_PICKED_UP = new Set(["no_answer", "busy", "failed"]);
/**
 * How often Sarvam is asked how a real call went, and for how long. Sarvam's own list of
 * calls can be a minute old, so the answer comes a little while after the call ends; asking
 * often means it is not kept waiting on our side as well.
 */
const REAL_CALL_ASK_MS = 2_000;
const REAL_CALL_GIVE_UP_MS = 10 * 60_000;

async function placeRealCall(call: CallRecord) {
  try {
    const { ctx, patient } = context(call);
    const pack = getPack(patient.language);
    call.externalId = await sarvam.placeCall({
      phone: patient.phone,
      language: pack.sarvamLanguage,
      script: callScript(ctx, pack),
      metadata: { call_id: call.id },
    });
    call.status = "active";
    save();
    pollRealCall(call.id, 0);
  } catch (err) {
    call.turns.push({ who: "system", text: `Real call failed: ${(err as Error).message}`, at: now().toISOString() });
    finish(call, "no_answer");
    save();
  }
}

/** Without a public address for the webhook, ask Sarvam how the call went. */
function pollRealCall(callId: string, tries: number) {
  const timer = setTimeout(async () => {
    pollTimers.delete(callId);
    const call = callById(callId);
    if (!call || call.status === "ended" || !call.externalId) return;
    try {
      const attempt = await sarvam.findAttempt(call.externalId);
      const status = attempt?.connectivity_status?.toLowerCase();
      if (status && NOT_PICKED_UP.has(status)) return void completeRealCall(call.id, { connected: false });
      if (attempt?.interaction_id && attempt.end_datetime) {
        const messages = await sarvam.transcript(attempt.interaction_id);
        // Sarvam answers with an empty list until the transcript is ready. Judging that would
        // count a call we have not read yet as "no clear answer", so ask again instead.
        if (messages.length)
          return void completeRealCall(call.id, { connected: true, turns: messages.map((m) => ({ who: m.role === "user" ? "patient" : "system", text: m.content })) });
      }
    } catch (err) {
      console.error("Sarvam poll failed:", (err as Error).message);
    }
    if ((tries + 1) * REAL_CALL_ASK_MS < REAL_CALL_GIVE_UP_MS) pollRealCall(callId, tries + 1);
    else completeRealCall(callId, { connected: false });
  }, REAL_CALL_ASK_MS);
  pollTimers.set(callId, timer);
}

/**
 * A real call is over. Our own rules sort what the patient said: the calling service runs
 * the call, but it does not decide whether a dose counts as "said yes".
 */
export function completeRealCall(
  callId: string,
  result: { connected: boolean; turns?: Array<{ who: "system" | "patient"; text: string }>; english?: boolean },
) {
  const call = callById(callId);
  if (!call || call.status === "ended") return;
  const timer = pollTimers.get(callId);
  if (timer) clearTimeout(timer);
  if (!result.connected) {
    finish(call, "no_answer");
    return save();
  }
  const { ctx, patient } = context(call);
  const turns = result.turns ?? [];
  for (const t of turns) call.turns.push({ ...t, at: now().toISOString() });
  const outcome = judge(ctx, turns.filter((t) => t.who === "patient").map((t) => t.text), result.english ? en : getPack(patient.language));
  finish(call, outcome);
  save();
}

export const realCallsEnabled = () => enabled.sarvamCalls;
