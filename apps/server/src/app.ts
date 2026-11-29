import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Hono, type Context } from "hono";
import {
  CUE_KINDS,
  LANGUAGES,
  SLOTS,
  clashes,
  getPack,
  newId,
  supply,
  type ConfigView,
  type CueKind,
  type LangCode,
  type Medicine,
  type Patient,
  type PatientSummary,
  type PatientView,
  type Plan,
  type PlanInput,
  type Slot,
} from "@dawa/core";
import { config, enabled } from "./config";
import { answer, callNow, completeRealCall, hangUp, heard, startCall, tick } from "./engine";
import * as sarvam from "./sarvam";
import { SAMPLE_ID, activePlan, advanceClock, callById, clockInfo, db, dosesOn, local, now, openCall, patientById, save, seed, setClock } from "./store";

/* The HTTP API. docs/CONTRACTS.md lists every route with an example. */

export const app = new Hono();

app.onError((err, c) => {
  if (err instanceof sarvam.NotConfigured) return c.json({ error: "key_not_set", message: err.message }, 501);
  // Written down so a refused request can be traced. The message never holds a key or a phone number.
  const cause = (err as { cause?: { code?: string; message?: string } }).cause;
  console.error(`${c.req.method} ${c.req.path}: ${err.message}${cause ? ` (${cause.code ?? cause.message ?? "unknown cause"})` : ""}`);
  return c.json({ error: "bad_request", message: err.message }, 400);
});

const api = new Hono();

api.get("/health", (c) => c.json({ ok: true }));

api.get("/config", (c) => {
  const view: ConfigView = {
    demoMode: config.demoMode,
    speech: { sarvam: enabled.sarvamSpeech },
    calls: { sarvam: enabled.sarvamCalls },
    counter: { pin: pinNeeded() },
    languages: LANGUAGES.map((code) => {
      const p = getPack(code);
      return { code, name: p.name, nativeName: p.nativeName, bcp47: p.bcp47 };
    }),
    clock: clockInfo(),
  };
  return c.json(view);
});

/* ---------- who may record a plan ---------- */

/** How often one caller did something in the last minute, by address. */
function within(use: Map<string, number[]>, c: Context, perMinute: number): boolean {
  const forwarded = c.req.header("x-forwarded-for")?.split(",")[0].trim();
  const socket = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
  const who = forwarded || socket || "local";
  const minuteAgo = Date.now() - 60_000;
  const recent = (use.get(who) ?? []).filter((at) => at > minuteAgo);
  if (use.size > 5000) use.clear();
  if (recent.length >= perMinute) return use.set(who, recent), false;
  return use.set(who, [...recent, Date.now()]), true;
}

/*
 * Live, a saved plan makes this server ring a phone number every day. So with COUNTER_PIN
 * set, only someone who knows it can record a plan. Demo mode is open to all: it rings
 * nothing but the phone on the screen.
 */
const pinNeeded = () => !config.demoMode && Boolean(config.counterPin);
function pinGiven(c: Context): boolean {
  const given = Buffer.from(c.req.header("x-counter-pin") ?? "");
  const pin = Buffer.from(config.counterPin ?? "");
  return given.length === pin.length && crypto.timingSafeEqual(given, pin);
}
const pinTries = new Map<string, number[]>();

/** The counter page checks the PIN before the conversation starts, not after it. */
api.post("/counter/unlock", (c) => {
  if (!pinNeeded()) return c.json({ ok: true });
  if (!within(pinTries, c, 10)) return c.json({ error: "too_many_requests", message: "Too many tries. Wait a minute." }, 429);
  return pinGiven(c) ? c.json({ ok: true }) : c.json({ error: "wrong_pin", message: "That is not the counter PIN." }, 401);
});

/* ---------- patients and plans ---------- */

