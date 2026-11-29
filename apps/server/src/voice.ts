import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LANGUAGES, callSentences, counterSentences, getPack, type LangCode, type Patient, type Plan } from "@dawa/core";
import { config, enabled } from "./config";
import * as sarvam from "./sarvam";
import { activePlan, db } from "./store";

/*
 * The pages' speech, in the calling agent's voice. Every sentence the product says is fixed
 * text from a language pack, so each one is asked of Sarvam once, kept on disk, and served
 * from there after: it is paid for once. The sentences a call or the pharmacy will need are
 * made ahead, so that no sentence waits for Sarvam while someone listens, and none falls
 * back to the browser's own voice halfway through a call.
 */

type Sentence = { text: string; lang: LangCode };

const dir = () => path.join(config.dataDir, "tts");
const fileOf = (text: string, bcp47: string) =>
  path.join(dir(), `${crypto.createHash("sha1").update([config.speech.ttsModel, sarvam.voice(), config.speech.ttsPace, bcp47, text].join("|")).digest("hex")}.wav`);
const made = (s: Sentence) => fs.existsSync(fileOf(s.text, getPack(s.lang).bcp47));

/** Sentences being made now. A page that asks for one of them waits for the same answer. */
const making = new Map<string, Promise<Buffer>>();

/** One sentence as audio: from disk when it was made before, otherwise from Sarvam, once. */
export function audio(text: string, lang?: string): Promise<Buffer> {
  const { bcp47 } = getPack(lang);
  const file = fileOf(text, bcp47);
  if (fs.existsSync(file)) return Promise.resolve(fs.readFileSync(file));
  const already = making.get(file);
  if (already) return already;
  const job = sarvam
    .tts(text, bcp47)
    .then((wav) => {
      fs.mkdirSync(dir(), { recursive: true });
      fs.writeFileSync(file, wav);
      return wav;
    })
    .finally(() => making.delete(file));
  making.set(file, job);
  return job;
}

/**
 * Sarvam allows 60 speech requests a minute for the whole account, and the pages need some of
 * them while this runs. One sentence every second and a half leaves them room.
 */
const GAP_MS = 1500;
const queue: Sentence[] = [];
let running = false;

/** Makes these sentences in the background. `first` puts them ahead of the others: a call is about to need them. */
export function prepare(sentences: Sentence[], opts: { first?: boolean } = {}) {
  if (!enabled.sarvamSpeech) return;
  const missing = sentences.filter((s) => !made(s));
  if (!missing.length) return;
  if (opts.first) queue.unshift(...missing);
  else queue.push(...missing);
  if (!running) void work();
}

async function work() {
  running = true;
  let done = 0;
  let failedInARow = 0;
  while (queue.length) {
    const next = queue.shift()!;
    if (made(next)) continue;
    try {
      await audio(next.text, next.lang);
      done++;
      failedInARow = 0;
    } catch (err) {
      failedInARow++;
      console.warn(`speech: could not make "${next.text.slice(0, 40)}…": ${(err as Error).message}`);
      // Sarvam is out of reach or refusing. Each sentence is still made when it is first said.
      if (failedInARow >= 3) queue.length = 0;
    }
    if (queue.length) await new Promise((resolve) => setTimeout(resolve, GAP_MS));
  }
  running = false;
  if (done) console.log(`speech: ${done} sentence${done === 1 ? "" : "s"} made ahead, in the calling agent's voice`);
}

/** Every sentence this patient's calls can say, in the patient's language. */
export const callSentencesOf = (patient: Patient, plan: Plan): Sentence[] =>
  callSentences(patient, plan, getPack(patient.language)).map((text) => ({ text, lang: patient.language }));

/** The pharmacy's fixed questions in each language, and every call of every plan in force. */
export function prepareAll() {
  const sentences: Sentence[] = [];
  for (const patient of db.patients) {
    const plan = activePlan(patient.id);
    if (plan) sentences.push(...callSentencesOf(patient, plan));
  }
  for (const lang of LANGUAGES) sentences.push(...counterSentences(getPack(lang)).map((text) => ({ text, lang })));
  prepare(sentences);
}
