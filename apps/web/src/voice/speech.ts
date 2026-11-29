/*
 * Speaking and listening in the browser, with three levels:
 *
 *   1. Sarvam, through our server, when SARVAM_API_KEY is set (best for Indian languages)
 *   2. The browser's own speech (Chrome and Edge), free and with no key
 *   3. Nothing: the page shows captions and takes taps or typing instead
 *
 * Every question can also be answered by tapping or typing, so a missing microphone never
 * blocks the flow.
 */

type RecognitionResult = { isFinal: boolean; 0: { transcript: string; confidence: number } };
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognitionCtor(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

let useSarvam = false;
/**
 * When two requests in a row to hear through Sarvam have failed, the browser's own listening
 * takes over for a minute. Then Sarvam is tried again: a weak connection comes and goes.
 */
const SARVAM_REST_MS = 60_000;
let sarvamEarBackAt = 0;
let sarvamEarMisses = 0;
/** Called once the server has said which keys are set. */
export function configureSpeech(opts: { sarvam: boolean }) {
  useSarvam = opts.sarvam;
  sarvamEarBackAt = 0;
  sarvamEarMisses = 0;
}

export type Engine = "sarvam" | "browser" | "none";

export function engines(): { listen: Engine; speak: Engine } {
  const mic = Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
  return {
    // With no other way to listen, Sarvam is tried every time, resting or not.
    listen: useSarvam && mic && (Date.now() >= sarvamEarBackAt || !recognitionCtor()) ? "sarvam" : recognitionCtor() ? "browser" : "none",
    speak: useSarvam ? "sarvam" : "speechSynthesis" in window ? "browser" : "none",
  };
}

/**
 * A request to our server that is given up after a while, or when the page moves on. Null
 * when it did not come back: a server that never answers must not hold the conversation.
 */
async function ask(url: string, init: RequestInit, ms: number, signal?: AbortSignal): Promise<Response | null> {
  const control = new AbortController();
  const stop = () => control.abort();
  const timer = window.setTimeout(stop, ms);
  signal?.addEventListener("abort", stop);
  try {
    return await fetch(url, { ...init, signal: control.signal });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
/** The server gives Sarvam about twelve seconds. Longer than that, and the answer is not coming. */
const SPEECH_REQUEST_MS = 14_000;
/** Speech needs few bits. A small recording gets through a weak connection where a large one stalls. */
const RECORDING_BITS_PER_SECOND = 24_000;

/* ---------- speaking ---------- */

let playing: HTMLAudioElement | null = null;
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  // Chrome loads its voices late; asking early means they are ready by the first sentence.
  window.speechSynthesis.getVoices();
}

export function stopSpeaking() {
  playing?.pause();
  playing = null;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

function speakInBrowser(text: string, bcp47: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) return resolve();
    const synth = window.speechSynthesis;
    const utter = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    const base = bcp47.split("-")[0];
    const voice = voices.find((v) => v.lang === bcp47) ?? voices.find((v) => v.lang.startsWith(base));
    if (voice) utter.voice = voice;
    utter.lang = bcp47;
    utter.rate = 0.9;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(guard);
      resolve();
    };
    // Chrome sometimes never fires "end". Never let a call hang on that.
    const guard = window.setTimeout(done, Math.max(2500, text.length * 140));
    utter.onend = done;
    utter.onerror = done;
    signal?.addEventListener("abort", () => {
      synth.cancel();
      done();
    });
    synth.speak(utter);
  });
}

/** What a page may ask of one sentence. */
export interface SpeakOptions {
  /** Play it the way a phone line carries a voice. For the phone on the screen. */
  phoneLine?: boolean;
}

/** A real call leaves about this much between two sentences. Without it the sentences run into each other. */
const AFTER_SENTENCE_MS = 250;

let line: AudioContext | null = null;

/**
 * Makes a sentence sound the way a phone line carries it: little below 300 Hz, softer above
 * 2.4 kHz, almost nothing above 4 kHz. The numbers were fitted to the recording of a real
 * call, so the phone on the screen sounds like the patient's own phone and not like a
 * loudspeaker. The same voice speaks either way.
 */
