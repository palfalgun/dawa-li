import type { Colour, Cue, Purpose, Slot } from "../types";
import type { Pack } from "./types";

/* Hindi. Sentences are short and slow on purpose: the listener is old and on a keypad phone. */

const COUNT: Record<number, string> = { 1: "एक", 2: "दो", 3: "तीन", 4: "चार", 5: "पाँच" };
const SLOT: Record<Slot, string> = { morning: "सुबह", afternoon: "दोपहर", night: "रात" };
const SLOT_AT: Record<Slot, string> = { morning: "सुबह", afternoon: "दोपहर को", night: "रात को" };

/** [standing alone, before "se"] */
const COLOUR: Record<Colour, [string, string]> = {
  red: ["लाल", "लाल"],
  blue: ["नीला", "नीले"],
  green: ["हरा", "हरे"],
  yellow: ["पीला", "पीले"],
  black: ["काला", "काले"],
  white: ["सफ़ेद", "सफ़ेद"],
  pink: ["गुलाबी", "गुलाबी"],
  orange: ["नारंगी", "नारंगी"],
};

const PURPOSE: Record<Purpose, string> = {
  sugar: "शुगर",
  bp: "बीपी",
  thyroid: "थायराइड",
  heart: "दिल",
  gas: "गैस",
  cholesterol: "कोलेस्ट्रॉल",
  pain: "दर्द",
  vitamin: "ताक़त",
};

const count = (n: number) => COUNT[n] ?? String(n);

function cue(c: Cue, form: "name" | "from", slot?: Slot): string {
  const n = Number(c.value) || 1;
  switch (c.kind) {
    case "lines":
      return form === "name" ? `${count(n)} लकीर वाला पत्ता` : `${count(n)} लकीर वाले पत्ते से`;
    case "bands":
      return form === "name" ? `${count(n)} रबर बैंड वाला पत्ता` : `${count(n)} रबर बैंड वाले पत्ते से`;
    case "colour": {
      const word = COLOUR[c.value as Colour] ?? [c.value, c.value];
      return form === "name" ? `${word[0]} निशान वाला पत्ता` : `${word[1]} निशान वाले पत्ते से`;
    }
    case "box":
      return form === "name" ? `${slot ? SLOT[slot] : "दवा"} वाला डिब्बा` : `${slot ? SLOT[slot] : "दवा"} वाले डिब्बे से`;
    case "purpose":
      return `${PURPOSE[c.value as Purpose] ?? c.value} की गोली`;
    case "look":
      return c.value;
  }
}

const tablets = (q: number) =>
  q === 0.5 ? "आधी गोली" : q === 1.5 ? "डेढ़ गोली" : `${COUNT[q] ?? String(q)} गोली`;

const food = (f: "before" | "after" | "any") => (f === "after" ? "खाने के बाद" : f === "before" ? "खाने से पहले" : "");

