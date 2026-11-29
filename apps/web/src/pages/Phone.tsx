import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  RULES,
  SLOTS,
  SLOT_TIME,
  getPack,
  slotsOf,
  type AnswerKind,
  type CallRecord,
  type ClockView,
  type Pack,
  type PatientView,
  type Slot,
  type Spoken,
} from "@dawa/core";
import { ApiError, api } from "../api";
import { Button, Chip, Icon, Said, Shell, useConfig, useDialog, useLanguage } from "../components/ui";
import { problemText, type Words } from "../words";
import { engines, listen, ringtone, speak, stopSpeaking } from "../voice/speech";

/*
 * The patient's phone, on screen. It rings when the server starts a call, and then only
 * carries the call: every sentence and every decision comes from the server, which runs the
 * same call flow a real phone call does.
 *
 * Three things this page must get right:
 *   - It never listens while it speaks, or it would hear its own "Dawa le li?".
 *   - A microphone that is missing or blocked is not the patient staying silent.
 *   - Everything spoken is also shown, so the page works with the sound off.
 *
 * A first visitor is led through it one step at a time: make it medicine time, pick up the
 * phone, answer for the patient, then see what the family sees. Each step shows the one
 * thing to do next. Everything else the page can do (the whole demo clock, calls of every
 * kind, the real phone, the reset) is behind "All controls", and the browser remembers
 * whether that is open.
 */

const SAMPLE = "sample";

/** How long the microphone stays open for one answer. */
const LISTEN_MS = RULES.listenSeconds * 1000 + 500;
/** An empty answer that comes back sooner than this means the microphone never opened. */
const MIC_FAILED_MS = 1200;
/** Without a microphone, how long to wait for a tap or typed answer before it counts as silence. */
const TAP_WAIT_MS = 20_000;
/**
 * A breath between the call's last word and opening the microphone. The loudspeaker is still
 * sounding for a moment, and "ली", the end of "दवा ले ली?", is a word we count as yes.
 */
const SETTLE_MS = 350;
const POLL_MS = 1200;
const REAL_POLL_MS = 3000;
/**
 * How long the page waits for a real call's result before it offers a way out. Sarvam's
 * record of a call comes a minute or so after the call ends. Stopping before then closes the
 * call as "no clear answer" and throws away what was really said.
 */
const GIVE_UP_AFTER_S = 180;

/** Where the browser keeps whether every control is laid out. */
const ALL_CONTROLS = "dawa.phone.controls";

type Stage =
  | "idle" // waiting for a call
  | "ringing" // a call is ringing on this screen
  | "busy" // a short wait for the server
  | "speaking" // the call is talking
  | "listening" // the microphone is open
  | "tapping" // no microphone, or he is typing: waiting for a tap or typed answer
  | "ending" // this side has ended the call; waiting for the server to say how it was recorded
  | "elsewhere" // an on-screen call is going on that this page is not running
  | "real"; // a real phone is being called

/** The answers that can be given by a tap. */
const TAPS = ["yes", "later", "repeat", "unwell"] as const;

interface Reply {
  /** What he said. null is silence. */
  text: string | null;
  confidence?: number;
  /** Set when the answer was tapped: the words sent are the patient's, the button is in the app's language. */
  tapped?: (typeof TAPS)[number];
}
const SILENCE: Reply = { text: null };

type Entry = { id: number; who: "call"; text: string; gloss?: string } | { id: number; who: "patient"; text: string | null; kind?: AnswerKind; tapped?: Reply["tapped"] };

interface Result {
  tone: "ok" | "warn" | "danger" | "plain";
  text: string;
}

/**
 * How a call ended, kept as what happened, not as words: the words are written when the page
 * is drawn, so they follow the language switch even after the call is over.
 */
type Ending = { call: CallRecord; gaveUp: boolean } | "stopped_waiting";

const TONE: Record<Result["tone"], string> = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-amber-soft text-amber",
  danger: "bg-danger-soft text-danger",
  plain: "border border-line bg-white text-ink",
};

/** How a call ended, in plain words. `gaveUp`: the dose is now marked missed and the family was told. */
function describe(ending: Ending, t: Words): Result {
  const w = t.phone;
  if (ending === "stopped_waiting") return { tone: "plain", text: w.stopped };
  const { call, gaveUp } = ending;
  const practice = call.purpose === "practice";
  switch (call.outcome) {
    case "said_yes":
      return { tone: "ok", text: w.saidYes };
    case "later":
      return gaveUp ? { tone: "danger", text: `${w.saidLater} ${w.missed}` } : { tone: "warn", text: `${w.saidLater} ${w.callingAgain(RULES.laterRetryMin)}` };
    case "unwell":
      return { tone: "danger", text: w.saidUnwell };
    case "unclear":
      if (practice) return { tone: "warn", text: w.practiceCut };
      return gaveUp ? { tone: "danger", text: `${w.noClear} ${w.missed}` } : { tone: "warn", text: `${w.noClear} ${w.tryingAgain(RULES.unclearRetryMin)}` };
    case "no_answer": {
      const what = call.channel === "sarvam_phone" ? w.realNotPicked : w.notPicked;
      if (practice) return { tone: "warn", text: `${what} ${w.practiceAgain}` };
      return gaveUp ? { tone: "danger", text: `${what} ${w.missed}` } : { tone: "warn", text: `${what} ${w.tryingAgain(RULES.unclearRetryMin)}` };
    }
    case "practice_ok":
      return { tone: "ok", text: w.foundAll };
    case "practice_failed":
      return { tone: "danger", text: w.notFound };
    default:
      return { tone: "plain", text: w.callEnded };
  }
}

