import fs from "node:fs";
import path from "node:path";
import {
  addDays,
  newId,
  slotsOf,
  type Alert,
  type CallRecord,
  type DoseEvent,
  type Medicine,
  type Patient,
  type Plan,
  type Slot,
} from "@dawa/core";
import { config } from "./config";

/*
 * Storage and the clock. Everything lives in memory and is saved to one JSON file, which is
 * plenty for a prototype and leaves nothing to install. A production version would move this
 * to Postgres without touching the rest of the code: only this file knows where data lives.
 */

interface Db {
  patients: Patient[];
  plans: Plan[];
  doses: DoseEvent[];
  calls: CallRecord[];
  alerts: Alert[];
  meta: {
    /** Demo mode: the moment the frozen clock shows, as epoch milliseconds. */
    clockMs?: number;
    /** Plans whose family has already been told the tablets are running out. */
    refillWarned: string[];
  };
}

const empty = (): Db => ({ patients: [], plans: [], doses: [], calls: [], alerts: [], meta: { refillWarned: [] } });

// Live plans are kept apart from the demo's data, so switching modes, or "Reset demo", can never touch them.
const file = path.join(config.dataDir, config.demoMode ? "db.json" : "live.json");
export let db: Db = empty();

let saveTimer: NodeJS.Timeout | null = null;
/** Skip disk writes in tests. */
let persist = true;
export const setPersist = (on: boolean) => (persist = on);

export function save() {
  if (!persist || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(config.dataDir, { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(db));
      fs.renameSync(`${file}.tmp`, file);
    } catch (err) {
      console.error("Could not save data:", err);
    }
  }, 150);
}

export function load() {
  try {
    db = { ...empty(), ...(JSON.parse(fs.readFileSync(file, "utf8")) as Db) };
  } catch {
    db = empty();
  }
  // Demo mode starts with the sample patient. Live mode holds only plans recorded at the counter.
  if (!config.demoMode) dropSample();
  else if (!db.patients.length) seed();
}

/** Takes out the sample patient and everything of his: in live mode nothing is made up. */
export function dropSample() {
  db.patients = db.patients.filter((p) => p.id !== SAMPLE_ID);
  db.plans = db.plans.filter((p) => p.patientId !== SAMPLE_ID);
  db.doses = db.doses.filter((d) => d.patientId !== SAMPLE_ID);
  db.calls = db.calls.filter((c) => c.patientId !== SAMPLE_ID);
  db.alerts = db.alerts.filter((a) => a.patientId !== SAMPLE_ID);
}

/* ---------- the clock ---------- */

const offsetMs = () => config.tzOffsetMin * 60_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** "Now". Frozen in demo mode so a call fires only when someone moves the clock. */
export function now(): Date {
  if (!config.demoMode) return new Date();
  if (db.meta.clockMs === undefined) db.meta.clockMs = localToMs(localOf(new Date()).date, "07:55");
  return new Date(db.meta.clockMs);
}

/** A moment as the patient's local date and time. */
export function localOf(at: Date) {
  const d = new Date(at.getTime() + offsetMs());
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const hhmm = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return { date, hhmm, minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

export const local = () => localOf(now());

function localToMs(date: string, hhmm: string): number {
  return Date.parse(`${date}T${hhmm}:00Z`) - offsetMs();
}

/** Demo only. Moves the clock to a time today, or to that time tomorrow if it has passed. */
export function setClock(hhmm: string) {
  const here = local();
  const target = localToMs(here.date, hhmm);
  db.meta.clockMs = target >= now().getTime() ? target : localToMs(addDays(here.date, 1), hhmm);
  save();
}

export function advanceClock(minutes: number) {
  db.meta.clockMs = now().getTime() + minutes * 60_000;
  save();
}

export const clockInfo = () => ({ ...local(), iso: now().toISOString(), demo: config.demoMode });

/* ---------- lookups ---------- */

export const patientById = (id: string) => db.patients.find((p) => p.id === id);
export const activePlan = (patientId: string) => db.plans.find((p) => p.patientId === patientId && p.active);
export const callById = (id: string) => db.calls.find((c) => c.id === id);
export const openCall = (patientId: string) => db.calls.find((c) => c.patientId === patientId && c.status !== "ended");
export const dosesOn = (patientId: string, date: string) => db.doses.filter((d) => d.patientId === patientId && d.date === date);

export function ensureDose(plan: Plan, date: string, slot: Slot): DoseEvent {
  let dose = db.doses.find((d) => d.planId === plan.id && d.date === date && d.slot === slot);
  if (!dose) {
    dose = { id: newId("dose"), patientId: plan.patientId, planId: plan.id, date, slot, status: "pending", failedTries: 0, laterCount: 0, updatedAt: now().toISOString() };
    db.doses.push(dose);
  }
  return dose;
}

export function addAlert(patientId: string, type: Alert["type"], message: string, gloss?: string, planId?: string) {
  db.alerts.push({ id: newId("alert"), patientId, type, message, gloss, createdAt: now().toISOString(), ...(planId ? { planId } : {}) });
  save();
}

/* ---------- sample data ---------- */

const med = (cue: Medicine["cue"], doses: [number, number, number], food: Medicine["food"], heard: string): Medicine => ({
  id: newId("med"),
  cue,
  doses: { morning: doses[0], afternoon: doses[1], night: doses[2] },
  food,
  days: 30,
  heard,
});

/** The sample patient's id. His phone number is made up, so a real call must never go to it. */
export const SAMPLE_ID = "sample";

/** One sample patient, so the first screen is never empty. */
export function seed() {
  db = empty();
  const today = local().date;
  const patient: Patient = {
    id: SAMPLE_ID,
    label: "पापा",
    phone: "9876543210",
    language: "hi",
    callTo: "patient",
    pehchaan: "lines",
    practiceDone: true,
    createdAt: now().toISOString(),
  };
  const plan: Plan = {
    id: newId("plan"),
    patientId: patient.id,
    medicines: [
      med({ kind: "lines", value: "1" }, [1, 0, 1], "after", "शुगर की गोली, सुबह और रात एक एक, खाने के बाद।"),
      med({ kind: "lines", value: "2" }, [1, 0, 0], "before", "बीपी की गोली, सुबह एक, खाली पेट।"),
      med({ kind: "lines", value: "3" }, [0, 0, 1], "after", "रात को एक गोली, खाने के बाद।"),
    ],
    confirmedBy: "medicine_giver",
    confirmedAt: now().toISOString(),
    // 25 days in, so the "tablets are running out" message shows in the family view
    startDate: addDays(today, -25),
    active: true,
  };
  db.patients.push(patient);
  db.plans.push(plan);
  // yesterday, for a little history
  const yesterday = addDays(today, -1);
  for (const slot of slotsOf(plan)) {
    const dose = ensureDose(plan, yesterday, slot);
    dose.status = "said_yes";
  }
  save();
}