export const hi: Pack = {
  code: "hi",
  bcp47: "hi-IN",
  name: "Hindi",
  nativeName: "हिन्दी",
  sarvamLanguage: "Hindi",

  count,
  tablets,
  slot: (s, form = "plain") => (form === "at" ? SLOT_AT[s] : SLOT[s]),
  food,
  cue,

  call: {
    hello: "नमस्ते।",
    intro: "मैं दवा याद दिलाने वाला कंप्यूटर सहायक हूँ। आपके परिवार ने मुझे लगाया है।",
    timeNow: {
      morning: "सुबह के आठ बजे हैं।",
      afternoon: "दोपहर के दो बजे हैं।",
      night: "रात के नौ बजे हैं।",
    },
    dose(c, slot, qty, f) {
      const tail = food(f) ? `, ${food(f)}` : "";
      // "ek lakeer wale patte se ek goli" or "sugar ki goli, ek goli"
      return c.kind === "look" || c.kind === "purpose"
        ? `${cue(c, "name", slot)}, ${tablets(qty)}${tail}।`
        : `${cue(c, "from", slot)} ${tablets(qty)}${tail}।`;
    },
    boxDose(slot, strips, qty, f) {
      const tail = food(f) ? `, ${food(f)}` : "";
      return strips > 1
        ? `${SLOT[slot]} वाले डिब्बे के हर पत्ते से ${tablets(qty)}${tail}।`
        : `${SLOT[slot]} वाले डिब्बे से ${tablets(qty)}${tail}।`;
    },
    ask: "दवा ली?",
    yes: "बहुत अच्छा। धन्यवाद।",
    later: "ठीक है। आधे घंटे में फिर फ़ोन आएगा।",
    repeatLead: "फिर से सुनिए।",
    unwell: "आपके परिवार को ख़बर दी जा रही है। डॉक्टर को दिखाइए।",
    unclear: "दवा ले ली हो तो हाँ बोलिए।",
    giveUp: "ठीक है। थोड़ी देर में फिर फ़ोन आएगा।",
    practiceIntro: "पहले दवा पहचानने का अभ्यास करते हैं।",
    practiceAsk: (c, slot) => `${cue(c, "name", slot)} हाथ में उठाइए। मिल जाए तो हाँ बोलिए।`,
    practiceOk: "बहुत अच्छा।",
    practiceDone: "आपने सब दवा पहचान ली। अब दवा के समय फ़ोन आएगा। धन्यवाद।",
    practiceFail: "कोई बात नहीं। आपके परिवार को बताया जा रहा है।",
    helperLead: (label, slot) => `${label} को ${SLOT[slot]} की दवा दे दीजिए।`,
    helperAsk: "दवा दे दी?",
  },

  counter: {
    askPhone: "मरीज़ का मोबाइल नंबर बोलिए।",
    confirmPhone: (digits) => `${digits.split("").join(" ")}। सही है?`,
    askLanguage: "मरीज़ कौन सी भाषा बोलते हैं?",
    askPehchaan: "मरीज़ दवा कैसे पहचानते हैं?",
    askFirstMedicine: "अब दवा देने वाले को बोलने दीजिए। पहली दवा कब और कितनी लेनी है?",
    askNextMedicine: "अगली दवा कब और कितनी लेनी है?",
    askTime: "सुबह, दोपहर या रात? कब लेनी है?",
    mark(c, slots) {
      const n = Number(c.value) || 1;
      if (c.kind === "lines") return `इस पत्ते पर ${count(n)} लकीर खींचिए। हो जाए तो "हो गया" बोलिए।`;
      if (c.kind === "bands") return `इस पत्ते पर ${count(n)} रबर बैंड लगाइए। हो जाए तो "हो गया" बोलिए।`;
      if (c.kind === "box") return `इस पत्ते को ${slots.map((s) => SLOT[s]).join(" और ")} वाले डिब्बे में रखिए। हो जाए तो "हो गया" बोलिए।`;
      return `हो जाए तो "हो गया" बोलिए।`;
    },
    askColour: "इस पत्ते पर रंग का निशान लगाइए। कौन सा रंग लगाया?",
    askLook: "यह गोली कैसी दिखती है? जैसे: छोटी सफ़ेद गोली।",
    askPurpose: "यह किस चीज़ की दवा है? जैसे: शुगर या बीपी।",
    clash: "यह पहचान पहले वाली दवा जैसी है। कोई और पहचान बताइए।",
    confirmMedicine: (readBack) => `${readBack} सही है?`,
    askMore: "और दवा है?",
    finalIntro: (n) => `पूरी योजना सुनिए। कुल ${count(n)} दवा।`,
    finalConfirm: "दवा देने वाले बताइए, सब सही है?",
    saved: "योजना सेव हो गई। अब मरीज़ के फ़ोन पर अभ्यास का फ़ोन जाएगा।",
    notUnderstood: "समझ नहीं आया। फिर से बोलिए।",
    readBack(med) {
      const slots = (Object.keys(med.doses) as Slot[]).filter((s) => med.doses[s] > 0);
      const parts = slots.map((s) => `${SLOT_AT[s]} ${tablets(med.doses[s])}`).join(", ");
      const tail = food(med.food) ? `, ${food(med.food)}` : "";
      const days = `${med.days} दिन की दवा।`;
      if (med.cue.kind === "box")
        return `यह दवा: ${parts}${tail}। ${slots.map((s) => SLOT[s]).join(" और ")} वाले डिब्बे में। ${days}`;
      return `${cue(med.cue, "name", slots[0])}: ${parts}${tail}। ${days}`;
    },
  },

  family: {
    missed: (label, slot) => `${label} ने ${SLOT[slot]} की दवा के लिए हाँ नहीं कहा।`,
    noAnswer: (label, slot) => `${label} ने ${SLOT[slot]} की दवा का फ़ोन नहीं उठाया।`,
    unwell: (label) => `${label} ने फ़ोन पर तबीयत ठीक न होने की बात कही। अभी बात कीजिए और डॉक्टर को दिखाइए।`,
    refill: (label, days) => `${label} की दवा ${days} दिन में ख़त्म होगी। नई दवा ले आइए।`,
    practiceFailed: (label) => `${label} अभ्यास के फ़ोन में दवा नहीं पहचान पाए। एक बार पास बैठकर दिखाइए।`,
  },

  chips: {
    yes: "हाँ",
    later: "अभी नहीं",
    repeat: "क्या?",
    unwell: "चक्कर आ रहा है",
    confirm: "सही है",
    reject: "गलत",
    done: "हो गया",
    noMore: "बस",
  },

  hear: {
    yes: [
      "हाँ", "हा", "जी", "जी हाँ", "ले ली", "ले लिया", "ले लिए", "खा ली", "खा लिया", "ली", "लिया", "हो गया", "हाँ ले ली",
      "haan", "han", "ha", "haa", "ji", "le li", "le liya", "kha li", "kha liya", "ho gaya", "yes", "ok", "okay",
    ],
    later: [
      "नहीं", "नही", "ना", "अभी नहीं", "बाद में", "थोड़ी देर", "रुको", "नहीं ली", "नहीं लिया", "नहीं खाई",
      "लेता हूँ", "लेती हूँ", "ले रहा", "ले रही", "लूंगा", "लूंगी", "ले लूंगा", "ले लूंगी", "खा लूंगा", "खा लूंगी", "अभी लेता", "अभी लेती",
      "खाना नहीं खाया", "nahi", "nahin", "na", "abhi nahi", "baad mein", "baad me", "thodi der", "ruko",
      "leta hoon", "leti hoon", "le lunga", "le lungi", "no", "not yet", "later",
    ],
    repeat: [
      "क्या", "क्या बोला", "क्या कहा", "कौन सी", "कौन सा", "कौनसी", "कौनसा", "फिर से", "दोबारा", "समझ नहीं", "समझा नहीं", "समझी नहीं",
      "सुनाई नहीं", "सुना नहीं", "kya", "kaun si", "kaun sa", "kaunsi", "phir se", "dobara", "samajh nahi", "sunai nahi",
      "repeat", "again", "what", "which",
    ],
    unwell: [
      "चक्कर", "उल्टी", "दर्द", "घबराहट", "पसीना", "सांस", "बेहोश", "गिर गया", "गिर गई", "कमजोरी", "तबीयत खराब", "तबियत खराब",
      "तबीयत ठीक नहीं", "तबियत ठीक नहीं", "ठीक नहीं लग रहा", "बीमार", "बुखार", "सीने में", "दो बार", "दो बार खा ली", "दो बार ले ली", "दो बार खा लिया",
      "ज्यादा खा ली", "ज्यादा ले ली", "गलत गोली", "गलत दवा", "chakkar", "ulti", "dard", "ghabrahat", "paseena", "saans", "behosh",
      "gir gaya", "kamzori", "tabiyat kharab", "do baar", "do baar kha li", "zyada kha li", "galat goli", "galat dawa",
      "dizzy", "vomit", "pain", "chest", "unwell", "sick", "took twice",
    ],
    confirm: ["सही है", "सही", "हाँ", "हा", "जी", "ठीक है", "ठीक", "बिल्कुल", "sahi hai", "sahi", "haan", "han", "ji", "theek hai", "theek", "yes", "correct", "right", "ok", "okay"],
    reject: ["गलत", "गलत है", "नहीं", "नही", "ना", "galat", "nahi", "nahin", "no", "wrong"],
    done: ["हो गया", "हो गई", "लगा दिया", "लगा दी", "खींच दी", "कर दिया", "रख दिया", "ho gaya", "ho gayi", "laga diya", "done", "ok", "okay", "हाँ", "haan", "yes"],
    noMore: ["बस", "नहीं", "नही", "ना", "खत्म", "और नहीं", "इतनी ही", "bas", "nahi", "nahin", "no", "khatam", "that's all", "no more", "done"],
    slots: {
      morning: ["सुबह", "सवेरे", "सुबह को", "subah", "savere", "morning"],
      afternoon: ["दोपहर", "दोपहर को", "dopahar", "dopeher", "afternoon", "noon", "lunch"],
      night: ["रात", "रात को", "शाम", "शाम को", "सोते समय", "सोने से पहले", "raat", "shaam", "night", "evening", "bedtime"],
    },
    numbers: {
      "शून्य": 0, "जीरो": 0, zero: 0, "0": 0,
      "आधी": 0.5, "आधा": 0.5, aadhi: 0.5, aadha: 0.5, half: 0.5, "½": 0.5,
      "एक": 1, ek: 1, one: 1, "1": 1,
      "डेढ़": 1.5, dedh: 1.5,
      "दो": 2, do: 2, two: 2, "2": 2,
      "तीन": 3, teen: 3, three: 3, "3": 3,
      "चार": 4, char: 4, chaar: 4, four: 4, "4": 4,
      "पांच": 5, paanch: 5, panch: 5, five: 5, "5": 5,
      "छह": 6, "छः": 6, chhah: 6, six: 6, "सात": 7, saat: 7, seven: 7, "आठ": 8, aath: 8, eight: 8,
      "नौ": 9, nau: 9, nine: 9, "दस": 10, das: 10, ten: 10, "पंद्रह": 15, pandrah: 15, fifteen: 15,
      "बीस": 20, bees: 20, twenty: 20, "तीस": 30, tees: 30, thirty: 30, "साठ": 60, saath: 60, sixty: 60, "नब्बे": 90, nabbe: 90, ninety: 90,
    },
    food: {
      after: ["खाने के बाद", "खाना खाने के बाद", "नाश्ते के बाद", "khane ke baad", "khana khane ke baad", "nashte ke baad", "after food", "after meal", "after eating", "after breakfast"],
      before: ["खाने से पहले", "खाना खाने से पहले", "खाली पेट", "नाश्ते से पहले", "khane se pehle", "khali pet", "before food", "before meal", "empty stomach"],
    },
    times: ["बार", "दफा", "टाइम", "baar", "bar", "dafa", "times", "time"],
    units: {
      day: ["दिन", "दिनों", "din", "day", "days"],
      week: ["हफ्ते", "हफ्ता", "सप्ताह", "hafte", "hafta", "week", "weeks"],
      month: ["महीने", "महीना", "माह", "mahine", "mahina", "month", "months"],
    },
    colours: {
      red: ["लाल", "laal", "lal", "red"],
      blue: ["नीला", "नीले", "नीली", "neela", "nila", "blue"],
      green: ["हरा", "हरे", "हरी", "hara", "green"],
      yellow: ["पीला", "पीले", "पीली", "peela", "pila", "yellow"],
      black: ["काला", "काले", "काली", "kaala", "kala", "black"],
      white: ["सफ़ेद", "सफेद", "safed", "white"],
      pink: ["गुलाबी", "gulabi", "pink"],
      orange: ["नारंगी", "संतरी", "narangi", "orange"],
    },
    purposes: {
      sugar: ["शुगर", "डायबिटीज", "मधुमेह", "sugar", "diabetes"],
      bp: ["बीपी", "बी पी", "ब्लड प्रेशर", "bp", "b p", "blood pressure", "pressure"],
      thyroid: ["थायराइड", "थाइराइड", "thyroid"],
      heart: ["दिल", "हार्ट", "dil", "heart"],
      gas: ["गैस", "एसिडिटी", "gas", "acidity"],
      cholesterol: ["कोलेस्ट्रॉल", "cholesterol"],
      pain: ["दर्द", "dard", "pain"],
      vitamin: ["ताक़त", "ताकत", "विटामिन", "taakat", "taqat", "vitamin"],
    },
    cueKinds: {
      lines: ["लकीर", "लकीरें", "लाइन", "गिनकर", "गिन कर", "lakeer", "line", "lines", "count"],
      colour: ["रंग", "रंग से", "कलर", "rang", "colour", "color"],
      bands: ["रबर", "रबर बैंड", "छूकर", "छू कर", "rubber", "band", "bands", "touch"],
      box: ["डिब्बा", "डिब्बे", "डब्बा", "डब्बे", "बॉक्स", "dibba", "dabba", "box", "boxes"],
      look: ["देखकर", "देख कर", "शक्ल", "दिखने", "गोली देखकर", "dekhkar", "dekh kar", "look", "looks", "shape", "size"],
      purpose: ["बीमारी", "बिमारी", "बीमारी के नाम", "किस चीज", "bimari", "purpose", "disease", "illness"],
      helper: ["कोई और", "घरवाले", "पत्नी", "बहू", "देता है", "देती है", "koi aur", "someone else", "helper", "wife", "caregiver"],
    },
    languages: {
      hi: ["हिंदी", "हिन्दी", "hindi"],
      en: ["अंग्रेजी", "इंग्लिश", "angrezi", "english"],
    },
  },
};