/** "14:00" as minutes since midnight. */
const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const dayFace = (date: string, locale: string) => new Date(`${date}T00:00:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });

/** Waits, or stops waiting the moment the call is cut. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Long enough to read a caption when there is no voice to speak it. */
const readingMs = (text: string) => Math.min(4000, 900 + text.length * 45);

/** What the browser says about the microphone, when it can say. */
async function micPermission(): Promise<PermissionState | "unknown"> {
  try {
    return (await navigator.permissions.query({ name: "microphone" as PermissionName })).state;
  } catch {
    return "unknown";
  }
}

/**
 * Listens once. "no_mic" means the microphone could not be opened, which is not the same as
 * the patient staying silent: the caller must then wait for a tap instead.
 */
async function listenOnce(pack: Pack, signal: AbortSignal): Promise<Reply | "no_mic"> {
  if (engines().listen === "none") return "no_mic";
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await micPermission();
    if (before === "denied") return "no_mic";
    const started = performance.now();
    const heard = await listen(pack.code, pack.bcp47, LISTEN_MS, signal);
    if (heard) return { text: heard.text, confidence: heard.confidence };
    if (signal.aborted) return SILENCE;
    const after = await micPermission();
    // The browser was still asking whether this page may listen. The microphone has only just
    // opened, so nothing he said was heard yet: listen properly now.
    if (before === "prompt" && after === "granted") continue;
    const opened = before !== "prompt" && after !== "denied" && performance.now() - started > MIC_FAILED_MS;
    return opened ? SILENCE : "no_mic";
  }
  return SILENCE;
}

/** What was said on a call this page did not carry itself: a real call, or one answered in another window. */
const replay = (call: CallRecord): Entry[] =>
  call.turns.map((turn, i) => (turn.who === "system" ? { id: -1 - i, who: "call", text: turn.text, gloss: turn.gloss } : { id: -1 - i, who: "patient", text: turn.text, kind: turn.kind }));

export function Phone() {
  const { id = SAMPLE } = useParams();
  // Another patient is another phone: start clean.
  return <PatientPhone key={id} id={id} />;
}

function PatientPhone({ id }: { id: string }) {
  const { config } = useConfig();
  const navigate = useNavigate();
  const dialog = useDialog();
  // The call is spoken in the patient's language. What this screen shows is in the app's language.
  const { lang, pack: appPack, shown, labelOf, nameOf, t } = useLanguage();
  const w = t.phone;
  const clockFace = t.clock;

  const [view, setView] = useState<PatientView | null>(null);
  const [gone, setGone] = useState(false);
  const [clock, setClock] = useState<ClockView | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [call, setCall] = useState<CallRecord | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [result, setResult] = useState<Ending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noMic, setNoMic] = useState(false);
  const [typed, setTyped] = useState("");
  const [realPhone, setRealPhone] = useState(false);
  /** Every control at once, for someone who knows the page. A first visitor gets one step at a time. */
  const [allControls, setAllControls] = useState(() => {
    try {
      return localStorage.getItem(ALL_CONTROLS) === "1";
    } catch {
      return false;
    }
  });
  const controlsId = useId();
  /** Bumped to ask the server again at once, instead of at the next tick. */
  const [nudge, setNudge] = useState(0);

  /** The call this page is carrying. One at a time, and never started twice. */
  const session = useRef<{ callId: string; abort: AbortController } | null>(null);
  /** While the call waits for an answer: how a tap or typed words reach it. */
  const answer = useRef<{ give: (reply: Reply) => void; hold: () => void } | null>(null);
  const nextId = useRef(1);
  const phoneBox = useRef<HTMLElement>(null);
  /** What a small screen must keep in view: the answers during a call, then how it ended. */
  const spot = useRef<HTMLDivElement>(null);

  const pack = getPack(view?.patient.language);
  const onCall = stage === "busy" || stage === "speaking" || stage === "listening" || stage === "tapping";
  const canAnswer = stage === "listening" || stage === "tapping";
  /** This page is running the call, so it does not ask the server what is going on. */
  const carrying = onCall || stage === "ending";
  const locked = carrying || stage === "real";
  const sample = id === SAMPLE;

  const fail = (err: unknown) => setNotice(problemText(t, err, w.wentWrong));

  /* ---------- the patient ---------- */

  useEffect(() => {
    let stale = false;
    api
      .patient(id)
      .then((fresh) => {
        if (stale) return;
        setView(fresh);
        setClock(fresh.clock);
      })
      .catch((err) => {
        if (!stale && err instanceof ApiError && err.status === 404) setGone(true);
      });
    return () => {
      stale = true;
    };
  }, [id]);

  /* ---------- watching for calls ---------- */

  /** A call the server says is open: ring for it, or show that it is going on. */
  function watch(open: CallRecord) {
    if (open.id !== call?.id) {
      setEntries([]);
      setResult(null);
      setNotice(null);
    }
    setCall(open);
    setStage(open.channel === "sarvam_phone" ? "real" : open.status === "ringing" ? "ringing" : "elsewhere");
  }

  /** A call is over: say how it ended, and go back to waiting. */
  function showEnded(ended: CallRecord, fresh: PatientView | null, carriedHere: boolean) {
    const dose = fresh?.today.doses.find((d) => d.id === ended.doseId);
    setCall(ended);
    if (!carriedHere) setEntries(replay(ended));
    setResult({ call: ended, gaveUp: dose?.status === "missed" });
    setStage("idle");
  }

  useEffect(() => {
    if (carrying || gone) return; // on a call, the call itself drives the page
    let stopped = false;
    let timer = 0;
    const ask = async () => {
      try {
        if (stage === "real" && call) {
          // A real phone is ringing somewhere else. Ask until the server has the result.
          const fresh = await api.patient(id);
          if (stopped) return;
          setView(fresh);
          setClock(fresh.clock);
          const record = fresh.calls.find((c) => c.id === call.id);
          if (!record || record.status === "ended") showEnded(record ?? call, fresh, false);
          else setCall(record);
        } else {
          const { call: open, clock: now } = await api.incoming(id);
          if (stopped) return;
          setClock(now);
          if (open) watch(open);
          else if (stage !== "idle") {
            // It rang out, or was ended from another window.
            const fresh = await api.patient(id);
            if (stopped) return;
            setView(fresh);
            const record = fresh.calls.find((c) => c.id === call?.id);
            if (record) showEnded(record, fresh, false);
            else setStage("idle");
          }
        }
      } catch {
        // the server is away for a moment: keep asking
      }
      if (!stopped) timer = window.setTimeout(ask, stage === "real" ? REAL_POLL_MS : POLL_MS);
    };
    void ask();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [id, carrying, gone, stage, call?.id, nudge]);

  // The ring. Browsers play no sound before the first tap on a page, so a call that is already
  // ringing when the page opens rings silently, and still shakes.
  useEffect(() => {
    if (stage !== "ringing") return;
    phoneBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return ringtone();
  }, [stage, call?.id]);

  // On a small screen, follow the call down the page. (This needs a real box to aim at:
  // Chrome will not scroll to an empty one.)
  useEffect(() => {
    spot.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [stage, entries.length, result]);

  // Leaving the page drops the line: stop talking, and tell the server, so the call is not left open.
  useEffect(
    () => () => {
      const live = session.current;
      if (!live) return;
      session.current = null;
      live.abort.abort();
      stopSpeaking();
      void api.hangUp(live.callId).catch(() => {});
    },
    [],
  );

  /* ---------- carrying a call ---------- */

  /** Says each line in turn, and shows it. Resolves when the last one has been said. */
  async function sayAll(lines: Spoken[], signal: AbortSignal) {
    for (const line of lines) {
      if (signal.aborted) return;
      const entry: Entry = { id: nextId.current++, who: "call", text: line.text, gloss: line.gloss };
      setEntries((list) => [...list, entry]);
      setStage("speaking");
      const began = performance.now();
      // through a phone line, so the phone on the screen sounds like a real call
      await speak(line.text, pack.code, pack.bcp47, signal, { phoneLine: true });
      // No voice in this browser: leave the words up long enough to read.
      if (performance.now() - began < 400) await pause(readingMs(line.text), signal);
    }
  }

  /** Waits for his answer: his voice, a tap, typed words, or silence. */
  async function hear(signal: AbortSignal): Promise<Reply> {
    const mic = new AbortController(); // closes the microphone the moment an answer is tapped
    let typing = false;
    const given = new Promise<Reply>((resolve) => {
      answer.current = {
        give: (reply) => {
          mic.abort();
          resolve(reply);
        },
        hold: () => {
          typing = true;
          mic.abort();
        },
      };
    });
    const cut = () => mic.abort();
    signal.addEventListener("abort", cut, { once: true });
    try {
      await pause(SETTLE_MS, signal);
      if (signal.aborted) return SILENCE;
      setStage("listening");
      const first = await Promise.race([given.then((reply) => ({ reply })), listenOnce(pack, mic.signal).then((heard) => ({ heard }))]);
      if ("reply" in first) return first.reply;
      if (first.heard !== "no_mic" && !typing) return first.heard;
      if (signal.aborted) return SILENCE;
      // No microphone, or he has begun to type. Wait for a tap or typed words, but not for ever.
      setNoMic(first.heard === "no_mic" && !typing);
      setStage("tapping");
      return await Promise.race([given, pause(TAP_WAIT_MS, signal).then(() => SILENCE)]);
    } finally {
      answer.current = null;
      signal.removeEventListener("abort", cut);
      mic.abort();
    }
  }

  /** After a call: fetch what it changed, and say how it ended. */
  async function wrapUp(ended: CallRecord, carriedHere = true) {
    const fresh = await api.patient(id).catch(() => null);
    if (fresh) {
      setView(fresh);
      setClock(fresh.clock);
    }
    showEnded(ended, fresh, carriedHere);
  }

  /** The Answer button. This tap is also what lets the browser play sound. */
  async function pickUp() {
    if (stage !== "ringing" || !call || !view || session.current) return;
    const abort = new AbortController();
    const { signal } = abort;
    const callId = call.id;
    session.current = { callId, abort };
    setStage("busy");
    setEntries([]);
    setResult(null);
    setNotice(null);
    setNoMic(false);
    setTyped("");
    try {
      let step = await api.answer(callId);
      for (;;) {
        if (signal.aborted) return;
        setCall(step.call);
        await sayAll(step.say, signal);
        if (signal.aborted) return;
        if (step.ended || !step.listen) break;
        const reply = await hear(signal);
        if (signal.aborted) return;
        const said: Entry = { id: nextId.current++, who: "patient", text: reply.text, tapped: reply.tapped };
        setEntries((list) => [...list, said]);
        setStage("busy");
        step = await api.heard(callId, reply.text, reply.confidence);
        const kind = step.heardKind;
        if (kind) setEntries((list) => list.map((e) => (e.id === said.id && e.who === "patient" ? { ...e, kind } : e)));
      }
      await wrapUp(step.call);
    } catch (err) {
      if (signal.aborted) return;
      setNotice(w.cutOff(err instanceof Error ? problemText(t, err, "") : ""));
      setStage("idle");
    } finally {
      if (session.current?.abort === abort) session.current = null;
    }
  }

  /** Ends a call from this side, then shows how the server recorded it. */
  async function end(callId: string, carriedHere = true) {
    setStage("ending");
    try {
      await wrapUp(await api.hangUp(callId), carriedHere);
    } catch (err) {
      fail(err);
      setStage("idle");
    }
  }

  /** Stops carrying the call on this page: no more speaking, no more listening. */
  function drop() {
    const live = session.current;
    if (!live) return null;
    session.current = null;
    live.abort.abort();
    stopSpeaking();
    return live.callId;
  }

  const decline = () => (stage === "ringing" && call ? void end(call.id) : undefined);
  const hangUp = () => {
    const callId = drop();
    if (callId) void end(callId);
  };

  /**
   * Stops waiting for a real call, for when its result never comes back. The phone call itself
   * goes on, but the server has let go of it too, so what is said on it is no longer recorded.
   */
  async function stopWaiting() {
    if (!call) return;
    setStage("ending");
    try {
      const ended = await api.hangUp(call.id);
      setCall(ended);
      setResult("stopped_waiting");
    } catch (err) {
      fail(err);
    }
    setStage("idle");
  }

  const give = (reply: Reply) => answer.current?.give(reply);

  function sendTyped(e: FormEvent) {
    e.preventDefault();
    const text = typed.trim();
    if (!text || !answer.current) return;
    setTyped("");
    give({ text });
  }

  /* ---------- the controls ---------- */

  async function callNow(purpose: "dose" | "practice", slot?: Slot) {
    setNotice(null);
    // Only a dose call can go to a real phone, and never the sample patient's made-up number.
    const real = realPhone && purpose === "dose" && !sample;
    try {
      watch(await api.callNow(id, purpose, slot, real ? "sarvam_phone" : "simulator"));
    } catch (err) {
      fail(err);
    }
  }

  async function moveClock(move: () => Promise<ClockView>) {
    setNotice(null);
    try {
      setClock(await move());
      setNudge((n) => n + 1);
    } catch (err) {
      fail(err);
    }
  }

  async function reset() {
    setNotice(null);
    try {
      // Reset wipes every plan, not only the sample one. Ask first when there is one to lose.
      const recorded = (await api.patients()).filter((p) => p.id !== SAMPLE).length;
      if (recorded) {
        const sure = await dialog.confirm({ title: w.resetTitle, body: w.resetBody(recorded), confirm: w.resetDemo, danger: true });
        if (!sure) return;
      }
      drop();
      await api.reset();
      if (!sample) return void navigate(`/phone/${SAMPLE}`);
      const fresh = await api.patient(id);
      setView(fresh);
      setClock(fresh.clock);
      setCall(null);
      setEntries([]);
      setResult(null);
      setNoMic(false);
      setStage("idle");
      setNudge((n) => n + 1);
    } catch (err) {
      fail(err);
    }
  }

  function showAllControls(on: boolean) {
    setAllControls(on);
    try {
      localStorage.setItem(ALL_CONTROLS, on ? "1" : "0");
    } catch {
      // the browser keeps nothing: the choice lasts until the page is left
    }
  }

  /** Puts away the call that was just shown, so that the page offers the first step again. */
  function another() {
    setEntries([]);
    setResult(null);
    setNotice(null);
  }

  /* ---------- what is on screen ---------- */

  if (gone)
    return (
      <Shell>
        <div className="rounded-card border border-line bg-white p-8 text-center">
          <h1 className="text-[1.4rem] font-[720]">{w.goneTitle}</h1>
          <p className="mt-2 text-muted">{w.goneBody}</p>
          <Link to={`/phone/${SAMPLE}`} className="mt-5 inline-flex min-h-12 items-center rounded-full bg-teal px-5 font-[640] text-white hover:bg-teal-deep">
            {w.openSample}
          </Link>
        </div>
      </Shell>
    );

  const slots = view?.plan ? slotsOf(view.plan) : [];
  const phoneEnd = view?.patient.phone.slice(-4) ?? "";
  /** A sentence of the call, in the app's language. */
  const line = (said: { text: string; gloss?: string }) => shown(said.text, said.gloss, view?.patient.label);
  /** The words on screen are a translation of what is spoken. */
  const translated = Boolean(view) && lang === "en" && pack.code !== "en";
  const lastLine = entries.reduce<number | undefined>((last, e) => (e.who === "call" ? e.id : last), undefined);
  const time = clock ? clockFace(clock.hhmm) : "--:--";
  const status =
    stage === "ringing" ? w.status.calling : onCall || stage === "elsewhere" ? w.status.onCall : stage === "real" ? w.status.real : result || stage === "ending" ? w.status.ended : w.status.none;
  const hint = stage === "listening" ? w.hintListening : stage === "tapping" ? (noMic ? w.hintNoMic : w.hintTyping) : w.hintSpeaking;
  /** How the last call ended, in the app's language. */
  const ended = result ? describe(result, t) : null;

  /** Nothing is going on and nothing is left to read: the visitor has to start something. */
  const fresh = stage === "idle" && !entries.length && !result;
  /** The first step is offered as one thing to do, unless every control is laid out: then they are the way to start. */
  const firstStep = fresh && !allControls;
  /** A call is over, and how it ended is on the screen. */
  const finished = stage === "idle" && Boolean(result);
  /** Which of the three steps the page is at. */
  const at = fresh ? 0 : stage === "ringing" || stage === "real" || stage === "elsewhere" ? 1 : 2;
  const who = view ? labelOf(view.patient.label) : w.thePatient;
  const demo = Boolean(config?.demoMode);

  /**
   * What can be started from here, the likeliest first. In the demo the clock is moved to a moment at which the
   * phone rings: a call that is waiting to be made again, then the plan's medicine times, today's or tomorrow's.
   * Live, the clock is the real one, so a call is simply made now.
   */
  const starts: Array<{ key: string; label: string; run: () => void }> = [];
  const practiceFirst = Boolean(view?.plan) && !view?.patient.practiceDone;
  /** In the demo: how many minutes until a call that was put off, or went unanswered, is made again. */
  let again = 0;
  if (view?.plan && practiceFirst) starts.push({ key: "practice", label: w.practiceCall, run: () => void callNow("practice") });
  if (view?.plan && demo && clock) {
    again =
      view.today.doses
        .filter((dose) => dose.nextCallAt && (dose.status === "pending" || dose.status === "later"))
        .map((dose) => Math.ceil((Date.parse(dose.nextCallAt ?? "") - Date.parse(clock.iso)) / 60_000))
        .filter((wait) => wait > 0)
        .sort((a, b) => a - b)[0] ?? 0;
    if (again) starts.push({ key: "again", label: w.plusMinutes(again), run: () => void moveClock(() => api.advanceClock(again)) });
    const now = minutesOf(clock.hhmm);
    const times = slots
      .map((slot) => {
        // Today's call for this time is still to come only if its time has not passed and it has not been settled.
        const open = (view.today.doses.find((dose) => dose.slot === slot)?.status ?? "pending") === "pending";
        const today = minutesOf(SLOT_TIME[slot]) - now;
        const tomorrow = today < 0 || !open;
        return { slot, tomorrow, wait: tomorrow ? today + 24 * 60 : today };
      })
      .filter((time) => time.wait > 0)
      .sort((a, b) => a.wait - b.wait);
    for (const time of times) {
      const face = clockFace(SLOT_TIME[time.slot]);
      starts.push({ key: time.slot, label: time.tomorrow ? w.tomorrow(face) : face, run: () => void moveClock(() => api.advanceClock(time.wait)) });
    }
  } else if (view?.plan && config) {
    for (const slot of slots) starts.push({ key: slot, label: t.slot[slot], run: () => void callNow("dose", slot) });
  }
  const startTitle = practiceFirst ? w.startPractice : demo ? w.startDemo : w.startLive;
  const startLead = !view ? "" : !view.plan ? w.leadNoPlan : practiceFirst ? w.leadPractice(who) : !demo ? w.leadLive : again ? w.leadAgain(again) : w.leadDemo(time, who);

  return (
    <Shell>
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <p className="text-[0.82rem] font-[680] tracking-[0.08em] text-teal uppercase">{w.eyebrow}</p>
          <h1 className="mt-1.5 text-[clamp(1.7rem,1.35rem+1.5vw,2.3rem)] leading-[1.08] font-[770] tracking-[-0.03em]">{w.title}</h1>
        </div>
        {view ? (
          <p className="text-[0.95rem] text-muted">
            <span className="native font-[660] text-ink">{labelOf(view.patient.label)}</span> · <span className="native">{nameOf(pack.code)}</span> · {w.ending(phoneEnd)}
            {view.patient.callTo === "helper" ? w.helperPicksUp : ""} ·{" "}
            <Link to={`/family/${id}`} className="font-[640] whitespace-nowrap text-teal-deep underline-offset-4 hover:underline">
              {w.familyView}
            </Link>
          </p>
        ) : null}
      </header>

      {/*
        The two ways the page can be laid out, both named, and the one in use is the dark one: step by step,
        which shows where the visitor is, or all controls, which says what it lays out.
      */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        {allControls ? (
          <p className="flex min-h-9 items-center gap-2 text-[0.92rem] font-[600] text-ink/75">
            <Icon name="clock" size={17} className="shrink-0 text-teal" /> {demo ? w.allNoteDemo : w.allNoteLive}
          </p>
        ) : (
          <ol className="flex items-center gap-1.5 text-[0.84rem] font-[640]" aria-label={t.counter.progress}>
            {w.steps.map((name, i) => {
              const done = finished || i < at;
              const here = !finished && i === at;
              return (
                <li key={name} aria-current={here ? "step" : undefined} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${here ? "bg-ink text-white" : done ? "bg-teal-soft text-teal-deep" : "bg-ink/6 text-muted"}`}>
                  {done ? <Icon name="check" size={14} /> : <span className="tabular-nums">{i + 1}</span>}
                  <span className={here ? "" : "max-sm:sr-only"}>{name}</span>
                </li>
              );
            })}
          </ol>
        )}
        <div role="group" aria-label={w.viewLabel} className="inline-flex shrink-0 rounded-full border border-ink/15 bg-white p-1">
          {[false, true].map((all) => (
            <button
              key={String(all)}
              type="button"
              aria-pressed={allControls === all}
              aria-controls={all ? controlsId : undefined}
              onClick={() => showAllControls(all)}
              className={`min-h-9 rounded-full px-3.5 text-[0.88rem] font-[640] transition-colors ${allControls === all ? "bg-ink text-white" : "text-ink/70 hover:text-ink"}`}
            >
              {all ? w.allControls : w.stepByStep}
            </button>
          ))}
        </div>
      </div>

      {/* On a wide screen the phone and the controls stay put while a long call scrolls between them. */}
      <div className={`mt-5 grid gap-x-8 gap-y-7 lg:grid-cols-[18rem_minmax(0,1fr)] ${allControls ? "xl:grid-cols-[18rem_minmax(0,1fr)_19rem]" : ""}`}>
        <section ref={phoneBox} aria-label={w.phoneLabel} className="flex scroll-mt-4 flex-col sm:scroll-mt-24 items-center gap-4 lg:sticky lg:top-[5.5rem] lg:self-start">
          <Handset
            time={time}
            status={status}
            ringing={stage === "ringing"}
            lit={stage === "ringing" || onCall}
            onGreen={stage === "ringing" ? pickUp : undefined}
            onRed={stage === "ringing" ? decline : onCall ? hangUp : undefined}
          />
          <div className="flex min-h-12 flex-wrap justify-center gap-2">
            {stage === "ringing" ? (
              <>
                <Button onClick={pickUp}>
                  <Icon name="call" size={19} /> {w.answer}
                </Button>
                <Button look="outline" onClick={decline}>
                  {w.dontAnswer}
                </Button>
              </>
            ) : onCall ? (
              <Button look="danger" onClick={hangUp}>
                {w.hangUp}
              </Button>
            ) : null}
          </div>
        </section>

        {/* On a small screen the first step comes above the phone: it is the one thing to do. */}
        <section aria-label={w.callLabel} className={`min-w-0 ${firstStep ? "max-lg:order-first" : ""}`}>
          {firstStep ? (
            <div className="rounded-card border border-line bg-white p-5 sm:p-6">
              <p className="text-[0.8rem] font-[680] tracking-[0.08em] text-teal uppercase">{w.stepOne}</p>
              <h2 className="mt-1 text-[1.35rem] leading-tight font-[740] tracking-[-0.02em]">{startTitle}</h2>
              <p className="mt-1.5 max-w-[34rem] text-[0.98rem] leading-relaxed text-muted">{startLead}</p>
              {starts.length ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {starts.map((start, i) => (
                    <Button key={start.key} look={i === 0 ? "primary" : "outline"} disabled={locked} onClick={start.run}>
                      {start.label}
                    </Button>
                  ))}
                </div>
              ) : view && !view.plan ? (
                <Link to="/counter" className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full bg-teal px-5 font-[640] text-white hover:bg-teal-deep">
                  {w.recordPlan} <Icon name="arrow" size={18} />
                </Link>
              ) : null}
            </div>
          ) : (
            <>
              <h2 className="text-[0.8rem] font-[680] tracking-[0.08em] text-muted uppercase">{w.whatSays}</h2>
              {translated ? <p className="mt-1 text-[0.86rem] text-muted">{w.shownInEnglish(<span className="native">{pack.nativeName}</span>)}</p> : null}
            </>
          )}
          <div className="mt-3 grid grid-cols-1 gap-3">
            {stage === "ringing" && call ? (
              <div className="animate-rise rounded-card bg-teal px-5 py-5 text-white">
                <p className="text-[clamp(1.3rem,1.05rem+1.1vw,1.75rem)] leading-tight font-[720]">{w.calling}</p>
                <p className="mt-1.5 text-white/80">
                  {call.purpose === "practice" ? w.ringPractice : call.slot ? w.ringSlot(t.slotInLine[call.slot]) : w.ringDose} {w.pressAnswer}
                </p>
              </div>
            ) : null}

            {stage === "real" ? <RealCallWait key={call?.id} placing={call?.status === "ringing"} phoneEnd={phoneEnd} onGiveUp={stopWaiting} /> : null}

            {stage === "elsewhere" && call ? (
              <div className="rounded-card border border-line bg-white px-5 py-5">
                <p className="font-[680]">{w.elsewhere}</p>
                <p className="mt-1 text-[0.95rem] text-muted">{w.elsewhereBody}</p>
                <Button look="outline" onClick={() => void end(call.id, false)} className="mt-4">
                  {w.endThat}
                </Button>
              </div>
            ) : null}

            {entries.map((e) =>
              e.who === "patient" ? (
                <p key={e.id} className="animate-rise ml-auto w-fit max-w-full rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[0.93rem] text-white">
                  <span className="text-white/65">{e.tapped ? w.tapped : w.heard}</span> <span className="native font-[650]">{e.tapped ? appPack.chips[e.tapped] : (e.text ?? w.silence)}</span>
                  {e.kind ? (
                    <>
                      {" "}
                      <span className="text-white/65">{w.sortedAs}</span> <span className="font-[720]">{w.kinds[e.kind]}</span>
                    </>
                  ) : null}
                </p>
              ) : e.id === lastLine ? (
                <Said key={e.id} text={line(e)} big tone="teal" />
              ) : (
                <p key={e.id} className="native border-l-2 border-line py-0.5 pl-3.5 text-[1rem] font-[560] opacity-65">
                  {line(e)}
                </p>
              ),
            )}

            {onCall ? (
              <div ref={spot} className="scroll-mb-6 rounded-card border border-line bg-white p-4">
                <div className="flex items-center gap-2.5">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${stage === "listening" ? "animate-listen bg-teal text-white" : "bg-paper text-muted"}`}>
                    <Icon name="mic" size={17} />
                  </span>
                  <p className="min-w-0 flex-1 text-[0.95rem] font-[640]">{hint}</p>
                  {/* On a small screen the phone has scrolled out of view by now, so its red key is offered here too. */}
                  <button
                    type="button"
                    onClick={hangUp}
                    className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-danger-soft px-3.5 text-[0.88rem] font-[660] text-danger transition-colors hover:bg-danger hover:text-white lg:hidden"
                  >
                    {w.hangUp}
                  </button>
                </div>
                {canAnswer ? <Countdown key={stage} ms={stage === "listening" ? LISTEN_MS : TAP_WAIT_MS} /> : <span className="mt-3 block h-1" />}
                <fieldset disabled={!canAnswer} className="mt-3 min-w-0 disabled:opacity-45">
                  <legend className="sr-only">{w.answerFor}</legend>
                  <div className="flex flex-wrap gap-2">
                    {TAPS.map((kind) => (
                      <Chip key={kind} onClick={() => give({ text: pack.chips[kind], tapped: kind })}>
                        <span className="native">{appPack.chips[kind]}</span>
                      </Chip>
                    ))}
                    <Chip onClick={() => give(SILENCE)} className="border-dashed">
                      {w.staySilent}
                    </Chip>
                  </div>
                  <form onSubmit={sendTyped} className="mt-3 flex gap-2">
                    <input
                      value={typed}
                      onChange={(e) => {
                        // Typing takes longer than the microphone waits: stop the clock on him.
                        if (stage === "listening") answer.current?.hold();
                        setTyped(e.target.value);
                      }}
                      aria-label={w.typeLabel}
                      placeholder={w.typePlaceholder}
                      autoComplete="off"
                      className="native min-h-12 min-w-0 flex-1 rounded-full border border-ink/15 bg-white px-4 text-[0.95rem] placeholder:text-muted/70"
                    />
                    <Button type="submit" look="outline" className="shrink-0">
                      <Icon name="send" size={17} /> {t.send}
                    </Button>
                  </form>
                </fieldset>
              </div>
            ) : null}

            {notice ? (
              <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[0.93rem] text-danger">
                {notice}
              </p>
            ) : null}

            {ended ? (
              <div ref={spot} role="status" className={`animate-rise flex scroll-mb-6 items-start gap-3 rounded-card px-5 py-4 ${TONE[ended.tone]}`}>
                <Icon name={ended.tone === "ok" ? "check" : ended.tone === "plain" ? "phone" : "alert"} size={22} className="mt-0.5 shrink-0" />
                <p className="text-[1.05rem] font-[650]">{ended.text}</p>
              </div>
            ) : null}

            {fresh && allControls ? (
              <div className="rounded-card border border-dashed border-ink/20 px-5 py-6 text-muted">
                <p className="font-[660] text-ink">{w.noCall}</p>
                <p className="mt-1 text-[0.95rem]">{demo ? w.noCallDemo : w.noCallLive}</p>
              </div>
            ) : null}

            {finished ? (
              <div className="animate-rise rounded-card border border-line bg-white p-5">
                <h2 className="text-[1.05rem] font-[700]">{w.whatNext}</h2>
                <p className="mt-1 text-[0.95rem] text-muted">{w.whatNextBody}</p>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <Link to={`/family/${id}`} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-teal px-5 font-[640] text-white transition-colors hover:bg-teal-deep">
                    {w.seeFamily} <Icon name="arrow" size={18} />
                  </Link>
                  <Button look="outline" onClick={another}>
                    {w.another}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <aside id={controlsId} hidden={!allControls} aria-label={w.allControls} className="grid content-start gap-4 sm:grid-cols-2 lg:col-span-2 xl:sticky xl:top-[5.5rem] xl:col-span-1 xl:grid-cols-1 xl:self-start">
          {config?.demoMode ? (
            <div className="rounded-card border border-line bg-white p-5">
              <h2 className="flex items-center gap-2 text-[1rem] font-[700]">
                <Icon name="clock" size={18} className="text-teal" /> {w.demoClock}
              </h2>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5">
                <span className="text-[2rem] leading-none font-[760] tracking-[-0.03em]">{time}</span>
                <span className="text-[0.9rem] text-muted">{clock ? dayFace(clock.date, t.locale) : ""}</span>
              </p>
              <p className="mt-2 text-[0.88rem] leading-snug text-muted">
                {w.clockStill}
                {slots.length ? w.callsGoOut(t.list(slots.map((s) => clockFace(SLOT_TIME[s])))) : ""}
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {SLOTS.map((slot) => (
                  <Button key={slot} look="outline" disabled={locked} onClick={() => void moveClock(() => api.setClock(SLOT_TIME[slot]))}>
                    {clockFace(SLOT_TIME[slot])}
                  </Button>
                ))}
                <Button look="outline" disabled={locked} onClick={() => void moveClock(() => api.advanceClock(30))}>
                  {w.plusMinutes(30)}
                </Button>
              </div>
            </div>
          ) : null}

          <div className="rounded-card border border-line bg-white p-5">
            <h2 className="flex items-center gap-2 text-[1rem] font-[700]">
              <Icon name="call" size={18} className="text-teal" /> {w.callNow}
            </h2>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {slots.map((slot) => (
                <Button key={slot} look="outline" disabled={locked} onClick={() => void callNow("dose", slot)}>
                  {t.slot[slot]}
                </Button>
              ))}
              <Button look={view && !view.patient.practiceDone ? "primary" : "outline"} disabled={locked || !view?.plan} onClick={() => void callNow("practice")}>
                {w.practiceCall}
              </Button>
            </div>

            {config?.calls.sarvam ? (
              <div className="mt-4 border-t border-line pt-4">
                <label className={`flex items-center gap-3 font-[640] ${sample ? "opacity-55" : "cursor-pointer"}`}>
                  <input type="checkbox" role="switch" className="peer sr-only" checked={realPhone && !sample} disabled={sample || locked} onChange={(e) => setRealPhone(e.target.checked)} />
                  <span className="relative h-7 w-12 shrink-0 rounded-full bg-ink/20 transition-colors peer-checked:bg-teal peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal/55 after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
                  {w.ringReal}
                </label>
                <p className="mt-2 text-[0.86rem] leading-snug text-muted">
                  {sample ? w.sampleNever : realPhone ? w.realOn(phoneEnd) : w.realOff}
                </p>
              </div>
            ) : config ? (
              <p className="mt-4 border-t border-line pt-3 text-[0.86rem] text-muted">{w.realKeyNotSet}</p>
            ) : null}

            {config?.demoMode ? (
              <div className="mt-3 border-t border-line pt-2">
                <Button look="ghost" onClick={() => void reset()} className="-ml-3">
                  <Icon name="refresh" size={17} /> {w.resetDemo}
                </Button>
              </div>
            ) : null}
          </div>
        </aside>
      </div>
      {dialog.element}
    </Shell>
  );
}

/* ---------- the keypad phone, drawn ---------- */

const KEYS: Array<[string, string]> = [
  ["1", ""],
  ["2", "abc"],
  ["3", "def"],
  ["4", "ghi"],
  ["5", "jkl"],
  ["6", "mno"],
  ["7", "pqrs"],
  ["8", "tuv"],
  ["9", "wxyz"],
  ["*", ""],
  ["0", "+"],
  ["#", ""],
];

/** The hand that holds the phone: one skin tone, its shade between the fingers, and the nails. */
const SKIN = "#c68d64";
const SKIN_SHADE = "#a9724c";
const NAIL = "#ecccb4";

/** The four fingers that come round the phone's right edge, from the first finger down to the little one. */
const FINGERS = [
  { x: 222, y: 205, w: 38, h: 33 },
  { x: 220, y: 241, w: 41, h: 34 },
  { x: 222, y: 278, w: 38, h: 33 },
  { x: 226, y: 313, w: 31, h: 29 },
];

/**
 * The kind of phone the patient owns: a small keypad phone, held in a hand. Only the green
 * and red keys do anything. The number pad and the hand are a drawing.
 */
function Handset({ time, status, ringing, lit, onGreen, onRed }: { time: string; status: string; ringing: boolean; lit: boolean; onGreen?: () => void; onRed?: () => void }) {
  const fade = useId();
  const { t } = useLanguage();
  // Both drawings share one frame, 280 by 452, so the hand lines up with the phone between them.
  const layer = "pointer-events-none absolute inset-0 size-full";
  return (
    <div className={`relative h-[28.25rem] w-[17.5rem] select-none ${ringing ? "animate-ring" : ""}`}>
      {/* behind the phone: the palm, and the wrist fading out at the bottom */}
      <svg aria-hidden="true" viewBox="0 0 280 452" className={layer}>
        <defs>
          <linearGradient id={`${fade}-g`} gradientUnits="userSpaceOnUse" x1="0" y1="400" x2="0" y2="452">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={`${fade}-m`}>
            <rect width="280" height="452" fill={`url(#${fade}-g)`} />
          </mask>
        </defs>
        <g mask={`url(#${fade}-m)`}>
          <path d="M62,452 C58,428 30,414 18,388 C4,362 2,326 12,300 C18,286 30,280 44,282 L70,282 L70,340 L250,338 C258,366 252,394 238,414 C226,432 216,442 214,452 Z" fill={SKIN} />
          {/* the shade between the fingers, where they leave the phone's edge */}
          <rect x="233" y="210" width="23" height="126" rx="10" fill={SKIN_SHADE} />
        </g>
      </svg>

      <div className="absolute top-0 left-[2.875rem] h-[24.5rem] w-[11.75rem] rounded-[2.75rem_2.75rem_3rem_3rem] bg-[#1b2536] shadow-[0_18px_40px_-16px_rgba(21,24,28,0.65),inset_0_2px_0_rgba(255,255,255,0.12),inset_0_-4px_0_rgba(0,0,0,0.35)]">
        {/* the silver plate round the screen, with the earpiece at its top */}
        <div className="absolute inset-x-[0.625rem] top-3 rounded-[2.1rem_2.1rem_1.1rem_1.1rem] bg-linear-to-b from-[#e6e9ed] to-[#b9bfc8] px-2.5 pt-2.5 pb-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
          <div aria-hidden="true" className="mx-auto mb-2 flex w-fit gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="size-1 rounded-full bg-[#1b2536]/55" />
            ))}
          </div>
          <div
            role="status"
            className={`grid h-[5.9rem] place-content-center rounded-[0.6rem] border-[3px] border-[#2b3445] px-1.5 text-center text-[#12261f] transition-colors duration-300 ${lit ? "bg-[#d9f2e6]" : "bg-[#c3cfc0]"}`}
          >
            <p className="text-[1.5rem] leading-none font-[720] tracking-[-0.02em] tabular-nums">{time}</p>
            <p className="mt-1.5 text-[0.78rem] leading-tight font-[640]">{status}</p>
          </div>
        </div>

        {/* green to answer, red to end, and a key between them that is only drawn */}
        <div className="absolute inset-x-5 top-[10.25rem] flex items-center justify-between">
          <button
            type="button"
            aria-label={t.phone.answerCall}
            onClick={onGreen}
            disabled={!onGreen}
            className={`grid h-11 w-12 place-items-center rounded-full bg-ok text-white shadow-[0_2px_0_rgba(0,0,0,0.35)] transition-opacity disabled:opacity-40 ${ringing ? "animate-listen" : ""}`}
          >
            <Icon name="call" size={20} />
          </button>
          <span aria-hidden="true" className="grid h-[2.1rem] w-10 place-items-center rounded-full bg-linear-to-b from-[#eef0f3] to-[#c3c9d1] shadow-[0_2px_0_rgba(0,0,0,0.35)]">
            <span className="h-1 w-3.5 rounded-full bg-[#1b2536]/60" />
          </span>
          <button
            type="button"
            aria-label={t.phone.endCall}
            onClick={onRed}
            disabled={!onRed}
            className="grid h-11 w-12 place-items-center rounded-full bg-danger text-white shadow-[0_2px_0_rgba(0,0,0,0.35)] transition-opacity disabled:opacity-40"
          >
            <Icon name="call" size={20} className="rotate-[135deg]" />
          </button>
        </div>

        {/* the number pad: silver keys, the middle column a little lower, as on the old phones */}
        <div aria-hidden="true" className="absolute inset-x-5 top-[13.6rem] grid grid-cols-3 gap-x-1.5 gap-y-[0.45rem]">
          {KEYS.map(([digit, letters], i) => (
            <span
              key={digit}
              className={`flex h-[2.1rem] items-baseline justify-center gap-0.5 rounded-full bg-linear-to-b from-[#f1f3f5] to-[#c3c9d1] pt-[0.4rem] text-[#1b2536] shadow-[0_2px_0_rgba(0,0,0,0.35)] ${i % 3 === 1 ? "translate-y-1" : ""}`}
            >
              <span className="text-[0.95rem] leading-none font-[720]">{digit}</span>
              {letters ? <span className="text-[0.5rem] leading-none font-[650] tracking-[0.04em] text-[#1b2536]/55 uppercase">{letters}</span> : null}
            </span>
          ))}
        </div>
      </div>

      {/* in front of the phone's edges: the thumb on the left, four fingertips on the right */}
      <svg aria-hidden="true" viewBox="0 0 280 452" className={layer}>
        <path d="M2.3,348.7 L28.7,211.5 A16.5,16.5 0 0 1 61.3,216.5 L45.8,355.3 A22,22 0 0 1 2.3,348.7 Z" fill={SKIN} />
        <rect x="36" y="206" width="17" height="24" rx="7.5" transform="rotate(8.7 44.5 218)" fill={NAIL} />
        {FINGERS.map((f) => (
          <g key={f.y} transform={`rotate(-5 ${f.x + f.w / 2} ${f.y + f.h / 2})`}>
            <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={f.h / 2} fill={SKIN} />
            <rect x={f.x + 3} y={f.y + 6} width="12" height={f.h - 12} rx="5.5" fill={NAIL} />
          </g>
        ))}
      </svg>
    </div>
  );
}