api.get("/patients", (c) => {
  // Live, there is no list for anyone to read: a family reaches its plan by its own link only.
  if (!config.demoMode) return c.json([] satisfies PatientSummary[]);
  const list: PatientSummary[] = db.patients.map((p) => ({
    id: p.id,
    label: p.label,
    phone: p.phone,
    language: p.language,
    medicines: activePlan(p.id)?.medicines.length ?? 0,
    practiceDone: p.practiceDone,
  }));
  return c.json(list);
});

function viewOf(patient: Patient): PatientView {
  const plan = activePlan(patient.id) ?? null;
  const here = local();
  return {
    patient,
    plan,
    // Only the plan in force. When a plan is recorded again, the doses of the plan it replaced
    // stay behind, and the family page would show those instead of what was said today.
    today: { date: here.date, doses: dosesOn(patient.id, here.date).filter((d) => d.planId === plan?.id) },
    supply: plan ? supply(plan, here.date) : null,
    // "The tablets are running out" is about one plan. Once a new plan is recorded it is out of date.
    alerts: db.alerts.filter((a) => a.patientId === patient.id && (!a.planId || a.planId === plan?.id)).reverse(),
    calls: db.calls.filter((call) => call.patientId === patient.id).slice(-12).reverse(),
    clock: clockInfo(),
  };
}

api.get("/patients/:id", (c) => {
  tick();
  const patient = patientById(c.req.param("id"));
  return patient ? c.json(viewOf(patient)) : c.json({ error: "not_found" }, 404);
});

/** The counter page saves a plan here, only after it has been read back and confirmed. */
api.post("/plans", async (c) => {
  if (pinNeeded() && !pinGiven(c)) return c.json({ error: "pin_required", message: "Enter the counter PIN to record a plan." }, 401);
  const input = (await c.req.json()) as PlanInput;
  const phone = String(input?.patient?.phone ?? "").replace(/\D/g, "").slice(-10);
  if (phone.length !== 10) throw new Error("The patient's phone number must have 10 digits");
  if (!Array.isArray(input.medicines) || !input.medicines.length) throw new Error("A plan needs at least one medicine");
  if (input.medicines.length > 5) throw new Error("A plan can have at most five medicines");
  const language: LangCode = LANGUAGES.includes(input.patient.language) ? input.patient.language : "hi";
  const pehchaan: CueKind = CUE_KINDS.includes(input.patient.pehchaan) ? input.patient.pehchaan : "lines";

  const medicines: Medicine[] = [];
  for (const m of input.medicines) {
    const doses = Object.fromEntries(SLOTS.map((s) => [s, Number(m.doses?.[s]) || 0])) as Record<Slot, number>;
    if (!SLOTS.some((s) => doses[s] > 0)) throw new Error("Every medicine needs at least one time of day");
    if (!m.cue || !CUE_KINDS.includes(m.cue.kind)) throw new Error("Every medicine needs a way to recognise it");
    const cue = { kind: m.cue.kind, value: String(m.cue.value ?? "").slice(0, 80) };
    // Two medicines must never share a description.
    if (clashes(cue, medicines)) throw new Error("Two medicines have the same description");
    medicines.push({
      id: newId("med"),
      cue,
      doses,
      food: m.food === "before" || m.food === "after" ? m.food : "any",
      days: Math.min(120, Math.max(1, Math.round(Number(m.days) || 30))),
      heard: m.heard ? String(m.heard).slice(0, 400) : undefined,
    });
  }

  let patient = db.patients.find((p) => p.phone === phone);
  if (!patient) {
    patient = { id: newId("pt"), label: "", phone, language, callTo: "patient", pehchaan, practiceDone: false, createdAt: now().toISOString() };
    db.patients.push(patient);
  }
  Object.assign(patient, {
    label: String(input.patient.label || "मरीज़").slice(0, 30),
    language,
    pehchaan,
    callTo: input.patient.callTo === "helper" ? "helper" : "patient",
    familyPhone: input.patient.familyPhone,
    practiceDone: false,
  });

  for (const old of db.plans) if (old.patientId === patient.id) old.active = false;
  const plan: Plan = {
    id: newId("plan"),
    patientId: patient.id,
    medicines,
    confirmedBy: input.confirmedBy === "family" ? "family" : "medicine_giver",
    confirmedAt: now().toISOString(),
    startDate: local().date,
    active: true,
  };
  db.plans.push(plan);
  // The first call is a practice call: can he find each medicine from its description?
  startCall({ patient, purpose: "practice" });
  save();
  return c.json({ patientId: patient.id, planId: plan.id });
});

