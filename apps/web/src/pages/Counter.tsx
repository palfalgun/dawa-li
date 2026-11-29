import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  COLOURS,
  COLOUR_HEX,
  CUE_OPTIONS,
  DEFAULT_DAYS,
  LANGUAGES,
  MAX_MEDICINES,
  PURPOSES,
  SLOTS,
  clashes,
  counterAnswer,
  counterLines,
  counterPlan,
  counterReadOut,
  counterRemove,
  counterReopen,
  counterRepeat,
  counterSaved,
  counterStart,
  getPack,
  renderCounterLine,
  type CounterAnswer,
  type CounterLine,
  type CounterState,
  type CounterStep,
  type Cue,
  type CueKind,
  type LangCode,
  type Pack,
  type ParsedDose,
  type Slot,
} from "@dawa/core";
import { ApiError, api } from "../api";
import { Button, Chip, CueMark, Icon, LanguageSwitch, MedicineCard, MicButton, PATIENT_LABELS, Said, Shell, rememberPatient, slotLabel, useConfig, useDialog, useLanguage } from "../components/ui";
import { engines, listen, speak, stopSpeaking } from "../voice/speech";

/*
 * The medicine counter. A family member holds the phone; the medicine giver speaks.
 *
 * The conversation itself (what is asked, what an answer means, when a plan may be saved)
 * lives in @dawa/core, counterFlow.ts, where it is tested. This page only gives it a voice:
 * it says each question, listens once, and hands back what it heard. Every question can
 * also be answered by a tap or by typing, so a missing microphone never blocks the flow.
 */

/* ---------- things the family can tap ---------- */

/** Sentences a medicine giver really says, for showing the flow with no microphone. */
const SAMPLE_MEDICINES: Record<LangCode, string[]> = {
  hi: ["शुगर की गोली, सुबह और रात एक एक, खाने के बाद। एक महीने की दवा है।", "बीपी की गोली, सुबह एक, खाली पेट।", "रात को आधी गोली, खाने के बाद।", "1-0-1 खाने के बाद, 15 दिन"],
  en: ["One in the morning and one at night, after food, for 30 days", "BP tablet, one in the morning, empty stomach", "Half a tablet at night, after food", "1-0-1 after food, for 15 days"],
};

/** Shorter things that are understood too. The last one makes the page ask the time. */
const ALSO_UNDERSTOOD: Record<LangCode, string[]> = {
  hi: ["1-0-1", "BD", "दिन में तीन बार", "रोज़ एक गोली"],
  en: ["1-0-1", "BD", "three times a day", "one tablet daily"],
};

const SAMPLE_LOOKS: Record<LangCode, string[]> = {
  hi: ["छोटी सफ़ेद गोली", "बड़ी गुलाबी गोली", "पीला कैप्सूल", "लंबी सफ़ेद गोली", "छोटी नारंगी गोली"],
  en: ["Small white tablet", "Big pink tablet", "Yellow capsule", "Long white tablet", "Small orange tablet"],
};

/** A small picture for each way of recognising a medicine. */
const EXAMPLE_CUE: Record<CueKind, Cue> = {
  lines: { kind: "lines", value: "2" },
  colour: { kind: "colour", value: "red" },
  bands: { kind: "bands", value: "2" },
  box: { kind: "box", value: "" },
  look: { kind: "look", value: "" },
  purpose: { kind: "purpose", value: "sugar" },
};

/** One-tap answers to "morning, afternoon or night?". */
const TIME_CHIPS: Slot[][] = [["morning"], ["afternoon"], ["night"], ["morning", "night"]];

/** How long to listen. A phone number or a whole medicine takes longer to say than "sahi hai". */
const LISTEN_MS: Partial<Record<CounterStep, number>> = { phone: 20_000, medicine: 25_000, mark: 12_000 };
/** The pause that ends an answer. A number is said in two halves, and a medicine giver stops to think. */
const PAUSE_MS: Partial<Record<CounterStep, number>> = { phone: 2200, medicine: 1800, mark: 1500 };
/** How long to wait for the first word. Someone may have to look the number up. */
const WAIT_MS: Partial<Record<CounterStep, number>> = { phone: 9000, medicine: 9000 };
/** A microphone that comes back empty this quickly is missing or blocked, not a silent person. */
const BROKEN_MIC_MS = 1000;
/**
 * Words that land in the text box several at once were dictated into it (Wispr Flow, a voice
 * keyboard) or pasted. Nothing presses Send for a dictation tool, so the page sends them
 * itself after this pause, unless more words land or the person starts to edit them.
 */
const LANDING_MS = 1400;
/**
 * Someone who has chosen to dictate also says one word, or a number: "haan", "9876543210".
 * It lands whole, where typing puts in one letter. This many characters at once is not a key.
 */
const LANDS_WHOLE = 2;
/**
 * A loudspeaker is still sounding for a moment after the last word. The page's questions
 * end in words it counts as an answer ("... sab sahi hai?"), so it must never hear itself.
 */
const SETTLE_MS = 350;

/**
 * Whether this page can have a microphone of its own. A browser gives a page its microphone
 * only on an https address, or on the computer itself: a phone that opens a laptop's address
 * on the same Wi-Fi gets none, whatever the person allows.
 */
const ownMicPossible = () => engines().listen !== "none" && window.isSecureContext;

/** What one change to the box put in. Typing puts in one letter. */
function putIn(before: string, after: string): string {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return after.slice(start, after.length - end).trim();
}
const wordsIn = (text: string) => text.split(/\s+/).filter(Boolean).length;

const PHASES = ["Patient", "Medicines", "Check and save"];
const phaseOf = (step: CounterStep) =>
  step === "final" || step === "confirmed" || step === "saved" ? 2 : step === "medicine" || step === "time" || step === "mark" || step === "readBack" || step === "more" ? 1 : 0;

function titleOf(s: CounterState): string {
  switch (s.step) {
    case "phone":
      return "The patient's mobile number";
    case "phoneConfirm":
      return "Is this the right number?";
    case "label":
      return "The patient";
    case "language":
      return "The language of the calls";
    case "pehchaan":
      return "How medicines are recognised";
    case "medicine":
      return `Medicine ${s.medicines.length + 1} of up to ${MAX_MEDICINES}`;
    case "time":
      return `Medicine ${s.medicines.length + 1}: when is it taken?`;
    case "mark":
      return s.draft?.kind === "look" || s.draft?.kind === "purpose" ? `Medicine ${s.medicines.length + 1}: describe it` : `Medicine ${s.medicines.length + 1}: mark the strip`;
    case "readBack":
      return `Medicine ${s.medicines.length + 1}: is this right?`;
    case "more":
      return "Another medicine?";
    case "final":
      return "The whole plan, read back";
    case "confirmed":
      return "Saving the plan";
    case "saved":
      return "Saved";
  }
}

const qty = (n: number) => (n === 0.5 ? "½" : n === 1.5 ? "1½" : String(n));
const spaced = (phone: string) => (phone.length === 10 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone);

