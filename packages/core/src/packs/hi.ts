import type { Colour, Cue, Purpose, Slot } from "../types";
import type { Pack } from "./types";
import { PHONE_WORDS } from "./digits";

/*
 * Hindi. The call is spoken by a woman, so wherever a sentence says "I", it is in the
 * feminine form ("bata rahi hoon", "phone karungi"). The sentences are meant to sound like
 * someone talking to an elder on the phone, not like a list being read out, and they stay
 * short: the listener is old and on a keypad phone.
 */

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
  q === 0.5 ? "आधी गोली" : q === 1.5 ? "डेढ़ गोली" : q === 2.5 ? "ढाई गोली" : `${COUNT[q] ?? String(q)} गोली`;

const food = (f: "before" | "after" | "any") => (f === "after" ? "खाने के बाद" : f === "before" ? "खाने से पहले" : "");
const foodTail = (f: "before" | "after" | "any") => (food(f) ? `, ${food(f)}` : "");

/** "leni hai" to the patient, "deni hai" to someone who gives the medicine. Plural from two tablets. */
const must = (qty: number, give: boolean) => `${give ? "देनी" : "लेनी"} ${qty >= 2 ? "हैं" : "है"}`;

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
    hello: "नमस्ते जी।",
    intro: "मैं दवा याद दिलाने वाली कंप्यूटर सहायिका बोल रही हूँ। आपके परिवार ने मुझे लगाया है।",
    timeNow: {
      morning: "सुबह के आठ बज गए हैं, दवा का समय हो गया है।",
      afternoon: "दोपहर के दो बज गए हैं, दवा का समय हो गया है।",
      night: "रात के नौ बज गए हैं, दवा का समय हो गया है।",
    },
    doseCount: (n, give = false) => `अभी ${count(n)} दवा ${give ? "देनी" : "लेनी"} हैं।`,
    dose(c, slot, qty, f, place = { nth: 0, of: 1, give: false }) {
      const tail = foodTail(f);
      // Alone, the sentence carries the verb: "... se ek goli leni hai". Among others the
      // count before them carried it, and they run on: "... se ek goli. Aur ... se bhi ek goli."
      const alone = place.of <= 1;
      const later = place.nth > 0;
      const and = later && place.nth === place.of - 1 ? "और " : "";
      if (c.kind === "purpose") {
        const name = PURPOSE[c.value as Purpose] ?? c.value;
        if (alone) return `${name} की ${tablets(qty)} ${must(qty, place.give)}${tail}।`;
        return later ? `${and}${name} की भी ${tablets(qty)}${tail}।` : `${name} की ${tablets(qty)}${tail}।`;
      }
      if (c.kind === "look") {
        if (alone) return `${c.value}, ${tablets(qty)} ${must(qty, place.give)}${tail}।`;
        return later ? `${and}${c.value} भी, ${tablets(qty)}${tail}।` : `${c.value}, ${tablets(qty)}${tail}।`;
      }
      const from = cue(c, "from", slot);
      if (alone) return `${from} ${tablets(qty)} ${must(qty, place.give)}${tail}।`;
      return later ? `${and}${from} भी ${tablets(qty)}${tail}।` : `${from} ${tablets(qty)}${tail}।`;
    },
    boxDose(slot, strips, qty, f, give = false) {
      return strips > 1
        ? `${SLOT[slot]} वाले डिब्बे के हर पत्ते से ${tablets(qty)} ${must(qty, give)}${foodTail(f)}।`
        : `${SLOT[slot]} वाले डिब्बे से ${tablets(qty)} ${must(qty, give)}${foodTail(f)}।`;
    },
    ask: "क्या आपने दवा ले ली?",
    yes: "बहुत अच्छा। अपना ध्यान रखिएगा। नमस्ते।",
    later: "कोई बात नहीं। मैं आधे घंटे में फिर फ़ोन करूँगी।",
    repeatLead: "जी, फिर से बताती हूँ।",
    unwell: "आप घबराइए मत। मैं अभी आपके परिवार को ख़बर कर रही हूँ। डॉक्टर को ज़रूर दिखाइए।",
    unclear: "माफ़ कीजिए, ठीक से सुनाई नहीं दिया। दवा ले ली हो तो हाँ बोलिए।",
    giveUp: "कोई बात नहीं। मैं बाद में फिर फ़ोन करूँगी।",
    practiceIntro: "चलिए, पहले दवा पहचानने का थोड़ा अभ्यास कर लेते हैं।",
    practiceAsk: (c, slot) => `${cue(c, "name", slot)} हाथ में उठाइए। मिल जाए तो हाँ बोलिए।`,
    practiceOk: "बहुत अच्छा।",
    practiceDone: "आपने सारी दवा पहचान लीं। अब दवा के समय मैं फ़ोन करूँगी। धन्यवाद।",
    practiceFail: "कोई बात नहीं। मैं आपके परिवार को बता देती हूँ।",
    helperLead: (label, slot) => `${label} की ${SLOT[slot]} की दवा का समय हो गया है।`,
    helperAsk: "क्या आपने दवा दे दी?",
  },

  counter: {
    askPhone: "मरीज़ का मोबाइल नंबर बोलिए।",
    phoneSoFar: (digits) => `${digits.split("").join(" ")}। आगे बोलिए।`,
    confirmPhone: (digits) => `${digits.split("").join(" ")}। सही है?`,
    askLanguage: "मरीज़ कौन सी भाषा बोलते हैं?",
    askPehchaan: "मरीज़ दवा कैसे पहचानते हैं?",
    askFirstMedicine: "अब दवा देने वाले को बोलने दीजिए। पहली दवा कब और कितनी लेनी है?",
    askNextMedicine: "अगली दवा कब और कितनी लेनी है?",
    askTime: "सुबह, दोपहर या रात? कब लेनी है?",
    thisMedicine(doses, f) {
      const slots = (Object.keys(doses) as Slot[]).filter((s) => doses[s] > 0);
      return `यह दवा: ${slots.map((s) => `${SLOT_AT[s]} ${tablets(doses[s])}`).join(", ")}${food(f) ? `, ${food(f)}` : ""}।`;
    },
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
      // Picking up the phone is not an answer. "Haan ji, boliye" and "hello?" are said before
      // anything has been heard, so they bring the reminder again and are never a yes.
      "बोलिए", "बोलिये", "बोलो", "बताइए", "बताइये", "हेलो", "हैलो", "हलो", "कौन", "सुन रहा", "सुन रही",
      "boliye", "bolo", "bataiye", "hello", "helo", "kaun", "sun raha", "sun rahi",
    ],
    unwell: [
      "चक्कर", "उल्टी", "दर्द", "घबराहट", "पसीना", "सांस", "बेहोश", "गिर गया", "गिर गई", "कमजोरी", "तबीयत खराब", "तबियत खराब",
      "तबीयत ठीक नहीं", "तबियत ठीक नहीं", "ठीक नहीं लग रहा", "बीमार", "बुखार", "सीने में", "दो बार", "दो बार खा ली", "दो बार ले ली", "दो बार खा लिया",
      "ज्यादा खा ली", "ज्यादा ले ली", "गलत गोली", "गलत दवा", "chakkar", "ulti", "dard", "ghabrahat", "paseena", "saans", "behosh",
      "gir gaya", "kamzori", "tabiyat kharab", "do baar", "do baar kha li", "zyada kha li", "galat goli", "galat dawa",
      "dizzy", "vomit", "pain", "chest", "unwell", "sick", "took twice",
    ],
    confirm: ["सही है", "सही", "हाँ", "हा", "जी", "ठीक है", "ठीक", "बिल्कुल", "sahi hai", "sahi", "haan", "han", "ji", "theek hai", "theek", "yes", "correct", "right", "ok", "okay",
      // other spellings, and English words written in Devanagari (a dictation tool writes both)
      "thik hai", "thik", "bilkul", "बिलकुल", "ओके", "यस", "करेक्ट", "haanji", "hanji", "ha", "haa", "yeah", "yep", "perfect", "all good"],
    reject: ["गलत", "गलत है", "नहीं", "नही", "ना", "galat", "nahi", "nahin", "no", "wrong",
      // "not correct", "that isn't right", "ek galti hai" must never count as a yes
      "not", "isn't", "isnt", "nope", "incorrect", "गलती", "galti", "galt", "ghalat", "nhi", "रॉन्ग"],
    done: ["हो गया", "हो गई", "लगा दिया", "लगा दी", "खींच दी", "कर दिया", "रख दिया", "ho gaya", "ho gayi", "laga diya", "done", "ok", "okay", "हाँ", "haan", "yes",
      // other spellings
      "ho gya", "hogaya", "kar diya", "rakh diya", "laga di", "kheench di", "kheench diya", "bana di", "bana diya", "बना दी", "बना दिया", "खींच दिया", "डन", "ओके", "finished", "marked"],
    noMore: ["बस", "नहीं", "नही", "ना", "खत्म", "और नहीं", "इतनी ही", "bas", "nahi", "nahin", "no", "khatam", "that's all", "no more", "done",
      // other spellings
      "bus", "khatm", "nhi", "itni hi", "itna hi", "that is all", "that's it", "none", "nothing else"],
    slots: {
      morning: ["सुबह", "सवेरे", "सुबह को", "subah", "savere", "morning", "subha", "subeh", "sawere", "मॉर्निंग", "नाश्ते", "नाश्ता", "nashte", "nashta", "breakfast", "ब्रेकफास्ट"],
      afternoon: ["दोपहर", "दोपहर को", "dopahar", "dopeher", "afternoon", "noon", "lunch", "dopehar", "dophar", "dopaher", "लंच"],
      night: ["रात", "रात को", "शाम", "शाम को", "सोते समय", "सोने से पहले", "raat", "shaam", "night", "evening", "bedtime",
        "sham", "rat", "नाइट", "नाईट", "इवनिंग", "ईवनिंग", "बेडटाइम", "डिनर", "dinner", "sone se pehle", "sote samay", "sote waqt", "sote time", "सोते वक्त"],
    },
    phone: PHONE_WORDS,
    numbers: {
      "शून्य": 0, "जीरो": 0, zero: 0, "0": 0, shunya: 0, sunya: 0,
      "आधी": 0.5, "आधा": 0.5, aadhi: 0.5, aadha: 0.5, half: 0.5, "½": 0.5, adhi: 0.5, aadhee: 0.5, adha: 0.5, "हाफ": 0.5,
      "एक": 1, ek: 1, one: 1, "1": 1, "वन": 1,
      "डेढ़": 1.5, dedh: 1.5, derh: 1.5,
      "दो": 2, do: 2, two: 2, "2": 2, "टू": 2, "ढाई": 2.5, dhai: 2.5,
      "तीन": 3, teen: 3, three: 3, "3": 3, tin: 3, "थ्री": 3,
      "चार": 4, char: 4, chaar: 4, four: 4, "4": 4,
      "पांच": 5, paanch: 5, panch: 5, five: 5, "5": 5,
      "छह": 6, "छः": 6, chhah: 6, six: 6, chhe: 6, "छे": 6, "सात": 7, saat: 7, seven: 7, "आठ": 8, aath: 8, eight: 8,
      "नौ": 9, nau: 9, nine: 9, "दस": 10, das: 10, ten: 10, "पंद्रह": 15, pandrah: 15, fifteen: 15,
      "बीस": 20, bees: 20, twenty: 20, "तीस": 30, tees: 30, thirty: 30, "साठ": 60, sixty: 60, "नब्बे": 90, nabbe: 90, ninety: 90,
    },
    food: {
      after: ["खाने के बाद", "खाना खाने के बाद", "नाश्ते के बाद", "khane ke baad", "khana khane ke baad", "nashte ke baad", "after food", "after meal", "after eating", "after breakfast",
        "भोजन के बाद", "bhojan ke baad", "खाना खाकर", "khana khakar", "khana kha ke", "khaane ke baad", "after meals", "after a meal", "after lunch", "after dinner",
        "आफ्टर फूड", "आफ्टर मील", "आफ्टर मील्स", "lunch ke baad", "dinner ke baad", "breakfast ke baad", "लंच के बाद", "डिनर के बाद", "ब्रेकफास्ट के बाद"],
      before: ["खाने से पहले", "खाना खाने से पहले", "खाली पेट", "नाश्ते से पहले", "khane se pehle", "khali pet", "before food", "before meal", "empty stomach",
        "खाने के पहले", "khane ke pehle", "khane se pahle", "khaali pet", "nashte se pehle", "before meals", "before eating", "before breakfast", "एम्प्टी स्टमक", "बिफोर फूड",
        "खाने से आधा घंटा पहले", "खाने से आधे घंटे पहले", "khane se aadha ghanta pehle"],
    },
    times: ["बार", "दफा", "टाइम", "baar", "bar", "dafa", "times", "time", "वक्त", "waqt", "wakt"],
    units: {
      day: ["दिन", "दिनों", "din", "day", "days"],
      week: ["हफ्ते", "हफ्ता", "सप्ताह", "hafte", "hafta", "week", "weeks"],
      month: ["महीने", "महीना", "माह", "mahine", "mahina", "month", "months"],
    },
    colours: {
      red: ["लाल", "laal", "lal", "red", "रेड"],
      blue: ["नीला", "नीले", "नीली", "neela", "nila", "blue", "neele", "neeli", "ब्लू"],
      green: ["हरा", "हरे", "हरी", "hara", "green", "hare", "hari", "ग्रीन"],
      yellow: ["पीला", "पीले", "पीली", "peela", "pila", "yellow", "peele", "peeli", "येलो"],
      black: ["काला", "काले", "काली", "kaala", "kala", "black", "kale", "kaale", "kali", "ब्लैक"],
      white: ["सफ़ेद", "सफेद", "safed", "white"],
      pink: ["गुलाबी", "gulabi", "pink"],
      orange: ["नारंगी", "संतरी", "narangi", "orange", "santri", "ऑरेंज"],
    },
    purposes: {
      sugar: ["शुगर", "डायबिटीज", "मधुमेह", "sugar", "diabetes", "shugar"],
      bp: ["बीपी", "बी पी", "ब्लड प्रेशर", "bp", "b p", "blood pressure", "pressure"],
      thyroid: ["थायराइड", "थाइराइड", "thyroid", "थायरॉइड", "थायरॉयड"],
      heart: ["दिल", "हार्ट", "dil", "heart"],
      gas: ["गैस", "एसिडिटी", "gas", "acidity"],
      cholesterol: ["कोलेस्ट्रॉल", "cholesterol"],
      pain: ["दर्द", "dard", "pain"],
      vitamin: ["ताक़त", "ताकत", "विटामिन", "taakat", "taqat", "vitamin", "vitamins"],
    },
    cueKinds: {
      lines: ["लकीर", "लकीरें", "लाइन", "गिनकर", "गिन कर", "lakeer", "line", "lines", "count", "lakir"],
      colour: ["रंग", "रंग से", "कलर", "rang", "colour", "color"],
      bands: ["रबर", "रबर बैंड", "छूकर", "छू कर", "rubber", "band", "bands", "touch", "रबड़", "chhukar", "chhu kar"],
      box: ["डिब्बा", "डिब्बे", "डब्बा", "डब्बे", "बॉक्स", "dibba", "dabba", "box", "boxes", "dibbe", "dabbe"],
      look: ["देखकर", "देख कर", "शक्ल", "दिखने", "गोली देखकर", "dekhkar", "dekh kar", "look", "looks", "shape", "size", "dekh ke", "dekhke", "देख के", "shakal", "shakl"],
      purpose: ["बीमारी", "बिमारी", "बीमारी के नाम", "किस चीज", "bimari", "purpose", "disease", "illness", "bimaari", "kis cheez", "kis chij", "what it is for"],
      helper: ["कोई और", "घरवाले", "पत्नी", "बहू", "देता है", "देती है", "koi aur", "someone else", "helper", "wife", "caregiver",
        "देते हैं", "देती हैं", "देता हूँ", "देती हूँ", "घर वाले", "बेटा", "बेटी", "पति", "deta hai", "deti hai", "dete hain", "deti hain", "deta hoon", "deti hoon",
        "gharwale", "ghar wale", "patni", "bahu", "beta", "beti", "pati", "son", "daughter", "husband", "i give"],
    },
    languages: {
      hi: ["हिंदी", "हिन्दी", "hindi"],
      en: ["अंग्रेजी", "इंग्लिश", "angrezi", "english", "angreji"],
    },
  },
};