/* ---------- calls ---------- */

api.post("/patients/:id/calls", async (c) => {
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { purpose?: "dose" | "practice"; slot?: Slot; channel?: "simulator" | "sarvam_phone" };
  if (body.channel === "sarvam_phone") {
    // The sample patient's number is made up and may belong to a stranger. It is never rung, keys or no keys.
    if (id === SAMPLE_ID)
      return c.json(
        { error: "sample_patient", message: "The sample patient's phone number is made up, so it is never rung. Record a plan at the counter with your own number to try a real call." },
        403,
      );
    // The phone agent is set up for a dose call only. On a practice call it would stop after the
    // first "haan", and our rules would then tell the family he could not find his medicines.
    if (body.purpose === "practice")
      return c.json({ error: "dose_calls_only", message: "A practice call cannot go to a real phone yet. It runs on the on-screen phone." }, 400);
    if (!enabled.sarvamCalls) throw new sarvam.NotConfigured("Sarvam calls");
    // Live, with a counter anyone can use, anyone could make this server ring any number.
    if (!config.demoMode && !config.counterPin)
      return c.json({ error: "counter_pin_needed", message: "Set COUNTER_PIN before real phones are rung in live mode. Without it anyone who opens the page could record a plan for any number." }, 403);
  }
  return c.json(callNow(id, body.purpose ?? "dose", body.slot, body.channel));
});

/** The on-screen phone asks this every second or two: is a call coming in? */
api.get("/patients/:id/incoming", (c) => {
  tick();
  return c.json({ call: openCall(c.req.param("id")) ?? null, clock: clockInfo() });
});

api.post("/calls/:id/answer", (c) => c.json(answer(c.req.param("id"))));

api.post("/calls/:id/heard", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: string | null; confidence?: number };
  return c.json(heard(c.req.param("id"), body.text ?? null, typeof body.confidence === "number" ? body.confidence : undefined));
});

api.post("/calls/:id/hangup", (c) => c.json(hangUp(c.req.param("id"))));

api.get("/calls/:id", (c) => {
  const call = callById(c.req.param("id"));
  return call ? c.json(call) : c.json({ error: "not_found" }, 404);
});

/** Sarvam posts here when a real call ends. Needs PUBLIC_URL; without it the server polls instead. */
api.post("/hooks/sarvam", async (c) => {
  const body = (await c.req.json()) as {
    status?: string;
    webhook_config?: { metadata?: { call_id?: string } | null } | null;
    interaction_transcript?: Array<{ role: string; en_text: string }> | null;
  };
  const callId = body.webhook_config?.metadata?.call_id;
  if (callId)
    completeRealCall(callId, {
      connected: body.status === "connected",
      // this payload carries an English translation, so it is sorted with the English word lists
      english: true,
      turns: (body.interaction_transcript ?? []).map((t) => ({ who: t.role === "user" ? "patient" : "system", text: t.en_text })),
    });
  return c.json({ ok: true });
});

/* ---------- the demo clock ---------- */

api.get("/demo/clock", (c) => c.json(clockInfo()));

api.post("/demo/clock", async (c) => {
  if (!config.demoMode) throw new Error("The clock can only be moved in demo mode");
  const body = (await c.req.json()) as { set?: string; advanceMin?: number };
  if (body.set && /^\d{2}:\d{2}$/.test(body.set)) setClock(body.set);
  else if (typeof body.advanceMin === "number" && body.advanceMin > 0) advanceClock(Math.min(body.advanceMin, 24 * 60));
  else throw new Error('Send { "set": "08:00" } or { "advanceMin": 30 }');
  tick();
  return c.json(clockInfo());
});