async function throughPhoneLine(audio: HTMLAudioElement): Promise<void> {
  try {
    line ??= new AudioContext();
    // A browser holds a new audio context still until the page is touched, and then this never
    // answers. A sentence must not wait for it, nor play into a context that is standing still.
    await Promise.race([line.resume(), new Promise((resolve) => window.setTimeout(resolve, 200))]);
    if (line.state !== "running") return;
    const context = line;
    const filter = (type: BiquadFilterType, hz: number, dB?: number) => {
      const node = context.createBiquadFilter();
      node.type = type;
      node.frequency.value = hz;
      // a shelf takes its size in dB; a pass filter with Q at -3 dB has no bump at its edge
      if (dB === undefined) node.Q.value = -3;
      else node.gain.value = dB;
      return node;
    };
    const louder = context.createGain();
    louder.gain.value = 1.25;
    const chain = [filter("highpass", 300), filter("highshelf", 2400, -8), filter("lowpass", 3600), filter("lowpass", 4200), louder];
    chain.forEach((node, i) => node.connect(chain[i + 1] ?? context.destination));
    context.createMediaElementSource(audio).connect(chain[0]);
  } catch {
    // no such thing in this browser: the sentence plays as it is
  }
}

async function speakWithSarvam(text: string, lang: string, signal?: AbortSignal, opts: SpeakOptions = {}): Promise<boolean> {
  try {
    const res = await ask("/api/voice/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang }) }, SPEECH_REQUEST_MS, signal);
    if (!res?.ok) return false;
    const url = URL.createObjectURL(await res.blob());
    const audio = new Audio(url);
    if (opts.phoneLine) await throughPhoneLine(audio);
    await new Promise<void>((resolve) => {
      playing = audio;
      const done = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      audio.onended = done;
      audio.onerror = done;
      signal?.addEventListener("abort", () => {
        audio.pause();
        done();
      });
      audio.play().catch(done);
    });
    if (!signal?.aborted) await new Promise((resolve) => window.setTimeout(resolve, AFTER_SENTENCE_MS));
    return true;
  } catch {
    return false;
  }
}

/** Says one sentence and resolves when it has finished. `lang` is "hi", `bcp47` is "hi-IN". */
export async function speak(text: string, lang: string, bcp47: string, signal?: AbortSignal, opts?: SpeakOptions): Promise<void> {
  if (signal?.aborted || !text) return;
  if (useSarvam && (await speakWithSarvam(text, lang, signal, opts))) return;
  if (signal?.aborted) return;
  await speakInBrowser(text, bcp47, signal);
}

/* ---------- listening ---------- */

export interface Heard {
  text: string;
  /** 0 to 1, when the recogniser gives one. */
  confidence?: number;
}

function listenInBrowser(bcp47: string, maxMs: number, signal?: AbortSignal): Promise<Heard | null> {
  return new Promise((resolve) => {
    const Ctor = recognitionCtor();
    if (!Ctor) return resolve(null);
    const rec = new Ctor();
    rec.lang = bcp47;
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let result: Heard | null = null;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => rec.stop(), maxMs);
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) result = { text: r[0].transcript.trim(), confidence: r[0].confidence || undefined };
      }
    };
    rec.onerror = () => done();
    rec.onend = () => done();
    signal?.addEventListener("abort", () => {
      rec.abort();
      done();
    });
    try {
      rec.start();
    } catch {
      done();
    }
  });
}

/** What a page may ask of one round of listening. Everything is optional. */
export interface ListenOptions {
  /** How long a pause ends the answer. A phone number said in two halves needs a longer one. */
  pauseMs?: number;
  /** How long to wait for the first word before giving up. */
  waitMs?: number;
  /** How loud the microphone is, 0 to 1, many times a second. Only when Sarvam listens. */
  onLevel?: (level: number) => void;
  /** The microphone has closed and the words are being worked out. Only when Sarvam listens. */
  onWorking?: () => void;
  /** Something was said, but it could not be read: the speech service did not answer. */
  onUnread?: () => void;
}

const PAUSE_MS = 1100;
const WAIT_MS = 5000;
/** Quieter than this is never speech, however quiet the room. */
const QUIETEST_SPEECH = 0.008;
/** Speech is at least this many times louder than the room it is in. */
const ABOVE_ROOM = 3;
/** The loudest a room is taken to be. In a louder one the page records to the end of its time. */
const LOUDEST_ROOM = 0.02;
/** The first moments only measure the room: nobody has started to answer yet. */
const MEASURE_ROOM_MS = 250;
/** With no way to measure loudness, the page records this long and lets Sarvam say what was said. */
const UNMEASURED_MS = 7000;