/** A realistic answer to the question on screen, so the whole flow can be shown by tapping. */
function sampleFor(s: CounterState, pack: Pack): { answer: CounterAnswer; shown: string } | null {
  const said = (text: string) => ({ answer: { said: text }, shown: text });
  const n = s.medicines.length;
  switch (s.step) {
    case "phone":
      return said("98765 43210");
    case "phoneConfirm":
    case "readBack":
    case "final":
      return said(pack.chips.confirm);
    case "label":
      return { answer: { label: PATIENT_LABELS[0] }, shown: PATIENT_LABELS[0][pack.code] };
    case "language":
      return said(pack.hear.languages.hi[0]);
    case "pehchaan":
      return said(pack.hear.cueKinds.lines[0]);
    case "medicine":
      return said(SAMPLE_MEDICINES[pack.code][n % SAMPLE_MEDICINES[pack.code].length]);
    case "time":
      return said(pack.slot("morning"));
    case "mark": {
      const free = <K extends string>(kind: "colour" | "purpose", all: readonly K[]) => all.find((value) => !clashes({ kind, value }, s.medicines)) ?? all[0];
      if (s.draft?.kind === "colour") return said(pack.hear.colours[free("colour", COLOURS)][0]);
      if (s.draft?.kind === "purpose") return said(pack.hear.purposes[free("purpose", PURPOSES)][0]);
      if (s.draft?.kind === "look") return said(SAMPLE_LOOKS[pack.code][n % SAMPLE_LOOKS[pack.code].length]);
      return said(pack.chips.done);
    }
    case "more":
      return said(n < 3 ? pack.chips.yes : pack.chips.noMore);
    default:
      return null;
  }
}

/** The last answer, and how it reached the page, so the family can see what was understood. */
type Given = { text: string; how: "Heard" | "Typed" | "Dictated" | "Tapped" | "Sample" };

type Saving = { status: "idle" | "saving" } | { status: "failed"; message: string } | { status: "saved"; patientId: string };

/* ---------- the page ---------- */