api.post("/demo/reset", (c) => {
  // Live, this would wipe every family's plan.
  if (!config.demoMode) throw new Error("Reset is only for demo mode");
  seed();
  delete db.meta.clockMs;
  tick();
  return c.json({ ok: true });
});

/* ---------- speech through Sarvam (optional) ---------- */

const ttsDir = path.join(config.dataDir, "tts");

/*
 * These two routes spend the Sarvam key, and anyone who can open the page can call them. So
 * each caller gets a fair number of requests a minute, a sentence has a longest length and
 * a recording a largest size. A page that is refused falls back to the browser's own speech.
 */
const VOICE_PER_MINUTE = 60;
const MAX_SENTENCE = 600;
const MAX_RECORDING = 2_000_000;
const voiceUse = new Map<string, number[]>();

const voiceAllowed = (c: Context) => within(voiceUse, c, VOICE_PER_MINUTE);
const slowDown = (c: Context) => c.json({ error: "too_many_requests", message: "Too many speech requests. Wait a minute." }, 429);

api.post("/voice/tts", async (c) => {
  const body = (await c.req.json()) as { text?: string; lang?: string };
  const text = String(body.text ?? "").slice(0, MAX_SENTENCE);
  if (!text) throw new Error("No text to speak");
  if (!enabled.sarvamSpeech) throw new sarvam.NotConfigured("Sarvam speech");
  if (!voiceAllowed(c)) return slowDown(c);
  const pack = getPack(body.lang);
  // Sentences repeat all day, so each one is paid for once and then served from disk.
  const key = crypto.createHash("sha1").update([config.speech.ttsModel, sarvam.voiceFor(pack.bcp47), config.speech.ttsPace, pack.bcp47, text].join("|")).digest("hex");
  const file = path.join(ttsDir, `${key}.wav`);
  let audio: Buffer;
  if (fs.existsSync(file)) audio = fs.readFileSync(file);
  else {
    audio = await sarvam.tts(text, pack.bcp47);
    fs.mkdirSync(ttsDir, { recursive: true });
    fs.writeFileSync(file, audio);
  }
  return c.body(new Uint8Array(audio), 200, { "content-type": "audio/wav", "cache-control": "private, max-age=86400" });
});

api.post("/voice/stt", async (c) => {
  if (!enabled.sarvamSpeech) throw new sarvam.NotConfigured("Sarvam speech");
  if (!voiceAllowed(c)) return slowDown(c);
  if (Number(c.req.header("content-length") ?? 0) > MAX_RECORDING) return c.json({ error: "too_large", message: "That recording is too long." }, 413);
  const audio = await c.req.arrayBuffer();
  if (audio.byteLength > MAX_RECORDING) return c.json({ error: "too_large", message: "That recording is too long." }, 413);
  if (audio.byteLength < 200) return c.json({ text: "" });
  const pack = getPack(c.req.query("lang"));
  return c.json(await sarvam.stt(audio, c.req.header("content-type") ?? "audio/webm", pack.bcp47));
});

app.route("/api", api);

/* ---------- the built pages ---------- */

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

/** Serves the built web app from a folder, with index.html for any page address. */
export function serveWeb(dir: string) {
  app.get("*", (c) => {
    const urlPath = decodeURIComponent(new URL(c.req.url).pathname);
    const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
    let file = path.join(dir, safe);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, "index.html");
    if (!fs.existsSync(file)) return c.text("The web app has not been built. Run: npm run build", 503);
    const ext = path.extname(file);
    const immutable = urlPath.startsWith("/assets/");
    return c.body(new Uint8Array(fs.readFileSync(file)), 200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
    });
  });
}