/**
 * Records until the speaker pauses, then sends the audio to Sarvam through our server.
 * A microphone can be quiet and a room can be loud, so "speech" is whatever is clearly
 * louder than the room was a moment ago, not louder than one fixed number.
 */
async function listenWithSarvam(lang: string, maxMs: number, signal?: AbortSignal, opts: ListenOptions = {}): Promise<Heard | null> {
  const pauseMs = opts.pauseMs ?? PAUSE_MS;
  const waitMs = Math.min(maxMs, opts.waitMs ?? WAIT_MS);
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (signal?.aborted) return null;
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: RECORDING_BITS_PER_SECOND });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    context = new AudioContext();
    // A browser can hold a new audio context still until the page is touched. Then nothing can be measured.
    await context.resume().catch(() => undefined);
    const measured = context.state === "running";
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);

    const spoke = await new Promise<boolean>((resolve) => {
      const started = Date.now();
      let heardSpeech = !measured;
      let quietSince = started;
      // how loud the room is while nobody speaks
      let room = LOUDEST_ROOM;
      recorder.start();
      const timer = window.setInterval(() => {
        const elapsed = Date.now() - started;
        let over = elapsed > maxMs || Boolean(signal?.aborted);
        if (!measured) over ||= elapsed > Math.min(maxMs, UNMEASURED_MS);
        else {
          analyser.getFloatTimeDomainData(samples);
          const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
          opts.onLevel?.(Math.min(1, level / 0.12));
          const speech = Math.max(QUIETEST_SPEECH, Math.min(room, LOUDEST_ROOM) * ABOVE_ROOM);
          if (elapsed < MEASURE_ROOM_MS) room = Math.min(room, level);
          else if (level > speech) {
            heardSpeech = true;
            quietSince = Date.now();
          }
          // the room follows a fall at once and a rise slowly, and only while nobody speaks
          else room = level < room ? level : room + (level - room) * 0.05;
          over ||= heardSpeech ? Date.now() - quietSince > pauseMs : elapsed > waitMs;
        }
        if (over) {
          window.clearInterval(timer);
          recorder.onstop = () => resolve(heardSpeech && !signal?.aborted);
          recorder.stop();
        }
      }, 50);
    });
    opts.onLevel?.(0);
    if (!spoke) return null;
    opts.onWorking?.();
    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    const res = await ask(`/api/voice/stt?lang=${encodeURIComponent(lang)}`, { method: "POST", headers: { "content-type": blob.type }, body: blob }, SPEECH_REQUEST_MS, signal);
    if (signal?.aborted) return null;
    if (!res?.ok) {
      // Sarvam is refusing, or cannot be reached. Once can be a busy moment; twice in a row,
      // and the browser's own listening takes over for a while.
      if (++sarvamEarMisses >= 2) sarvamEarBackAt = Date.now() + SARVAM_REST_MS;
      opts.onUnread?.();
      return null;
    }
    sarvamEarMisses = 0;
    const data = (await res.json()) as { text?: string };
    return data.text?.trim() ? { text: data.text.trim() } : null;
  } catch {
    return null;
  } finally {
    opts.onLevel?.(0);
    stream?.getTracks().forEach((t) => t.stop());
    void context?.close();
  }
}

/** Listens for one answer. Resolves with null on silence, or when listening is not possible. */
export async function listen(lang: string, bcp47: string, maxMs = 7000, signal?: AbortSignal, opts?: ListenOptions): Promise<Heard | null> {
  if (signal?.aborted) return null;
  const engine = engines().listen;
  if (engine === "sarvam") return listenWithSarvam(lang, maxMs, signal, opts);
  if (engine === "browser") return listenInBrowser(bcp47, maxMs, signal);
  return null;
}

/* ---------- a ringtone, made in the browser ---------- */

export function ringtone(): () => void {
  let stopped = false;
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext();
  } catch {
    return () => {};
  }
  const beep = (at: number, freq: number) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.38);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.4);
  };
  const loop = () => {
    if (stopped || !ctx) return;
    const t = ctx.currentTime;
    beep(t, 880);
    beep(t + 0.45, 1100);
    window.setTimeout(loop, 1800);
  };
  loop();
  return () => {
    stopped = true;
    void ctx?.close();
  };
}
