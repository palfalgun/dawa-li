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
/** Called once the server has said which keys are set. */
export function configureSpeech(opts: { sarvam: boolean }) {
  useSarvam = opts.sarvam;
}

export type Engine = "sarvam" | "browser" | "none";

export function engines(): { listen: Engine; speak: Engine } {
  const mic = Boolean(navigator.mediaDevices?.getUserMedia);
  return {
    listen: useSarvam && mic ? "sarvam" : recognitionCtor() ? "browser" : "none",
    speak: useSarvam ? "sarvam" : "speechSynthesis" in window ? "browser" : "none",
  };
}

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

async function speakWithSarvam(text: string, lang: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch("/api/voice/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang }), signal });
    if (!res.ok) return false;
    const url = URL.createObjectURL(await res.blob());
    await new Promise<void>((resolve) => {
      const audio = new Audio(url);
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
    return true;
  } catch {
    return false;
  }
}

/** Says one sentence and resolves when it has finished. `lang` is "hi", `bcp47` is "hi-IN". */
export async function speak(text: string, lang: string, bcp47: string, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted || !text) return;
  if (useSarvam && (await speakWithSarvam(text, lang, signal))) return;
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

/** Records until the speaker pauses, then sends the audio to Sarvam through our server. */
async function listenWithSarvam(lang: string, maxMs: number, signal?: AbortSignal): Promise<Heard | null> {
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);

    const spoke = await new Promise<boolean>((resolve) => {
      const started = Date.now();
      let heardSpeech = false;
      let quietSince = Date.now();
      recorder.start();
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
        const elapsed = Date.now() - started;
        if (level > 0.02) {
          heardSpeech = true;
          quietSince = Date.now();
        }
        const pauseAfterSpeech = heardSpeech && Date.now() - quietSince > 1000;
        const nothingSaid = !heardSpeech && elapsed > Math.min(maxMs, 5000);
        if (pauseAfterSpeech || nothingSaid || elapsed > maxMs || signal?.aborted) {
          window.clearInterval(timer);
          recorder.onstop = () => resolve(heardSpeech && !signal?.aborted);
          recorder.stop();
        }
      }, 80);
    });
    if (!spoke) return null;
    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    const res = await fetch(`/api/voice/stt?lang=${encodeURIComponent(lang)}`, { method: "POST", headers: { "content-type": blob.type }, body: blob });
    if (!res.ok) return null;
    const data = (await res.json()) as { text?: string };
    return data.text?.trim() ? { text: data.text.trim() } : null;
  } catch {
    return null;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    void context?.close();
  }
}

/** Listens for one answer. Resolves with null on silence, or when listening is not possible. */
export async function listen(lang: string, bcp47: string, maxMs = 7000, signal?: AbortSignal): Promise<Heard | null> {
  if (signal?.aborted) return null;
  const engine = engines().listen;
  if (engine === "sarvam") return listenWithSarvam(lang, maxMs, signal);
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