/** A thin bar that empties while the call waits for an answer. */
function Countdown({ ms }: { ms: number }) {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const running = bar.current?.animate?.([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: ms, easing: "linear", fill: "forwards" });
    return () => running?.cancel();
  }, [ms]);
  return (
    <span aria-hidden="true" className="mt-3 block h-1 overflow-hidden rounded-full bg-ink/8">
      <span ref={bar} className="block h-full origin-left bg-teal" />
    </span>
  );
}

/**
 * Shown while a real phone is being called. The result comes by itself, so the way out is
 * offered only when it is clearly late: giving up early loses what was said on the call.
 */
function RealCallWait({ placing, phoneEnd, onGiveUp }: { placing: boolean; phoneEnd: string; onGiveUp: () => void }) {
  const [seconds, setSeconds] = useState(0);
  const { t } = useLanguage();
  const w = t.phone;
  useEffect(() => {
    const began = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="animate-rise rounded-card border border-teal/30 bg-teal-soft px-5 py-5">
      <p className="text-[1.25rem] leading-tight font-[720] text-teal-deep">{w.realTitle}</p>
      <p className="mt-1.5 text-[0.95rem] text-ink/75">{w.realBody(placing, phoneEnd)}</p>
      <p role="timer" className="mt-2 text-[0.92rem] font-[640] text-teal-deep tabular-nums">
        {w.waiting(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`)}
      </p>
      {seconds >= GIVE_UP_AFTER_S ? (
        <div className="mt-3 border-t border-teal/20 pt-3">
          <p className="text-[0.9rem] text-ink/75">{w.takingLong}</p>
          <Button look="outline" onClick={onGiveUp} className="mt-3">
            {w.giveUp}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
