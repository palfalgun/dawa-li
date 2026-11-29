import type { Colour, Cue, Purpose, Slot } from "../types";
import type { Pack } from "./types";
import { hi } from "./hi";

/*
 * English. Used three ways: as a call language, as the English line shown under every Hindi
 * sentence on screen, and to sort the English transcripts a calling service may send back.
 */

const COUNT: Record<number, string> = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
const SLOT: Record<Slot, string> = { morning: "morning", afternoon: "afternoon", night: "night" };
const SLOT_AT: Record<Slot, string> = { morning: "in the morning", afternoon: "in the afternoon", night: "at night" };

const PURPOSE: Record<Purpose, string> = {
  sugar: "sugar",
  bp: "BP",
  thyroid: "thyroid",
  heart: "heart",
  gas: "gas",
  cholesterol: "cholesterol",
  pain: "pain",
  vitamin: "strength",
};

const count = (n: number) => COUNT[n] ?? String(n);
const plural = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? "" : "s"}`;

function cue(c: Cue, form: "name" | "from", slot?: Slot): string {
  const n = Number(c.value) || 1;
  const lead = form === "from" ? "from " : "";
  switch (c.kind) {
    case "lines":
      return `${lead}the strip with ${plural(n, "line")}`;
    case "bands":
      return `${lead}the strip with ${plural(n, "rubber band")}`;
    case "colour":
      return `${lead}the strip with the ${c.value as Colour} mark`;
    case "box":
      return `${lead}the ${slot ? SLOT[slot] : "medicine"} box`;
    case "purpose":
      return `the ${PURPOSE[c.value as Purpose] ?? c.value} tablet`;
    case "look":
      return c.value;
  }
}

const tablets = (q: number) =>
  q === 0.5 ? "half a tablet" : q === 1 ? "one tablet" : q === 1.5 ? "one and a half tablets" : q === 2.5 ? "two and a half tablets" : `${COUNT[q] ?? String(q)} tablets`;

const food = (f: "before" | "after" | "any") => (f === "after" ? "after food" : f === "before" ? "before food" : "");

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const en: Pack = {
  code: "en",
  bcp47: "en-IN",
  name: "English",
  nativeName: "English",
  sarvamLanguage: "English",

  count,
  tablets,
  slot: (s, form = "plain") => (form === "at" ? SLOT_AT[s] : SLOT[s]),
  food,
  cue,

  call: {
    hello: "Hello.",
    intro: "I am a computer helper that reminds you about your medicines. Your family set me up.",
    timeNow: {
      morning: "It is 8 in the morning, time for your medicine.",
      afternoon: "It is 2 in the afternoon, time for your medicine.",
      night: "It is 9 at night, time for your medicine.",
    },
    doseCount: (n, give = false) => `There are ${count(n)} medicines to ${give ? "give" : "take"} now.`,
    dose(c, slot, qty, f, place = { nth: 0, of: 1, give: false }) {
      const tail = food(f) ? `, ${food(f)}` : "";
      // Alone, the sentence says what to do: "Take one tablet from ...". Among others the
      // count before them said it, and they run on: "One tablet from ... And one from ... as well."
      const alone = place.of <= 1;
      const later = place.nth > 0;
      // only the last one is joined on with "and"
      const last = later && place.nth === place.of - 1;
      const verb = place.give ? "give" : "take";
      if (c.kind === "look" || c.kind === "purpose") {
        const name = cue(c, "name", slot);
        if (alone) return `${cap(name)}: ${verb} ${tablets(qty)}${tail}.`;
        if (!later) return `${cap(name)}: ${tablets(qty)}${tail}.`;
        return last ? `And ${name} as well: ${tablets(qty)}${tail}.` : `${cap(name)} as well: ${tablets(qty)}${tail}.`;
      }
      const from = cue(c, "from", slot);
      if (alone) return `${cap(verb)} ${tablets(qty)} ${from}${tail}.`;
      if (!later) return `${cap(tablets(qty))} ${from}${tail}.`;
      return last ? `And ${tablets(qty)} ${from} as well${tail}.` : `${cap(tablets(qty))} ${from} as well${tail}.`;
    },
    boxDose(slot, strips, qty, f, give = false) {
      const tail = food(f) ? `, ${food(f)}` : "";
      const verb = give ? "Give" : "Take";
      return strips > 1 ? `${verb} ${tablets(qty)} from each strip in the ${SLOT[slot]} box${tail}.` : `${verb} ${tablets(qty)} from the ${SLOT[slot]} box${tail}.`;
    },
    ask: "Did you take your medicine?",
    yes: "Very good. Please take care. Goodbye.",
    later: "That is all right. I will call again in half an hour.",
    repeatLead: "Of course. I will say it again.",
    unwell: "Please do not worry. I am telling your family right now. Do see a doctor.",
    unclear: "Sorry, I could not hear that clearly. If you have taken your medicine, say yes.",
    giveUp: "That is all right. I will call again later.",
    practiceIntro: "First, let us practise finding your medicines.",
    practiceAsk: (c, slot) => `Pick up ${cue(c, "name", slot)}. Say yes when you have it.`,
    practiceOk: "Very good.",
    practiceDone: "You found every medicine. I will call at medicine time. Thank you.",
    practiceFail: "That is all right. I will tell your family.",
    helperLead: (label, slot) => `It is time for ${label}'s ${SLOT[slot]} medicine.`,
    helperAsk: "Have you given it?",
  },

  counter: {
    askPhone: "Say the patient's mobile number.",
    phoneSoFar: (digits) => `${digits.split("").join(" ")}. Go on.`,
    confirmPhone: (digits) => `${digits.split("").join(" ")}. Is that right?`,
    askLanguage: "Which language does the patient speak?",
    askPehchaan: "How does the patient recognise medicines?",
    askFirstMedicine: "Now let the medicine giver speak. When and how much is the first medicine?",
    askNextMedicine: "When and how much is the next medicine?",
    askTime: "Morning, afternoon or night? When should it be taken?",
    thisMedicine(doses, f) {
      const slots = (Object.keys(doses) as Slot[]).filter((s) => doses[s] > 0);
      return `This medicine: ${slots.map((s) => `${tablets(doses[s])} ${SLOT_AT[s]}`).join(", ")}${food(f) ? `, ${food(f)}` : ""}.`;
    },
    mark(c, slots) {
      const n = Number(c.value) || 1;
      if (c.kind === "lines") return `Draw ${plural(n, "line")} on this strip. Say "done" when you have.`;
      if (c.kind === "bands") return `Put ${plural(n, "rubber band")} on this strip. Say "done" when you have.`;
      if (c.kind === "box") return `Put this strip in the ${slots.map((s) => SLOT[s]).join(" and ")} box. Say "done" when you have.`;
      return `Say "done" when you have.`;
    },
    askColour: "Put a colour mark on this strip. Which colour did you use?",
    askLook: "What does this tablet look like? For example: small white tablet.",
    askPurpose: "What is this medicine for? For example: sugar or BP.",
    clash: "That is the same as an earlier medicine. Please give a different one.",
    confirmMedicine: (readBack) => `${readBack} Is that right?`,
    askMore: "Is there another medicine?",
    finalIntro: (n) => `Here is the full plan: ${plural(n, "medicine")}.`,
    finalConfirm: "Medicine giver, is everything right?",
    saved: "The plan is saved. A practice call will now go to the patient's phone.",
    notUnderstood: "I did not understand. Please say it again.",
    readBack(med) {
      const slots = (Object.keys(med.doses) as Slot[]).filter((s) => med.doses[s] > 0);
      const parts = slots.map((s) => `${tablets(med.doses[s])} ${SLOT_AT[s]}`).join(", ");
      const tail = food(med.food) ? `, ${food(med.food)}` : "";
      const days = `${med.days} days of medicine.`;
      if (med.cue.kind === "box")
        return `This medicine: ${parts}${tail}. It goes in the ${slots.map((s) => SLOT[s]).join(" and ")} box. ${days}`;
      return `${cap(cue(med.cue, "name", slots[0]))}: ${parts}${tail}. ${days}`;
    },
  },

  family: {
    missed: (label, slot) => `${label} did not say yes for the ${SLOT[slot]} medicine.`,
    noAnswer: (label, slot) => `${label} did not pick up the ${SLOT[slot]} medicine call.`,
    unwell: (label) => `${label} said on the call that they feel unwell. Talk to them now and see a doctor.`,
    refill: (label, days) => `${label}'s medicine runs out in ${days} days. Please buy more.`,
    practiceFailed: (label) => `${label} could not find a medicine on the practice call. Sit with them once and show it.`,
  },

  chips: {
    yes: "Yes",
    later: "Not now",
    repeat: "What?",
    unwell: "I feel dizzy",
    confirm: "That's right",
    reject: "Wrong",
    done: "Done",
    noMore: "No more",
  },

  hear: {
    yes: ["yes", "yeah", "yep", "yup", "i took", "i have taken", "i've taken", "taken", "took it", "took", "i did", "done", "ok", "okay"],
    later: [
      "no", "nope", "not", "not yet", "not now", "later", "wait", "i will", "i'll take", "will take", "haven't", "have not", "didn't", "did not",
      "not taken", "going to", "in a while", "after food", "after eating",
    ],
    repeat: ["what", "which", "which one", "repeat", "again", "say again", "pardon", "sorry", "didn't hear", "did not hear", "can't hear", "cannot hear", "didn't understand", "did not understand",
      // Picking up the phone is not an answer: "hello?", "yes, speaking", "yes, go ahead".
      "hello", "hallo", "who", "who is this", "speaking", "go ahead", "go on", "tell me", "listening"],
    unwell: [
      "dizzy", "dizziness", "vomit", "vomiting", "pain", "chest", "fell", "fall", "fallen", "unwell", "sick", "weak", "weakness", "breath", "breathless",
      "faint", "fainted", "sweating", "not feeling well", "feeling bad", "feel bad", "took twice", "taken twice", "took it twice", "taken it twice", "twice", "two times", "took two", "double", "wrong tablet", "wrong medicine", "too many",
    ],
    confirm: ["that's right", "thats right", "right", "correct", "yes", "yeah", "ok", "okay", "sahi hai", "sahi", "yep", "yup", "perfect", "all good"],
    // "not correct", "that isn't right", "not okay" must never count as a yes
    reject: ["wrong", "no", "not right", "incorrect", "galat", "not", "isn't", "isnt", "nope"],
    done: ["done", "ok", "okay", "yes", "finished", "ho gaya", "marked", "drawn"],
    noMore: ["no", "no more", "that's all", "thats all", "nothing else", "done", "bas", "that is all", "that's it", "none"],
    slots: {
      morning: ["morning", "breakfast", "am"],
      afternoon: ["afternoon", "noon", "lunch", "midday"],
      night: ["night", "evening", "bedtime", "dinner", "pm"],
    },
    // English number words, plus the Hindi ones a medicine giver mixes in.
    phone: hi.hear.phone,
    numbers: { ...hi.hear.numbers },
    food: {
      after: ["after food", "after meal", "after meals", "after eating", "after breakfast", "after dinner", "after lunch", "khane ke baad", "after a meal"],
      before: ["before food", "before meal", "before meals", "before eating", "empty stomach", "before breakfast", "khali pet"],
    },
    times: ["times", "time", "baar"],
    units: {
      day: ["day", "days", "din"],
      week: ["week", "weeks"],
      month: ["month", "months", "mahine"],
    },
    colours: {
      red: ["red", "laal"],
      blue: ["blue", "neela"],
      green: ["green", "hara"],
      yellow: ["yellow", "peela"],
      black: ["black", "kaala"],
      white: ["white", "safed"],
      pink: ["pink", "gulabi"],
      orange: ["orange", "narangi"],
    },
    purposes: {
      sugar: ["sugar", "diabetes", "diabetic"],
      bp: ["bp", "b p", "blood pressure", "pressure"],
      thyroid: ["thyroid"],
      heart: ["heart"],
      gas: ["gas", "acidity"],
      cholesterol: ["cholesterol"],
      pain: ["pain"],
      vitamin: ["vitamin", "vitamins", "strength"],
    },
    cueKinds: {
      lines: ["line", "lines", "count", "counting"],
      colour: ["colour", "color", "colours", "colors"],
      bands: ["rubber", "band", "bands", "touch"],
      box: ["box", "boxes"],
      look: ["look", "looks", "shape", "size", "appearance"],
      purpose: ["purpose", "disease", "illness", "what it is for"],
      helper: ["someone else", "helper", "wife", "husband", "caregiver", "daughter", "son", "i give"],
    },
    languages: {
      hi: ["hindi"],
      en: ["english"],
    },
  },
};