export function Counter() {
  /** The language the page speaks to the family and the medicine giver: the app's. Not the patient's. */
  const { lang, pack, nameOf } = useLanguage();
  const [conv, setConv] = useState<CounterState | null>(null);
  const [mic, setMic] = useState<"idle" | "speaking" | "listening" | "busy">("idle");
  const [noMic, setNoMic] = useState(false);
  /**
   * The page listened and no words came back. The person is told which it was, and not left
   * guessing: nothing was heard, or something was said that the speech service did not read.
   */
  const [unheard, setUnheard] = useState<"silence" | "unread" | false>(false);
  const [given, setGiven] = useState<Given | null>(null);
  const [typed, setTyped] = useState("");
  /** True while dictated words sit in the box, about to be sent. */
  const [landing, setLanding] = useState(false);
  /**
   * True when the person speaks through a dictation tool (Wispr Flow, a voice keyboard) and
   * not to the page's own microphone. The text box is then the page's ear: such a tool shows
   * itself only where a text box has the cursor, so the page keeps the cursor there.
   */
  const [dictating, setDictating] = useState(false);
  const [boxFocused, setBoxFocused] = useState(false);
  /** Counts up each time the page wants the cursor in the text box once it is drawn. */
  const [cursorAsked, setCursorAsked] = useState(0);
  const [saving, setSaving] = useState<Saving>({ status: "idle" });
  const { config } = useConfig();
  const dialog = useDialog();
  // A live counter can ask for a PIN before anyone records a plan.
  const [unlocked, setUnlocked] = useState(api.counterUnlocked);

  // The newest state, for answers that arrive from a listener started on an earlier render.
  const convRef = useRef<CounterState | null>(null);
  // Whatever the page is doing now: speaking a turn, or listening. Aborting it stops it.
  const activity = useRef<AbortController | null>(null);
  const noMicRef = useRef(false);
  const dictatingRef = useRef(false);
  const typedBox = useRef<HTMLTextAreaElement | null>(null);
  // A box that is taken off the screen reports no blur, so the page notes it here.
  const boxRef = useCallback((box: HTMLTextAreaElement | null) => {
    typedBox.current = box;
    if (!box) setBoxFocused(false);
  }, []);
  // The bar in the microphone button. It is moved directly, many times a second.
  const meter = useRef<HTMLSpanElement>(null);
  const landTimer = useRef<number | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const put = (next: CounterState | null) => {
    convRef.current = next;
    setConv(next);
  };
  const apply = (change: (s: CounterState) => CounterState) => {
    const current = convRef.current;
    if (!current) return;
    const next = change(current);
    if (next !== current) put(next);
  };
  const flagNoMic = (broken: boolean) => {
    noMicRef.current = broken;
    setNoMic(broken);
  };
  const flagDictating = (on: boolean) => {
    dictatingRef.current = on;
    setDictating(on);
  };

  /** Listens once. A microphone that is missing or blocked is not an answer: the page waits. */
  async function hear(state: CounterState, signal: AbortSignal) {
    if (engines().listen === "none") {
      flagNoMic(true);
      return setMic("idle");
    }
    setMic("listening");
    setUnheard(false);
    const began = performance.now();
    let unread = false;
    // A look or a purpose is spoken on the call in the family's own words, so it is heard in
    // the language of the calls. Everything else is heard in the counter's language.
    const ownWords = state.step === "mark" && (state.draft?.kind === "look" || state.draft?.kind === "purpose");
    const ear = ownWords && state.language ? getPack(state.language) : pack;
    const answer = await listen(ear.code, ear.bcp47, LISTEN_MS[state.step] ?? 8000, signal, {
      pauseMs: PAUSE_MS[state.step],
      waitMs: WAIT_MS[state.step],
      onLevel: (level) => {
        if (meter.current) meter.current.style.transform = `scaleX(${level.toFixed(2)})`;
      },
      onWorking: () => {
        if (!signal.aborted) setMic("busy");
      },
      onUnread: () => (unread = true),
    });
    if (signal.aborted) return;
    setMic("idle");
    if (!answer?.text) {
      if (unread) setUnheard("unread");
      else if (performance.now() - began < BROKEN_MIC_MS) flagNoMic(true);
      else setUnheard("silence");
      return;
    }
    flagNoMic(false);
    submit({ said: answer.text }, { text: answer.text, how: "Heard" }, state.turn);
  }

  /** One turn: say the question, then listen once. Never listen while speaking. */
  async function takeTurn(state: CounterState, signal: AbortSignal) {
    const lines = counterLines(state);
    // A question that is answered by a tap: the keyboard a dictation tool needs would cover the answers.
    if (dictatingRef.current && !state.listen) typedBox.current?.blur();
    if (lines.length) setMic("speaking");
    for (const line of lines) {
      await speak(renderCounterLine(line, pack), pack.code, pack.bcp47, signal);
      if (signal.aborted) return;
    }
    // Only now has the whole plan been read aloud, and only now can it be confirmed.
    if (state.step === "final") apply(counterReadOut);
    // Speaking through a dictation tool: where the page would listen, it puts the cursor in the
    // text box, and the tool shows itself there again.
    if (dictatingRef.current) {
      setMic("idle");
      if (state.listen) setCursorAsked((n) => n + 1);
      return;
    }
    // Someone with the text box open is typing their answer: listening too would send two.
    const typingNow = typedBox.current !== null && document.activeElement === typedBox.current;
    if (!state.listen || noMicRef.current || typingNow) return setMic("idle");
    if (lines.length) await new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS));
    if (signal.aborted) return;
    await hear(state, signal);
  }

  const turn = conv?.turn;
  useEffect(() => {
    const state = convRef.current;
    if (!state) return;
    const control = new AbortController();
    activity.current = control;
    // A short wait before speaking. React's StrictMode runs an effect twice in development;
    // the first run is cancelled here before it has said anything, so no question is said twice.
    const timer = window.setTimeout(() => void takeTurn(state, control.signal), 60);
    return () => {
      window.clearTimeout(timer);
      control.abort();
      activity.current?.abort();
      stopSpeaking();
    };
    // a new turn, or the same turn in the other language
  }, [turn, lang]);

  // The box is switched off while the whole plan is read back, and while it is saved. A box
  // switched off with the cursor in it can go on counting as the focused one, and reports no
  // blur, so it gives the cursor up here.
  const boxOff = conv !== null && ((conv.step === "final" && !conv.readOut) || saving.status === "saving");
  useEffect(() => {
    if (!boxOff) return;
    typedBox.current?.blur();
    setBoxFocused(false);
  }, [boxOff]);

  // After the read-back the box is drawn as usable again, and only then can the cursor go in.
  useEffect(() => {
    if (cursorAsked) typedBox.current?.focus();
  }, [cursorAsked]);

  // On a phone the next question can be off the top of the screen after a tap lower down.
  useEffect(() => {
    const box = top.current?.getBoundingClientRect();
    if (!box || (box.top >= 0 && box.top < window.innerHeight * 0.5)) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    top.current?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, [turn]);

  async function savePlan(state: CounterState) {
    const plan = counterPlan(state);
    if (!plan) return;
    setSaving({ status: "saving" });
    try {
      const { patientId } = await api.savePlan(plan);
      setSaving({ status: "saved", patientId });
      rememberPatient(patientId);
      apply(counterSaved);
    } catch (err) {
      // The PIN this tab remembers is missing or no longer right. Ask for it, then save: nothing recorded is lost.
      if (err instanceof ApiError && err.code === "pin_required") {
        const pin = await dialog.ask({
          title: "Enter the pharmacy PIN",
          body: "The plan is ready to save, and nothing you recorded is lost. The PIN is with the pharmacy's staff.",
          label: "Pharmacy PIN",
          confirm: "Save the plan",
          secret: true,
          numeric: true,
          check: unlock,
        });
        if (pin !== null) return void savePlan(state);
      }
      const message = err instanceof ApiError ? err.message : "The server could not be reached. Check the connection and try again.";
      setSaving({ status: "failed", message });
    }
  }

  /** Checks the counter PIN. Gives back what went wrong, or null when it is right. */
  async function unlock(pin: string): Promise<string | null> {
    try {
      await api.unlockCounter(pin);
      setUnlocked(true);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : "The server could not be reached. Check the connection and try again.";
    }
  }

  const stopLanding = () => {
    if (landTimer.current !== null) window.clearTimeout(landTimer.current);
    landTimer.current = null;
    setLanding(false);
  };
  useEffect(() => stopLanding, []);

  /** An answer: heard, typed or tapped. `from` is the turn the answer was given on, when it can arrive late. */
  function submit(answer: CounterAnswer, shown: Given, from?: number) {
    const current = convRef.current;
    if (!current || (from !== undefined && from !== current.turn)) return;
    const next = counterAnswer(current, answer, pack);
    if (next === current) return;
    stopLanding();
    setGiven(shown);
    setTyped("");
    setUnheard(false);
    put(next);
    // Read back and confirmed: only now is there a plan to save.
    if (next.step === "confirmed") void savePlan(next);
  }

  function start() {
    stopLanding();
    setGiven(null);
    setTyped("");
    setSaving({ status: "idle" });
    flagNoMic(false);
    setUnheard(false);
    setBoxFocused(false);
    put(counterStart());
  }

  async function startAgain() {
    const begun = convRef.current && convRef.current.step !== "saved" && convRef.current.phone;
    // The question is asked in the page, so the conversation would go on behind it, and a "yes"
    // said about starting again could be heard as an answer. Stop the voice and the microphone first.
    activity.current?.abort();
    stopSpeaking();
    stopLanding();
    setMic("idle");
    if (begun) {
      const sure = await dialog.confirm({ title: "Start again?", body: "What has been recorded so far will be cleared.", confirm: "Start again", danger: true });
      // Carrying on: the question is said again, and the page listens as before.
      if (!sure) return apply(counterRepeat);
    }
    setGiven(null);
    setUnheard(false);
    setSaving({ status: "idle" });
    put(null);
  }

  if (!conv) return <StartScreen onStart={start} needsPin={Boolean(config?.counter.pin) && !unlocked} onUnlock={unlock} />;

  const callPack = getPack(conv.language ?? lang);
  const reading = conv.step === "final" && !conv.readOut;
  const busy = saving.status === "saving";
  const canAnswer = conv.say.length > 0 && conv.step !== "saved" && !reading;
  // Sample answers are for showing the page with no microphone. A live counter has none.
  const sample = busy || !config?.demoMode ? null : sampleFor(conv, pack);
  const say = (line: CounterLine) => renderCounterLine(line, pack);
  const tap = (answer: CounterAnswer, text: string) => submit(answer, { text, how: "Tapped" });
  const tapSaid = (text: string) => submit({ said: text }, { text, how: "Tapped" });

  /** The question on screen, when the person may answer it now. The read-back of the whole plan cannot be cut short. */
  function openQuestion(): CounterState | null {
    const current = convRef.current;
    if (!current || !current.say.length || (current.step === "final" && !current.readOut)) return null;
    activity.current?.abort();
    stopSpeaking();
    return current;
  }

  function onMic() {
    if (mic === "listening") {
      activity.current?.abort();
      return setMic("idle");
    }
    // Where the page can have no microphone of its own, the person speaks through a dictation tool.
    if (dictatingRef.current || !ownMicPossible()) return dictate();
    const current = openQuestion();
    if (!current) return;
    const control = new AbortController();
    activity.current = control;
    void hear(current, control.signal);
  }

  /**
   * Speaking through a dictation tool. A page cannot start Wispr Flow or a voice keyboard:
   * the tool shows itself where a text box has the cursor. So the page puts the cursor there,
   * in the same tap, and from then on sends whatever lands in the box.
   */
  function dictate() {
    if (!openQuestion()) return;
    flagDictating(true);
    setMic("idle");
    setUnheard(false);
    typedBox.current?.focus();
  }

  /** Back to the page's own microphone, or one more try at it. */
  function ownMic() {
    const current = openQuestion();
    if (!current) return;
    flagDictating(false);
    flagNoMic(false);
    typedBox.current?.blur();
    const control = new AbortController();
    activity.current = control;
    void hear(current, control.signal);
  }

  function onTyped(event: FormEvent) {
    event.preventDefault();
    const text = typed.trim();
    // Words that landed and were sent by hand before the page sent them are still dictated words.
    if (text) submit({ said: text }, { text, how: landing ? "Dictated" : "Typed" });
    stopLanding();
  }

  /** Typing changes the box a letter at a time. Dictated or pasted words land together, and are sent after a pause. */
  function onBoxChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    const pasted = (event.nativeEvent as InputEvent).inputType === "insertFromPaste";
    const added = putIn(typed, value);
    const landed = value.trim() !== "" && (pasted || wordsIn(added) >= 2 || (dictating && [...added].length >= LANDS_WHOLE));
    setTyped(value);
    stopLanding();
    if (!landed) return;
    // Sent only if the page is still on the question the words were dictated for.
    const from = convRef.current?.turn;
    setLanding(true);
    landTimer.current = window.setTimeout(() => {
      landTimer.current = null;
      setLanding(false);
      const text = value.trim();
      submit({ said: text }, { text, how: "Dictated" }, from);
    }, LANDING_MS);
  }

  /** A one-tap answer, in the app's language. */
  const answerChip = (key: "confirm" | "reject" | "done" | "yes" | "noMore", icon?: "check" | "x") => (
    <Chip onClick={() => tapSaid(pack.chips[key])} className="min-h-12 px-5">
      {icon ? <Icon name={icon} size={17} /> : null}
      <span className="native">{pack.chips[key]}</span>
    </Chip>
  );

  const main = conv.say.at(-1);

  return (
    <Shell>
      <div ref={top} className="scroll-mt-4 sm:scroll-mt-20">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <ol className="flex items-center gap-1.5 text-[0.84rem] font-[640]" aria-label="Progress">
            {PHASES.map((name, i) => {
              const at = phaseOf(conv.step);
              return (
                <li
                  key={name}
                  aria-current={i === at ? "step" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${i === at ? "bg-ink text-white" : i < at ? "bg-teal-soft text-teal-deep" : "bg-ink/6 text-muted"}`}
                >
                  {i < at ? <Icon name="check" size={14} /> : <span className="tabular-nums">{i + 1}</span>}
                  <span className={i === at ? "" : "max-sm:sr-only"}>{name}</span>
                </li>
              );
            })}
          </ol>
          {conv.step !== "saved" ? (
            <button type="button" onClick={() => void startAgain()} disabled={busy} className="rounded-full px-3 py-2 text-[0.86rem] font-[620] text-muted hover:bg-ink/6 hover:text-ink disabled:opacity-45">
              Start again
            </button>
          ) : null}
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
          {/* ---------- the conversation ---------- */}
          <section className="min-w-0" aria-live="polite">
            <p className="text-[0.8rem] font-[680] tracking-[0.07em] text-teal uppercase">{titleOf(conv)}</p>

            <div key={conv.turn} className="mt-2.5 grid gap-2.5">
              {conv.lead.map((line, i) => (
                // "This medicine: ..." says which strip to pick up. The other lines said first are warnings.
                <div key={i} className={`animate-rise flex items-start gap-2.5 rounded-2xl px-4 py-3 ${line.t === "thisMedicine" ? "bg-teal-soft text-teal-deep" : "bg-amber-soft text-amber"}`}>
                  <Icon name={line.t === "thisMedicine" ? "check" : "alert"} size={18} className="mt-1 shrink-0" />
                  <p className="native text-[1rem] font-[600]">{say(line)}</p>
                </div>
              ))}

              {conv.step === "label" ? (
                <div className="animate-rise rounded-card border border-line bg-white px-5 py-4">
                  <p className="text-[clamp(1.3rem,1.05rem+1.1vw,1.75rem)] leading-snug font-[640]">What does the family call the patient?</p>
                  <p className="mt-1.5 text-[0.9rem] text-muted">The family is told about "Papa" or "Maa", not about a number.</p>
                </div>
              ) : conv.step === "final" ? (
                <>
                  <Said text={say({ t: "finalIntro", count: conv.medicines.length })} />
                  <ol className="grid gap-2">
                    {conv.medicines.map((medicine, i) => (
                      <li key={i} className="flex gap-3 rounded-2xl border border-line bg-white px-4 py-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-soft text-[0.86rem] font-[720] text-teal-deep">{i + 1}</span>
                        <p className="native min-w-0 text-[1.02rem] font-[600] break-words">{say({ t: "readBack", medicine })}</p>
                      </li>
                    ))}
                  </ol>
                  <Said big tone="teal" text={say({ t: "finalConfirm" })} />
                </>
              ) : conv.step === "confirmed" ? (
                <SavingCard saving={saving} onRetry={() => void savePlan(conv)} onChange={() => { setSaving({ status: "idle" }); apply(counterReopen); }} />
              ) : main ? (
                <Said big tone="teal" text={say(main)} />
              ) : null}
            </div>

            {given ? (
              <p className="mt-2.5 text-[0.88rem] break-words text-muted">
                {given.how}: <span className="native font-[600] text-ink/80">“{given.text}”</span>
              </p>
            ) : null}

            {/* ---------- speaking and listening: always right under the question ---------- */}
            {conv.say.length ? (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                {conv.step !== "saved" ? (
                  <MicButton
                    state={mic}
                    onClick={onMic}
                    disabled={busy || (reading && mic === "speaking")}
                    label={
                      mic === "speaking"
                        ? reading
                          ? "Reading the plan back…"
                          : "Speaking… tap to answer now"
                        : mic === "busy"
                          ? "Reading what you said…"
                          : dictating && boxFocused && canAnswer
                            ? "Now say it into the box"
                            : undefined
                    }
                    meter={engines().listen === "sarvam" ? meter : undefined}
                  />
                ) : null}
                {!busy ? (
                  <button type="button" onClick={() => apply(counterRepeat)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[0.9rem] font-[620] text-muted hover:bg-ink/6 hover:text-ink">
                    <Icon name="refresh" size={16} /> Hear it again
                  </button>
                ) : null}
                {/* Where the page has a microphone of its own, speaking through a dictation tool is the other way. */}
                {!dictating && !busy && !reading && conv.step !== "saved" && ownMicPossible() ? (
                  <button type="button" onClick={dictate} className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[0.9rem] font-[620] text-muted hover:bg-ink/6 hover:text-ink">
                    <Icon name="mic" size={16} /> Speak through Wispr Flow
                  </button>
                ) : null}
                {dictating || conv.step === "saved" ? null : noMic ? (
                  <p role="status" className="flex basis-full items-center gap-2 text-[0.92rem] font-[600] text-amber">
                    <Icon name="alert" size={17} className="shrink-0" />{" "}
                    {ownMicPossible()
                      ? "No microphone. Tap or type your answer, or speak through Wispr Flow."
                      : "This page has no microphone here. Tap “Tap to speak” to say your answer through Wispr Flow or a voice keyboard, or tap or type it."}
                  </p>
                ) : unheard && mic === "idle" && canAnswer ? (
                  <p role="status" className="flex basis-full items-center gap-2 text-[0.92rem] font-[600] text-amber">
                    <Icon name="alert" size={17} className="shrink-0" />{" "}
                    {unheard === "unread"
                      ? "That could not be read: the speech service did not answer. Check the internet connection, then tap the microphone and say it again, or type it."
                      : "Nothing was heard. Tap the microphone and say it again, or type it."}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* ---------- what goes with this question ---------- */}
            <div className="mt-4 grid grid-cols-1 gap-3">
              {conv.step === "phone" && conv.phonePart ? <NumberSoFar digits={conv.phonePart} onClear={() => tapSaid(pack.chips.reject)} /> : null}
              {conv.step === "phone" ? (
                <Hint>Say all ten digits, in one go or in two halves, or type them. The page keeps what it has heard, and reads the whole number back before anything else happens.</Hint>
              ) : null}

              {conv.step === "phoneConfirm" ? <p className="rounded-card border border-line bg-white px-5 py-4 text-center text-[clamp(1.7rem,1.2rem+2.4vw,2.4rem)] font-[720] tracking-[0.04em] tabular-nums">{spaced(conv.phone)}</p> : null}

              {conv.step === "label" ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {PATIENT_LABELS.map((label) => (
                    <button
                      key={label.en}
                      type="button"
                      onClick={() => tap({ label }, label[lang])}
                      className="native flex min-h-14 items-center justify-center rounded-2xl border border-ink/15 bg-white px-3 py-2 text-[1.2rem] font-[660] transition-colors hover:border-teal"
                    >
                      {label[lang]}
                    </button>
                  ))}
                </div>
              ) : null}

              {conv.step === "language" ? (
                <div className="flex flex-wrap gap-2">
                  {LANGUAGES.map((code) => (
                    <Chip key={code} onClick={() => tap({ language: code }, nameOf(code))} className="min-h-12 px-5">
                      <span className="native">{nameOf(code)}</span>
                    </Chip>
                  ))}
                </div>
              ) : null}

              {conv.step === "pehchaan" ? (
                <>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {CUE_OPTIONS.map((option) => (
                      <button
                        key={option.kind}
                        type="button"
                        onClick={() => tap({ pehchaan: option.kind }, option.title)}
                        className="flex items-center gap-3 rounded-2xl border border-ink/15 bg-white p-3 text-left transition-colors hover:border-teal"
                      >
                        <span className="shrink-0 rounded-xl bg-paper p-1">
                          <CueMark cue={EXAMPLE_CUE[option.kind]} slot="morning" size={46} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[1rem] leading-tight font-[660]">{option.title}</span>
                          <span className="mt-0.5 block text-[0.83rem] leading-snug text-muted">{option.hint}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                  <Chip active={conv.callTo === "helper"} onClick={() => tap({ helper: conv.callTo !== "helper" }, "Someone else gives the medicine")} className="justify-self-start">
                    <Icon name="family" size={17} /> Someone else gives the medicine
                  </Chip>
                  {conv.callTo === "helper" ? <Hint>The calls will go to that person: "Give {conv.label?.en ?? "Papa"} the morning medicine." Now choose how they tell the medicines apart.</Hint> : null}
                </>
              ) : null}

              {conv.problem === "not_daily" ? (
                <div role="status" className="flex gap-3 rounded-2xl border border-amber/25 bg-amber-soft px-4 py-3">
                  <Icon name="alert" size={19} className="mt-0.5 shrink-0 text-amber" />
                  <p className="text-[0.92rem] leading-relaxed text-ink/85">
                    <span className="font-[680] text-amber">{conv.about ? "One medicine was left out:" : "That medicine was left out."}</span>{" "}
                    {conv.about ? <span className="native">“{conv.about}”. </span> : null}
                    It sounds like one that is not taken every day: weekly, on alternate days, on certain days, or only when needed. The calls can only remind about medicines taken every day. Explain it to
                    the family in the usual way{conv.step === "medicine" ? ", then say the next daily medicine" : ""}.
                  </p>
                </div>
              ) : null}

              {conv.step === "medicine" && conv.about && conv.problem !== "not_daily" ? (
                <div role="status" className="flex gap-3 rounded-2xl border border-amber/25 bg-amber-soft px-4 py-3">
                  <Icon name="alert" size={19} className="mt-0.5 shrink-0 text-amber" />
                  <p className="text-[0.92rem] leading-relaxed text-ink/85">
                    <span className="font-[680] text-amber">This one was not understood:</span> <span className="native">“{conv.about}”.</span> Say that medicine again on its own, or say{" "}
                    <span className="native">“{pack.chips.noMore}”</span> to leave it out.
                  </p>
                </div>
              ) : null}

              {conv.problem === "too_many" ? <Hint>A plan holds up to {MAX_MEDICINES} medicines. The ones dictated after that were not taken.</Hint> : null}

              {conv.queue.length ? <Waiting now={conv.draft?.heard} queue={conv.queue} /> : null}

              {conv.step === "medicine" ? (
                <div className="rounded-2xl border border-line bg-white px-4 py-3">
                  <p className="text-[0.88rem] text-muted">The medicine giver says when and how much, the way they always do. Shorthand works too:</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ALSO_UNDERSTOOD[lang].map((text) => (
                      <button key={text} type="button" onClick={() => tapSaid(text)} className="native rounded-full bg-paper px-3 py-1.5 text-[0.9rem] font-[600] hover:bg-teal-soft hover:text-teal-deep">
                        {text}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 border-t border-line pt-2.5 text-[0.86rem] leading-relaxed text-muted">
                    <span className="font-[650] text-ink/80">Dictating with Wispr Flow or a voice keyboard?</span> Put the cursor in the box below and say all the medicines in one go. Say{" "}
                    <span className="native font-[600] text-ink/80">{lang === "en" ? "“next medicine”" : "“agli dawa”"}</span> between two medicines. Each one is still marked and read back on its own.
                  </p>
                </div>
              ) : null}

              {conv.draft && (conv.step === "time" || conv.step === "mark") ? <Understood parsed={conv.draft.parsed} /> : null}

              {conv.step === "time" ? (
                <div className="flex flex-wrap gap-2">
                  {TIME_CHIPS.map((slots) => {
                    const text = slots.map((slot) => pack.slot(slot)).join(" ");
                    return (
                      <Chip key={text} onClick={() => tapSaid(text)} className="min-h-12 px-5">
                        <span className="native">{slots.map((slot) => pack.slot(slot)).join(" + ")}</span>
                      </Chip>
                    );
                  })}
                </div>
              ) : null}

              {conv.step === "mark" && conv.draft ? <MarkStep conv={conv} draft={conv.draft} pack={pack} callPack={callPack} onAnswer={tap} /> : null}

              {/* Show what was understood before anyone is asked to confirm it: the very medicine being read back. */}
              {conv.step === "readBack" && main?.t === "confirmMedicine" ? (
                <MedicineCard
                  med={main.medicine}
                  pack={pack}
                  index={conv.medicines.length}
                  footer={conv.draft?.parsed.days === null ? <p className="mt-3 border-t border-line pt-2.5 text-[0.84rem] text-muted">The number of days was not said, so this is {DEFAULT_DAYS} days.</p> : undefined}
                />
              ) : null}

              {conv.step === "more" && conv.medicines.length >= MAX_MEDICINES ? <Hint>A plan holds up to {MAX_MEDICINES} medicines.</Hint> : null}

              {reading ? <Hint>Listen to the whole plan first. It can be confirmed when the reading ends.</Hint> : null}
            </div>

            {/* ---------- answering by a tap, or by typing ---------- */}
            <fieldset disabled={reading || busy} className="mt-3 grid min-w-0 grid-cols-1 gap-3 disabled:opacity-45">
              <div className="flex flex-wrap gap-2">
                {conv.step === "phoneConfirm" || conv.step === "readBack" || conv.step === "final" ? (
                  <>
                    {answerChip("confirm", "check")}
                    {answerChip("reject", "x")}
                  </>
                ) : null}
                {conv.step === "mark" && conv.draft?.cue ? answerChip("done", "check") : null}
                {conv.step === "medicine" && (conv.medicines.length || conv.queue.length) ? answerChip("noMore") : null}
                {conv.step === "more" ? (
                  <>
                    {conv.medicines.length < MAX_MEDICINES ? answerChip("yes") : null}
                    {answerChip("noMore")}
                  </>
                ) : null}
                {sample ? (
                  <Chip onClick={() => submit(sample.answer, { text: sample.shown, how: "Sample" })} className="max-w-full border-dashed text-ink/80">
                    <Icon name="play" size={15} className="shrink-0" />
                    <span className="shrink-0 font-[560] text-muted">Try a sample</span>
                    <span className="native min-w-0 truncate">{sample.shown}</span>
                  </Chip>
                ) : null}
              </div>

              {dictating && (canAnswer || reading) ? (
                <p role="status" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-2xl bg-teal-soft px-4 py-3 text-[0.92rem] leading-relaxed text-teal-deep">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="font-[680]">Speaking through Wispr Flow</span> (or a voice keyboard).{" "}
                    {!boxFocused
                      ? "Tap “Tap to speak” to put the cursor in the box."
                      : window.matchMedia("(pointer: coarse)").matches
                        ? "Tap Flow’s bubble at the edge of the screen, say your answer, then tap its tick. Your words are sent by themselves."
                        : "Hold Flow’s key, say your answer, and let go. Your words are sent by themselves."}
                  </span>
                  {ownMicPossible() ? (
                    <button type="button" onClick={ownMic} className="shrink-0 font-[620] text-ink underline decoration-ink/25 underline-offset-4">
                      Use this page’s microphone
                    </button>
                  ) : null}
                </p>
              ) : null}

              {canAnswer || reading ? (
                <form onSubmit={onTyped} className="flex min-w-0 items-end gap-2">
                  <label className="sr-only" htmlFor="typed-answer">
                    Type or dictate your answer
                  </label>
                  {/* A plain text box of several lines: a dictation tool types into it, and a whole prescription fits. */}
                  <textarea
                    id="typed-answer"
                    ref={boxRef}
                    value={typed}
                    rows={Math.min(6, Math.max(conv.step === "medicine" ? 2 : 1, typed.split("\n").length, Math.ceil(typed.length / 30)))}
                    onChange={onBoxChange}
                    onKeyDown={(e) => {
                      // Enter sends, as it did when this was one line. Shift and Enter starts a new line.
                      if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }}
                    onFocus={() => {
                      setBoxFocused(true);
                      // typing and listening at once would send two answers
                      if (mic === "listening") onMic();
                    }}
                    onBlur={() => setBoxFocused(false)}
                    // No number keypad for the phone number: a dictation tool hides in number boxes, and the number is meant to be said.
                    autoComplete="off"
                    placeholder={dictating ? "Your words land here" : conv.step === "phone" ? "Or type the number" : conv.step === "medicine" ? "Or type or dictate what was said" : "Or type your answer"}
                    className="native min-h-12 min-w-0 flex-1 resize-none rounded-3xl border border-ink/20 bg-white px-5 py-3 text-[1rem] leading-snug placeholder:text-muted/70"
                  />
                  <Button type="submit" look="dark" disabled={!typed.trim()} className="shrink-0 px-4">
                    <Icon name="send" size={18} />
                    <span className="sr-only">Send</span>
                  </Button>
                </form>
              ) : null}

              {landing ? (
                <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.9rem] text-muted">
                  <span className="inline-flex items-center gap-2 font-[620] text-teal-deep">
                    <span className="size-2 animate-pulse rounded-full bg-teal" /> Got it. Reading it back in a moment…
                  </span>
                  <button type="button" onClick={stopLanding} className="font-[620] text-ink underline decoration-ink/25 underline-offset-4">
                    Wait, let me change it
                  </button>
                </p>
              ) : null}

              {conv.step === "final" ? (
                <button
                  type="button"
                  onClick={() => tap({ familyChecked: true }, "I checked it against the prescription")}
                  className="justify-self-start rounded-2xl px-1 py-1 text-left text-[0.92rem] font-[600] text-muted underline decoration-ink/25 underline-offset-4 hover:text-ink"
                >
                  The pharmacy is busy. I checked it against the prescription.
                </button>
              ) : null}
            </fieldset>

            {conv.step === "saved" && saving.status === "saved" ? <SavedLinks patientId={saving.patientId} onAgain={() => void startAgain()} /> : null}
          </section>

          {/* ---------- the plan so far ---------- */}
          <aside className="min-w-0 lg:sticky lg:top-24">
            <h2 className="text-[1.02rem] font-[700]">{conv.step === "saved" ? "The saved plan" : "Plan so far"}</h2>
            <dl className="mt-3 grid gap-x-4 gap-y-1.5 rounded-card border border-line bg-white px-5 py-4 text-[0.93rem] [grid-template-columns:auto_minmax(0,1fr)]">
              <Row name="Number" value={conv.phone ? <span className="tabular-nums">{spaced(conv.phone)}</span> : null} />
              <Row name="Patient" value={conv.label ? <span className="native">{conv.label[lang]}</span> : null} />
              <Row name="Calls in" value={conv.language ? <span className="native">{nameOf(conv.language)}</span> : null} />
              <Row name="Calls go to" value={conv.pehchaan || conv.callTo === "helper" ? (conv.callTo === "helper" ? "The person who gives the medicine" : "The patient") : null} />
              <Row name="Recognised by" value={conv.pehchaan ? CUE_OPTIONS.find((o) => o.kind === conv.pehchaan)?.title : null} />
            </dl>
            <div className="mt-3 grid gap-2.5">
              {conv.medicines.map((medicine, i) => (
                <MedicineCard
                  key={`${medicine.cue.kind}:${medicine.cue.value}:${i}`}
                  med={medicine}
                  pack={pack}
                  index={i}
                  onRemove={conv.step === "confirmed" || conv.step === "saved" ? undefined : () => apply((s) => counterRemove(s, i))}
                />
              ))}
              {!conv.medicines.length ? <p className="rounded-card border border-dashed border-ink/20 px-5 py-5 text-[0.92rem] text-muted">No medicines yet. Each one is added here after its own read-back is confirmed.</p> : null}
            </div>
            <p className="mt-3 text-[0.84rem] text-muted">
              {conv.step === "saved"
                ? `Read back and confirmed by ${conv.confirmedBy === "family" ? "the family, against the prescription" : "the medicine giver"}.`
                : "Nothing is saved until the whole plan has been read back and confirmed."}
            </p>
          </aside>
        </div>
      </div>
      {dialog.element}
    </Shell>
  );
}

/* ---------- pieces ---------- */

function StartScreen({ onStart, needsPin, onUnlock }: { onStart: () => void; needsPin: boolean; onUnlock: (pin: string) => Promise<string | null> }) {
  const canListen = ownMicPossible();
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  async function tryPin(event: FormEvent) {
    event.preventDefault();
    if (!pin.trim() || checking) return;
    setChecking(true);
    setWrong(await onUnlock(pin.trim()));
    setChecking(false);
  }
  return (
    <Shell>
      {/*
        On a phone it is one column, read from the top. On a wide screen the three steps stand beside the
        words, so the page uses its width and Start is in view without scrolling. Only there is it a grid:
        in a grid's column the PIN box would not shrink to a narrow screen.
      */}
      <section className="max-w-[42rem] lg:grid lg:max-w-none lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_auto_1fr] lg:gap-x-12 xl:grid-cols-[minmax(0,1fr)_30rem]">
        <p className="text-[0.86rem] font-[680] tracking-[0.08em] text-teal uppercase lg:col-span-2">Once a month · at the pharmacy</p>
        <div>
          <h1 className="mt-3 text-[clamp(2rem,1.4rem+2.8vw,3.2rem)] leading-[1.05] font-[780] tracking-[-0.03em]">Record the plan by voice</h1>
          <p className="mt-4 text-[clamp(1.05rem,1rem+0.3vw,1.2rem)] leading-relaxed text-muted">
            Hold this phone at the pharmacy. The medicine giver explains each medicine aloud, as they already do. The page reads everything back, and saves only after "sahi hai".
          </p>
        </div>

        {/* Beside the heading it starts where the heading starts: the same space above. */}
        <ol className="mt-7 grid content-start gap-2.5 lg:col-start-2 lg:row-span-2 lg:row-start-2 lg:mt-3 lg:self-start">
          {[
            ["The patient", "Their mobile number, their language, and how they tell medicines apart."],
            ["Each medicine", "The medicine giver says when and how much. You mark the strip. It is read back."],
            ["The whole plan", "Read back once more. It is saved only when the medicine giver says it is right."],
          ].map(([title, body], i) => (
            <li key={title} className="flex gap-3.5 rounded-card border border-line bg-white px-5 py-4">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-soft text-[0.95rem] font-[740] text-teal-deep">{i + 1}</span>
              <p className="text-[0.98rem] leading-relaxed text-muted">
                <span className="font-[680] text-ink">{title}.</span> {body}
              </p>
            </li>
          ))}
        </ol>

        <div>
          {/* The language decides what the page says and what it can understand, so it is asked here too, before Start. */}
          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-[0.98rem] font-[620]">This page speaks and listens in</span>
            <LanguageSwitch />
          </div>
          <p className="mt-1.5 text-[0.88rem] leading-relaxed text-muted">
            The medicine giver should speak this language. It is the language of the whole app: the same switch is at the top right. The patient's own language, for the calls, is asked later.
          </p>

          {needsPin ? (
            <form onSubmit={tryPin} className="mt-7 max-w-[26rem] rounded-card border border-line bg-white px-5 py-4">
              <label htmlFor="counter-pin" className="block text-[1rem] font-[680]">
                Pharmacy PIN
              </label>
              <p className="mt-1 text-[0.9rem] leading-relaxed text-muted">This pharmacy page is in real use: a saved plan makes the patient's phone ring every day. The PIN is with the pharmacy's staff.</p>
              <div className="mt-3 flex gap-2">
                <input
                  id="counter-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    setWrong(null);
                  }}
                  className="min-h-12 min-w-0 flex-1 rounded-full border border-ink/20 bg-white px-5 text-[1.05rem] tracking-[0.2em]"
                />
                <Button type="submit" look="dark" disabled={!pin.trim() || checking} className="shrink-0 px-5">
                  Unlock
                </Button>
              </div>
              {wrong ? (
                <p role="alert" className="mt-2 text-[0.92rem] font-[620] text-danger">
                  {wrong}
                </p>
              ) : null}
            </form>
          ) : (
            <Button onClick={onStart} className="mt-7 min-h-16 px-9 text-[1.15rem]">
              <Icon name="mic" size={23} /> Start
            </Button>
          )}
          <p className="mt-3 text-[0.88rem] text-muted">
            {canListen
              ? "Your browser will ask to use the microphone. You can also speak through Wispr Flow or a voice keyboard, and every question can be answered by tapping or typing."
              : "This page has no microphone here. Speak through Wispr Flow or a voice keyboard: “Tap to speak” puts the cursor in the answer box for it. Every question can also be answered by tapping or typing."}
          </p>
        </div>
      </section>
    </Shell>
  );
}

/** The digits of the number heard so far, in the ten places a number has. */
function NumberSoFar({ digits, onClear }: { digits: string; onClear: () => void }) {
  const half = (from: number) => (
    <span className="flex gap-1">
      {Array.from({ length: 5 }, (_, i) => digits[from + i] ?? "").map((digit, i) => (
        <span key={i} className={`grid h-11 w-8 place-items-center rounded-lg text-[1.3rem] font-[720] tabular-nums ${digit ? "bg-teal-soft text-teal-deep" : "bg-ink/6 text-muted/60"}`}>
          {digit || "·"}
        </span>
      ))}
    </span>
  );
  return (
    <div role="status" className="animate-rise rounded-card border border-line bg-white px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-[0.88rem] font-[620] text-muted">
          Heard {digits.length} of 10 digits. Say the rest.
        </p>
        <button type="button" onClick={onClear} className="rounded-full px-3 py-1.5 text-[0.86rem] font-[620] text-muted hover:bg-ink/6 hover:text-ink">
          Clear and start the number again
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5" aria-label={`Digits heard so far: ${digits.split("").join(" ")}`}>
        {half(0)}
        {half(5)}
      </div>
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-[0.9rem] leading-relaxed text-muted">{children}</p>;
}

function Row({ name, value }: { name: string; value: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{name}</dt>
      <dd className={`min-w-0 break-words font-[620] ${value ? "" : "text-muted/50"}`}>{value ?? "…"}</dd>
    </>
  );
}

/** What the page made of the medicine giver's words, shown before anyone is asked to confirm. */
function Understood({ parsed }: { parsed: ParsedDose }) {
  const slots = SLOTS.filter((slot) => parsed.doses[slot] > 0);
  const pill = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.84rem] font-[620]";
  return (
    <div className="rounded-2xl border border-line bg-white px-4 py-3">
      <p className="text-[0.76rem] font-[680] tracking-[0.07em] text-muted uppercase">Understood so far</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {slots.map((slot) => (
          <span key={slot} className={`${pill} bg-teal-soft text-teal-deep`}>
            {slotLabel(slot)} <span className="font-[760]">{qty(parsed.doses[slot])}</span>
          </span>
        ))}
        {!slots.length ? <span className={`${pill} bg-amber-soft text-amber`}>{parsed.each ? `${qty(parsed.each)} each time · ` : ""}time of day not said</span> : null}
        {parsed.food !== "any" ? <span className={`${pill} bg-paper text-ink/80`}>{parsed.food === "after" ? "After food" : "Before food"}</span> : null}
        <span className={`${pill} bg-paper text-ink/80`}>{parsed.days === null ? `${DEFAULT_DAYS} days (not said)` : `${parsed.days} days`}</span>
      </div>
    </div>
  );
}

/** Medicines that were dictated together: the one the page is on, and the ones still to come. */
function Waiting({ now, queue }: { now?: string; queue: string[] }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-4 py-3">
      <p className="text-[0.76rem] font-[680] tracking-[0.07em] text-muted uppercase">Dictated together · {queue.length} more to come</p>
      {now ? (
        <p className="native mt-2 text-[0.95rem] leading-snug">
          <span className="font-[680] text-teal-deep">Now:</span> “{now}”
        </p>
      ) : null}
      <ol className="mt-2 grid gap-1 text-[0.9rem] leading-snug text-muted">
        {queue.map((words, i) => (
          <li key={`${i}-${words}`} className="native">
            <span className="font-[620]">Then:</span> “{words}”
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Marking the strip, or describing the tablet, in the way the family chose. */
function MarkStep({
  conv,
  draft,
  pack,
  callPack,
  onAnswer,
}: {
  conv: CounterState;
  draft: NonNullable<CounterState["draft"]>;
  pack: Pack;
  callPack: Pack;
  onAnswer: (answer: CounterAnswer, shown: string) => void;
}) {
  const slots = SLOTS.filter((slot) => draft.parsed.doses[slot] > 0);
  const used = (cue: Cue) => clashes(cue, conv.medicines);
  // The words are spoken on the call exactly as given, so they should be in the patient's language.
  const otherLanguage = callPack.code !== pack.code ? ` The calls are in ${callPack.name}, so say it in ${callPack.name}.` : "";

  if (draft.kind === "colour")
    return (
      <div className="grid grid-cols-4 gap-2">
        {COLOURS.map((colour) => {
          const word = pack.hear.colours[colour][0];
          return (
            <button
              key={colour}
              type="button"
              onClick={() => onAnswer({ colour }, word)}
              className="flex flex-col items-center gap-1 rounded-2xl border border-ink/15 bg-white px-1 py-2.5 transition-colors hover:border-teal"
            >
              <span className="size-9 rounded-full border-2" style={{ background: COLOUR_HEX[colour], borderColor: colour === "white" ? "#9aa1ab" : "#fff", boxShadow: "0 0 0 1px #c9ced6" }} />
              <span className="native text-[0.9rem] leading-tight font-[620]">{word}</span>
              <span className="text-[0.72rem] leading-none text-muted">{used({ kind: "colour", value: colour }) ? "used" : " "}</span>
            </button>
          );
        })}
      </div>
    );

  if (draft.kind === "purpose")
    return (
      <>
        <div className="flex flex-wrap gap-2">
          {PURPOSES.map((purpose) => {
            const cue: Cue = { kind: "purpose", value: purpose };
            return (
              <Chip key={purpose} onClick={() => onAnswer({ purpose }, pack.cue(cue, "name"))} className={used(cue) ? "opacity-55" : ""}>
                <span className="native">{pack.cue(cue, "name")}</span>
                {used(cue) ? <span className="text-[0.78rem] font-[520] text-muted">used</span> : null}
              </Chip>
            );
          })}
        </div>
        <Hint>Two medicines for the same thing need different words. Other words work too: the call says them as you do.{otherLanguage}</Hint>
      </>
    );

  if (draft.kind === "look") return <Hint>Use the words the patient would use. The call says them exactly as you do, so keep them short.{otherLanguage}</Hint>;

  // pen lines, rubber bands or a box: the page has said what to do, and waits for "ho gaya"
  if (!draft.cue) return null;
  const swapped = conv.pehchaan === "box" && draft.kind === "lines";
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line bg-white px-4 py-3">
      <div className="flex shrink-0 gap-1">
        {draft.kind === "box" ? slots.map((slot) => <CueMark key={slot} cue={draft.cue!} slot={slot} size={72} />) : <CueMark cue={draft.cue} size={88} />}
      </div>
      <p className="min-w-0 text-[0.9rem] leading-relaxed text-muted">
        {swapped
          ? "This strip has a different number of tablets from the others in its box, so a call could not say one number for the whole box. It gets pen lines instead."
          : draft.kind === "lines"
            ? "Use a black or blue pen, never red. A printed red line already means “prescription only”."
            : draft.kind === "bands"
              ? "Rubber bands can be counted by touch, for a patient who does not see well."
              : "Every strip in a box has the same number of tablets at that time, so the call can say one number for the whole box."}
      </p>
    </div>
  );
}

function SavingCard({ saving, onRetry, onChange }: { saving: Saving; onRetry: () => void; onChange: () => void }) {
  if (saving.status === "failed")
    return (
      <div role="alert" className="animate-rise rounded-card border border-danger/30 bg-danger-soft px-5 py-4">
        <p className="flex items-center gap-2 text-[1.05rem] font-[680] text-danger">
          <Icon name="alert" size={19} /> The plan was not saved
        </p>
        <p className="mt-1.5 text-[0.98rem] text-ink/85">{saving.message}</p>
        <p className="mt-1 text-[0.88rem] text-muted">Nothing you entered is lost.</p>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <Button onClick={onRetry} look="dark">
            <Icon name="refresh" size={17} /> Try again
          </Button>
          <Button onClick={onChange} look="outline">
            Change the plan
          </Button>
        </div>
      </div>
    );
  return (
    <div className="animate-rise rounded-card border border-line bg-white px-5 py-4">
      <p className="text-[1.12rem] font-[640]">Saving the plan…</p>
      <p className="mt-1 text-[0.9rem] text-muted">It was read back and confirmed.</p>
    </div>
  );
}

function SavedLinks({ patientId, onAgain }: { patientId: string; onAgain: () => void }) {
  const door = "group flex items-center gap-4 rounded-card border border-line bg-white px-5 py-5 transition-colors hover:border-teal";
  return (
    <div className="mt-4 grid gap-3">
      <Link to={`/phone/${patientId}`} className={door}>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-teal text-white">
          <Icon name="call" size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.15rem] leading-tight font-[700]">Open the patient's phone</span>
          <span className="mt-0.5 block text-[0.92rem] text-muted">The practice call is ringing there now.</span>
        </span>
        <Icon name="arrow" className="shrink-0 text-teal-deep transition-transform group-hover:translate-x-1" />
      </Link>
      <Link to={`/family/${patientId}`} className={door}>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-teal-soft text-teal-deep">
          <Icon name="family" size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.15rem] leading-tight font-[700]">Open the family view</span>
          <span className="mt-0.5 block text-[0.92rem] text-muted">Today's doses, alerts and the supply.</span>
        </span>
        <Icon name="arrow" className="shrink-0 text-teal-deep transition-transform group-hover:translate-x-1" />
      </Link>
      <Button onClick={onAgain} look="ghost" className="justify-self-start">
        Record another plan
      </Button>
    </div>
  );
}
