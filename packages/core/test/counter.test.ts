import { describe, expect, it } from "vitest";
import {
  LANGUAGES,
  PACKS,
  SLOTS,
  applyTimeAnswer,
  confirms,
  counterAnswer,
  counterLines,
  counterPlan,
  counterReadOut,
  counterRemove,
  counterReopen,
  counterRepeat,
  counterSaved,
  counterStart,
  en,
  fitsBox,
  hi,
  soundsTheSame,
  parseDose,
  renderCounterLine,
  saysDone,
  wantsMore,
  type CounterAnswer,
  type CounterState,
  type CueKind,
  type Pack,
} from "../src";

const PAPA = { hi: "पापा", en: "Papa" };

/** Feeds answers in, one after another. A string is something said or typed. */
const run = (state: CounterState, answers: Array<string | CounterAnswer>, pack: Pack = hi): CounterState =>
  answers.reduce<CounterState>((s, a) => counterAnswer(s, typeof a === "string" ? { said: a } : a, pack), state);

const says = (state: CounterState, pack: Pack = hi) => counterLines(state).map((line) => renderCounterLine(line, pack));

/** Up to "when and how much is the first medicine?", with the given way of recognising. */
const atFirstMedicine = (pehchaan: CueKind, pack: Pack = hi) =>
  run(counterStart(), ["98765 43210", pack.chips.confirm, { label: PAPA }, { language: "hi" }, { pehchaan }], pack);

/** The page reads the plan aloud to the end. */
const heardOut = (state: CounterState) => counterReadOut(state);

describe("the counter conversation, Hindi", () => {
  it("opens by asking for the patient's number", () => {
    const start = counterStart();
    expect(says(start)).toEqual(["मरीज़ का मोबाइल नंबर बोलिए।"]);
    expect(start.listen).toBe(true);
  });

  it("records a whole plan by voice: number, language, pen lines, two medicines, sahi hai", () => {
    let s = run(counterStart(), ["नौ आठ सात छह पांच चार तीन दो एक शून्य"]);
    expect(says(s)).toEqual(["9 8 7 6 5 4 3 2 1 0। सही है?"]);
    s = run(s, ["हाँ सही है"]);
    expect(s).toMatchObject({ step: "label", listen: false, say: [] });
    s = run(s, [{ label: PAPA }, "हिंदी", "लकीर से"]);
    expect(s).toMatchObject({ step: "medicine", language: "hi", pehchaan: "lines" });
    expect(says(s)).toEqual(["अब दवा देने वाले को बोलने दीजिए। पहली दवा कब और कितनी लेनी है?"]);

    s = run(s, ["शुगर की गोली, सुबह और रात एक एक, खाने के बाद। एक महीने की दवा है।"]);
    expect(says(s)).toEqual(['इस पत्ते पर एक लकीर खींचिए। हो जाए तो "हो गया" बोलिए।']);
    s = run(s, ["हो गया"]);
    expect(says(s)).toEqual(["एक लकीर वाला पत्ता: सुबह एक गोली, रात को एक गोली, खाने के बाद। 30 दिन की दवा। सही है?"]);
    expect(s.medicines).toHaveLength(0); // not in the plan until its read-back is confirmed
    s = run(s, ["सही है"]);
    expect(says(s)).toEqual(["और दवा है?"]);

    s = run(s, ["हाँ है", "बीपी की गोली, सुबह एक, खाली पेट।", "हो गया", "सही है", "बस"]);
    expect(s.step).toBe("final");
    expect(says(s)).toEqual([
      "पूरी योजना सुनिए। कुल दो दवा।",
      "एक लकीर वाला पत्ता: सुबह एक गोली, रात को एक गोली, खाने के बाद। 30 दिन की दवा।",
      "दो लकीर वाला पत्ता: सुबह एक गोली, खाने से पहले। 30 दिन की दवा।",
      "दवा देने वाले बताइए, सब सही है?",
    ]);

    s = run(heardOut(s), ["सही है"]);
    expect(s.step).toBe("confirmed");
    expect(counterPlan(s)).toEqual({
      patient: { label: "पापा", phone: "9876543210", language: "hi", callTo: "patient", pehchaan: "lines" },
      medicines: [
        { cue: { kind: "lines", value: "1" }, doses: { morning: 1, afternoon: 0, night: 1 }, food: "after", days: 30, heard: "शुगर की गोली, सुबह और रात एक एक, खाने के बाद। एक महीने की दवा है।" },
        { cue: { kind: "lines", value: "2" }, doses: { morning: 1, afternoon: 0, night: 0 }, food: "before", days: 30, heard: "बीपी की गोली, सुबह एक, खाली पेट।" },
      ],
      confirmedBy: "medicine_giver",
    });

    const saved = counterSaved(s);
    expect(saved).toMatchObject({ step: "saved", listen: false });
    expect(says(saved)).toEqual(["योजना सेव हो गई। अब मरीज़ के फ़ोन पर अभ्यास का फ़ोन जाएगा।"]);
  });

  it("understands 1-0-1, BD and 'din mein teen baar'", () => {
    const doses = (said: string) => run(atFirstMedicine("lines"), [said]).draft?.parsed.doses;
    expect(doses("1-0-1")).toEqual({ morning: 1, afternoon: 0, night: 1 });
    expect(doses("BD")).toEqual({ morning: 1, afternoon: 0, night: 1 });
    expect(doses("din mein teen baar")).toEqual({ morning: 1, afternoon: 1, night: 1 });
  });

  it("asks the time when it was not said, and keeps the number of tablets", () => {
    let s = run(atFirstMedicine("lines"), ["रोज़ दो गोली"]);
    expect(s.step).toBe("time");
    expect(says(s)).toEqual(["सुबह, दोपहर या रात? कब लेनी है?"]);
    s = run(s, ["पता नहीं"]);
    expect(says(s)).toEqual(["समझ नहीं आया। फिर से बोलिए।", "सुबह, दोपहर या रात? कब लेनी है?"]);
    s = run(s, ["सुबह"]);
    expect(s.step).toBe("mark");
    expect(s.draft?.parsed.doses).toEqual({ morning: 2, afternoon: 0, night: 0 });
  });

  it("says the days of supply in the read-back, 30 when none was said, and never more than the server keeps", () => {
    const readBack = (said: string) => says(run(atFirstMedicine("lines"), [said, "हो गया"]))[0];
    expect(readBack("सुबह एक गोली")).toContain("30 दिन की दवा।");
    expect(readBack("सुबह एक गोली, 15 दिन")).toContain("15 दिन की दवा।");
    expect(readBack("सुबह एक गोली, 6 महीने की दवा")).toContain("120 दिन की दवा।");
  });
});

describe("the patient's number", () => {
  it("takes the whole number in one go, with or without +91 or a 0 in front", () => {
    expect(run(counterStart(), ["98765 43210"])).toMatchObject({ step: "phoneConfirm", phone: "9876543210", phonePart: "" });
    expect(run(counterStart(), ["+91 98765-43210"]).phone).toBe("9876543210");
    expect(run(counterStart(), ["098765 43210"]).phone).toBe("9876543210");
    expect(run(counterStart(), ["मेरा नंबर है 9876543210।"]).phone).toBe("9876543210");
  });

  it("keeps the digits of a number said in two halves, says them back and listens for the rest", () => {
    const half = run(counterStart(), ["98765"]);
    expect(half).toMatchObject({ step: "phone", phonePart: "98765", phone: "", listen: true });
    expect(says(half)).toEqual(["9 8 7 6 5। आगे बोलिए।"]);
    const whole = run(half, ["43210"]);
    expect(whole).toMatchObject({ step: "phoneConfirm", phone: "9876543210", phonePart: "" });
    expect(says(whole)).toEqual(["9 8 7 6 5 4 3 2 1 0। सही है?"]);
  });

  it("takes a number that comes in several small pieces", () => {
    expect(run(counterStart(), ["987", "65", "4321", "0"])).toMatchObject({ step: "phoneConfirm", phone: "9876543210" });
  });

  it("lets the whole number, said again, take the place of a part heard before", () => {
    expect(run(counterStart(), ["987", "98765 43210"])).toMatchObject({ step: "phoneConfirm", phone: "9876543210" });
  });

  it("does not add the same digits twice when a part is repeated", () => {
    const s = run(counterStart(), ["98765", "98765"]);
    expect(s).toMatchObject({ step: "phone", phonePart: "98765" });
    expect(says(s)).toEqual(["9 8 7 6 5। आगे बोलिए।"]);
  });

  it("drops the digits heard so far on 'galat', and starts again from digits said with it", () => {
    const dropped = run(counterStart(), ["98765", "गलत"]);
    expect(dropped).toMatchObject({ step: "phone", phonePart: "" });
    expect(says(dropped)).toEqual(["मरीज़ का मोबाइल नंबर बोलिए।"]);
    expect(run(counterStart(), ["98765", "नहीं, 91234"])).toMatchObject({ step: "phone", phonePart: "91234" });
  });

  it("never cuts a number to fit: too many digits are asked for again from the start", () => {
    for (const answers of [["98765 432100"], ["98765", "432109"]]) {
      const s = run(counterStart(), answers);
      expect(s).toMatchObject({ step: "phone", phone: "", phonePart: "" });
      expect(says(s)).toEqual(["समझ नहीं आया। फिर से बोलिए।", "मरीज़ का मोबाइल नंबर बोलिए।"]);
    }
  });

  it("asks again when no digit was heard, and keeps what it has", () => {
    const none = run(run(counterStart(), ["98765"]), ["रुकिए ज़रा"]);
    expect(none).toMatchObject({ step: "phone", phonePart: "98765" });
    expect(says(none)).toEqual(["समझ नहीं आया। फिर से बोलिए।", "9 8 7 6 5। आगे बोलिए।"]);
  });

  it("reads a number said in words, in Hindi, in English and in English written in Hindi letters", () => {
    const number = (said: string) => run(counterStart(), [said]).phone;
    expect(number("नौ आठ सात छह पाँच चार तीन दो एक शून्य")).toBe("9876543210");
    expect(number("nau aath saat chhe paanch chaar teen do ek zero")).toBe("9876543210");
    expect(number("nine eight seven six five four three two one zero")).toBe("9876543210");
    expect(number("नाइन एट सेवन सिक्स फ़ाइव फ़ोर थ्री टू वन ज़ीरो")).toBe("9876543210");
    expect(number("My number is nine eight seven six five four three two one oh.")).toBe("9876543210");
  });

  it("reads 'double' and 'triple', and a number said in pairs", () => {
    const number = (said: string) => run(counterStart(), [said]).phone;
    expect(number("nine eight double seven five four three two one zero")).toBe("9877543210");
    expect(number("नौ आठ डबल सात पाँच चार तीन दो एक शून्य")).toBe("9877543210");
    expect(number("triple nine eight seven six five four three two")).toBe("9998765432");
    expect(number("98 double 7 54 32 10")).toBe("9877543210");
    expect(number("ninety eight seventy six fifty four thirty two ten")).toBe("9876543210");
    expect(number("ninety eight, seventy, sixty five, forty three, twenty one")).toBe("9870654321");
  });

  it("asks for the number again after 'galat'", () => {
    const s = run(counterStart(), ["98765 43210", "गलत"]);
    expect(s).toMatchObject({ step: "phone", phone: "", phonePart: "" });
    expect(says(s)).toEqual(["मरीज़ का मोबाइल नंबर बोलिए।"]);
  });

  it("reads back a corrected number given instead of a yes or a no", () => {
    const s = run(counterStart(), ["98765 43210", "नहीं, 98765 43211"]);
    expect(s).toMatchObject({ step: "phoneConfirm", phone: "9876543211" });
    expect(says(s)).toEqual(["9 8 7 6 5 4 3 2 1 1। सही है?"]);
  });
});

describe("answers that were not understood", () => {
  it("asks the same thing again, and after three in a row waits for a tap", () => {
    let s = run(atFirstMedicine("lines"), ["हेलो हेलो"]);
    expect(says(s)).toEqual(["समझ नहीं आया। फिर से बोलिए।", "अब दवा देने वाले को बोलने दीजिए। पहली दवा कब और कितनी लेनी है?"]);
    expect(s).toMatchObject({ step: "medicine", listen: true, misses: 1 });
    s = run(s, ["अच्छा"]);
    expect(s.listen).toBe(true);
    s = run(s, ["टीवी चल रहा है"]);
    expect(s).toMatchObject({ listen: false, misses: 3 });
    // the leading sentence does not pile up
    expect(says(s)).toHaveLength(2);
    // a good answer starts the count afresh
    expect(run(s, ["सुबह एक गोली"])).toMatchObject({ step: "mark", listen: true, misses: 0 });
  });

  it("speaks again on every turn, so the page knows when to talk", () => {
    const first = atFirstMedicine("lines");
    const second = run(first, ["हेलो"]);
    expect(second.turn).toBeGreaterThan(first.turn);
  });

  it("says the question again when asked to, and listens again", () => {
    const stuck = run(atFirstMedicine("lines"), ["हेलो", "हेलो", "हेलो"]);
    const repeated = counterRepeat(stuck);
    expect(repeated).toMatchObject({ step: "medicine", listen: true, misses: 0 });
    expect(repeated.turn).toBeGreaterThan(stuck.turn);
    expect(says(repeated)).toEqual(["अब दवा देने वाले को बोलने दीजिए। पहली दवा कब और कितनी लेनी है?"]);
    // a step answered by a tap has nothing to say again
    const label = run(counterStart(), ["98765 43210", "सही है"]);
    expect(counterRepeat(label)).toBe(label);
  });

  it("ignores an answer that does not belong to the step", () => {
    const s = atFirstMedicine("lines");
    expect(counterAnswer(s, { colour: "red" }, hi)).toBe(s);
    expect(counterAnswer(s, { familyChecked: true }, hi)).toBe(s);
    const label = run(counterStart(), ["98765 43210", "सही है"]);
    expect(counterAnswer(label, { said: "पापा" }, hi)).toBe(label); // answered by a tap only
  });
});

describe("pehchaan: marking and describing a strip", () => {
  it("someone else gives the medicine: the calls go to them, and the question is asked again", () => {
    let s = run(counterStart(), ["98765 43210", "सही है", { label: PAPA }, { language: "hi" }, "बहू देती है"]);
    expect(s).toMatchObject({ step: "pehchaan", callTo: "helper", pehchaan: null });
    expect(says(s)).toEqual(["मरीज़ दवा कैसे पहचानते हैं?"]);
    s = run(s, ["रंग से"]);
    expect(s).toMatchObject({ step: "medicine", pehchaan: "colour", callTo: "helper" });
  });

  it("'galat' at a read-back keeps nothing, and the strip keeps its number of lines", () => {
    let s = run(atFirstMedicine("lines"), ["सुबह दो गोली", "हो गया", "गलत"]);
    expect(s).toMatchObject({ step: "medicine", medicines: [], draft: null });
    expect(says(s)).toEqual(["अब दवा देने वाले को बोलने दीजिए। पहली दवा कब और कितनी लेनी है?"]);
    s = run(s, ["सुबह एक गोली"]);
    expect(s.draft?.cue).toEqual({ kind: "lines", value: "1" });
  });

  it("rubber bands count up like pen lines", () => {
    const s = run(atFirstMedicine("bands"), ["सुबह एक गोली", "हो गया", "सही है", "हाँ", "रात को एक गोली"]);
    expect(says(s)).toEqual(['इस पत्ते पर दो रबर बैंड लगाइए। हो जाए तो "हो गया" बोलिए।']);
  });

  it("colour: refuses the same colour twice with the clash sentence", () => {
    let s = run(atFirstMedicine("colour"), ["सुबह एक गोली"]);
    expect(says(s)).toEqual(["इस पत्ते पर रंग का निशान लगाइए। कौन सा रंग लगाया?"]);
    s = run(s, ["लाल", "सही है", "हाँ", "रात को एक गोली", "लाल रंग"]);
    expect(s).toMatchObject({ step: "mark", listen: true });
    expect(says(s)).toEqual(["यह पहचान पहले वाली दवा जैसी है। कोई और पहचान बताइए।", "इस पत्ते पर रंग का निशान लगाइए। कौन सा रंग लगाया?"]);
    s = run(s, [{ colour: "blue" }]);
    expect(s.step).toBe("readBack");
    expect(says(s)[0]).toContain("नीला निशान वाला पत्ता");
  });

  it("look: keeps the family's own words, and refuses the same words twice", () => {
    let s = run(atFirstMedicine("look"), ["सुबह एक गोली", "  छोटी सफ़ेद गोली। "]);
    expect(s.draft?.cue).toEqual({ kind: "look", value: "छोटी सफ़ेद गोली" });
    s = run(s, ["सही है", "हाँ", "रात को एक गोली", "छोटी सफेद गोली"]);
    expect(says(s)[0]).toBe("यह पहचान पहले वाली दवा जैसी है। कोई और पहचान बताइए।");
    expect(run(s, ["बड़ी गुलाबी गोली"]).step).toBe("readBack");
  });

  it("purpose: uses the one already said with the dose, and asks when there is none", () => {
    let s = run(atFirstMedicine("purpose"), ["शुगर की गोली, सुबह और रात एक एक"]);
    expect(s.step).toBe("readBack"); // nothing more to ask
    expect(says(s)[0]).toContain("शुगर की गोली:");
    s = run(s, ["सही है", "हाँ", "रात को आधी गोली"]);
    expect(says(s)).toEqual(["यह किस चीज़ की दवा है? जैसे: शुगर या बीपी।"]);
    s = run(s, ["नींद"]);
    expect(s.draft?.cue).toEqual({ kind: "purpose", value: "नींद" });
  });

  it("purpose: a second medicine for the same thing must be described differently", () => {
    let s = run(atFirstMedicine("purpose"), ["बीपी की गोली, सुबह एक", "सही है", "हाँ", "बीपी की गोली, रात को एक"]);
    expect(s.step).toBe("mark");
    expect(says(s)).toEqual(["यह पहचान पहले वाली दवा जैसी है। कोई और पहचान बताइए।", "यह किस चीज़ की दवा है? जैसे: शुगर या बीपी।"]);
    s = run(s, [{ purpose: "bp" }]);
    expect(s.step).toBe("mark"); // still the same as the first
    expect(run(s, [{ purpose: "heart" }]).step).toBe("readBack");
  });

  it("box: strips with the same number of tablets share a box", () => {
    let s = run(atFirstMedicine("box"), ["सुबह और रात एक एक"]);
    expect(says(s)).toEqual(['इस पत्ते को सुबह और रात वाले डिब्बे में रखिए। हो जाए तो "हो गया" बोलिए।']);
    s = run(s, ["हो गया", "सही है", "हाँ", "सुबह एक गोली"]);
    expect(s.draft?.cue).toEqual({ kind: "box", value: "" });
  });

  it("box: a strip with a different number of tablets gets pen lines instead", () => {
    const s = run(atFirstMedicine("box"), ["सुबह एक गोली", "हो गया", "सही है", "हाँ", "सुबह दो गोली"]);
    expect(s.draft).toMatchObject({ kind: "lines", cue: { kind: "lines", value: "1" } });
    expect(says(s)).toEqual(["यह पहचान पहले वाली दवा जैसी है। कोई और पहचान बताइए।", 'इस पत्ते पर एक लकीर खींचिए। हो जाए तो "हो गया" बोलिए।']);
    const plan = run(s, ["हो गया", "सही है", "बस"]);
    expect(plan.medicines.map((m) => m.cue.kind)).toEqual(["box", "lines"]);
  });

  it("fitsBox compares each time of day on its own", () => {
    const boxed = [{ cue: { kind: "box" as const, value: "" }, doses: { morning: 1, afternoon: 0, night: 2 } }];
    expect(fitsBox({ morning: 1, afternoon: 1, night: 0 }, boxed)).toBe(true);
    expect(fitsBox({ morning: 0, afternoon: 0, night: 2 }, boxed)).toBe(true);
    expect(fitsBox({ morning: 0, afternoon: 0, night: 1 }, boxed)).toBe(false);
    // strips that are not in a box do not count
    expect(fitsBox({ morning: 2, afternoon: 0, night: 0 }, [{ cue: { kind: "lines", value: "1" }, doses: { morning: 1, afternoon: 0, night: 0 } }])).toBe(true);
  });
});

describe("medicines the plan cannot hold, and ending the list", () => {
  it("leaves out a weekly medicine instead of making it a daily one", () => {
    const s = run(atFirstMedicine("lines"), ["हफ्ते में एक बार एक गोली"]);
    expect(s).toMatchObject({ step: "medicine", problem: "not_daily", draft: null, medicines: [], misses: 1 });
    expect(says(s)[0]).toBe("समझ नहीं आया। फिर से बोलिए।");
    // the next daily medicine is recorded as usual, and the note goes away
    expect(run(s, ["सुबह एक गोली"])).toMatchObject({ step: "mark", problem: null });
  });

  it("leaves out 'only when needed' and 'alternate days' too", () => {
    for (const said of ["बुखार होने पर एक गोली", "एक दिन छोड़कर रात को एक गोली", "SOS"]) expect(run(atFirstMedicine("lines"), [said]), said).toMatchObject({ step: "medicine", problem: "not_daily" });
  });

  it("leaves it out when the answer to 'when?' says so", () => {
    const s = run(atFirstMedicine("lines"), ["रोज़ एक गोली", "सोमवार को सुबह"]);
    expect(s).toMatchObject({ step: "medicine", problem: "not_daily", draft: null });
  });

  it("'bas' at 'next medicine?' ends the list, once there is a medicine", () => {
    const one = run(atFirstMedicine("lines"), ["सुबह एक गोली", "हो गया", "सही है", "हाँ"]);
    expect(one.step).toBe("medicine");
    expect(run(one, ["बस"]).step).toBe("final");
    // with nothing in the plan there is nothing to read back
    expect(run(atFirstMedicine("lines"), ["बस"])).toMatchObject({ step: "medicine", misses: 1 });
    // a medicine that mentions "nahi" is still a medicine
    expect(run(one, ["दोपहर को नहीं, सुबह और रात एक एक"]).step).toBe("mark");
  });

  it("no twins in what the patient hears, whichever language the counter speaks", () => {
    // the counter in English, the calls in Hindi
    let s = run(counterStart(), ["98765 43210", "yes", { label: PAPA }, "Hindi", "purpose", "Sugar tablet, one in the morning", "yes", "yes", "one at night"], en);
    expect(s.step).toBe("mark");
    s = run(s, ["शुगर"], en);
    expect(s.step).toBe("mark");
    expect(says(s, en)[0]).toBe("That is the same as an earlier medicine. Please give a different one.");
    expect(run(s, ["नींद"], en).draft?.cue).toEqual({ kind: "purpose", value: "नींद" });
  });

  it("soundsTheSame compares what a call would say", () => {
    const sugar = [{ cue: { kind: "purpose" as const, value: "sugar" } }];
    expect(soundsTheSame({ kind: "purpose", value: "शुगर" }, sugar, hi)).toBe(true);
    expect(soundsTheSame({ kind: "purpose", value: "बीपी" }, sugar, hi)).toBe(false);
    // the family's own words for a strip that is already "the strip with one line"
    expect(soundsTheSame({ kind: "look", value: "एक लकीर वाला पत्ता" }, [{ cue: { kind: "lines", value: "1" } }], hi)).toBe(true);
    expect(soundsTheSame({ kind: "box", value: "" }, [{ cue: { kind: "box", value: "" } }], hi)).toBe(false);
  });
});

describe("the whole plan: read back, then confirmed", () => {
  const twoMedicines = () => run(atFirstMedicine("lines"), ["सुबह एक गोली", "हो गया", "सही है", "हाँ", "रात को एक गोली", "हो गया", "सही है", "बस"]);

  it("cannot be confirmed, by anyone, before it has been read aloud to the end", () => {
    const s = twoMedicines();
    expect(s).toMatchObject({ step: "final", readOut: false });
    expect(counterAnswer(s, { said: "सही है" }, hi)).toBe(s);
    expect(counterAnswer(s, { familyChecked: true }, hi)).toBe(s);
    expect(counterPlan(s)).toBeNull();
    expect(counterPlan(heardOut(s))).toBeNull(); // read out, but nobody has said yes
  });

  it("there is no plan to save at any earlier step", () => {
    let s = counterStart();
    for (const answer of ["98765 43210", "सही है", { label: PAPA }, { language: "hi" as const }, { pehchaan: "lines" as const }, "सुबह एक गोली", "हो गया", "सही है"]) {
      expect(counterPlan(s), s.step).toBeNull();
      s = run(s, [answer]);
    }
    expect(counterPlan(s)).toBeNull();
  });

  it("the family can confirm it against the prescription when the counter is busy", () => {
    const s = run(heardOut(twoMedicines()), [{ familyChecked: true }]);
    expect(s.step).toBe("confirmed");
    expect(counterPlan(s)?.confirmedBy).toBe("family");
  });

  it("'galat' goes back to 'another medicine?', and the plan is read out again before it can be confirmed", () => {
    let s = run(heardOut(twoMedicines()), ["गलत"]);
    expect(s).toMatchObject({ step: "more", readOut: false });
    expect(s.medicines).toHaveLength(2);
    s = run(s, ["बस"]);
    expect(s).toMatchObject({ step: "final", readOut: false });
    expect(counterAnswer(s, { said: "सही है" }, hi)).toBe(s);
  });

  it("an unclear answer asks only the last question again", () => {
    const s = run(heardOut(twoMedicines()), ["हम्म"]);
    expect(says(s)).toEqual(["समझ नहीं आया। फिर से बोलिए।", "दवा देने वाले बताइए, सब सही है?"]);
    expect(run(s, ["सही है"]).step).toBe("confirmed");
  });

  it("hearing the plan again reads all of it, and does not undo a read-back already heard", () => {
    const unheard = counterRepeat(twoMedicines());
    expect(unheard.readOut).toBe(false);
    expect(says(unheard)).toHaveLength(4);
    const asked = run(heardOut(twoMedicines()), ["हम्म"]); // now only the last question is on the page
    const again = counterRepeat(asked);
    expect(again.readOut).toBe(true);
    expect(says(again)[0]).toBe("पूरी योजना सुनिए। कुल दो दवा।");
  });

  it("taking a medicine out while the plan is read back reads the new plan back", () => {
    const s = counterRemove(heardOut(twoMedicines()), 0);
    expect(s).toMatchObject({ step: "final", readOut: false });
    expect(says(s)[0]).toBe("पूरी योजना सुनिए। कुल एक दवा।");
    expect(s.medicines.map((m) => m.cue.value)).toEqual(["2"]);
  });

  it("taking the last medicine out asks for the first one again", () => {
    const one = run(atFirstMedicine("lines"), ["सुबह एक गोली", "हो गया", "सही है"]);
    expect(counterRemove(one, 0)).toMatchObject({ step: "medicine", medicines: [] });
    // and "bas" with nothing in the plan cannot reach the read-back
    const emptied = { ...one, medicines: [] };
    expect(run(emptied, ["बस"]).step).toBe("medicine");
  });

  it("stops at five medicines and reads the plan back", () => {
    let s = atFirstMedicine("lines");
    for (let n = 1; n <= 5; n++) {
      s = run(s, ["सुबह एक गोली", "हो गया", "सही है"]);
      if (n < 5) s = run(s, ["हाँ"]);
    }
    expect(s.step).toBe("final");
    expect(s.medicines.map((m) => m.cue.value)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("nothing is lost when the server refuses: back to 'another medicine?'", () => {
    const s = counterReopen(run(heardOut(twoMedicines()), ["सही है"]));
    expect(s).toMatchObject({ step: "more", confirmedBy: null, phone: "9876543210" });
    expect(s.medicines).toHaveLength(2);
    expect(counterPlan(s)).toBeNull();
  });

  it("a saved plan cannot be changed", () => {
    const saved = counterSaved(run(heardOut(twoMedicines()), ["सही है"]));
    expect(counterRemove(saved, 0)).toBe(saved);
    expect(counterAnswer(saved, { said: "गलत" }, hi)).toBe(saved);
  });
});

describe("the counter conversation, English", () => {
  it("runs the whole flow in English, with the patient called in Hindi", () => {
    let s = run(counterStart(), ["nine eight seven six five four three two one zero"], en);
    expect(says(s, en)).toEqual(["9 8 7 6 5 4 3 2 1 0. Is that right?"]);
    s = run(s, ["yes", { label: PAPA }, "Hindi", "pen lines"], en);
    expect(says(s, en)).toEqual(["Now let the medicine giver speak. When and how much is the first medicine?"]);
    s = run(s, ["One in the morning and one at night, after food, for 30 days"], en);
    expect(says(s, en)).toEqual(['Draw one line on this strip. Say "done" when you have.']);
    s = run(s, ["done"], en);
    expect(says(s, en)).toEqual(["The strip with one line: one tablet in the morning, one tablet at night, after food. 30 days of medicine. Is that right?"]);
    s = run(s, ["that's right", "no more"], en);
    expect(says(s, en)).toEqual([
      "Here is the full plan: one medicine.",
      "The strip with one line: one tablet in the morning, one tablet at night, after food. 30 days of medicine.",
      "Medicine giver, is everything right?",
    ]);
    s = run(heardOut(s), ["correct"], en);
    expect(counterPlan(s)).toMatchObject({ patient: { label: "पापा", language: "hi", pehchaan: "lines" }, confirmedBy: "medicine_giver" });
  });

  it("writes the patient's name in the language of the calls", () => {
    const s = run(counterStart(), ["98765 43210", "yes", { label: PAPA }, "English", "lines", "one in the morning", "done", "yes", "no more"], en);
    expect(counterPlan(run(heardOut(s), ["yes"], en))?.patient).toMatchObject({ label: "Papa", language: "en" });
  });
});

describe("every language pack", () => {
  for (const code of LANGUAGES) {
    const pack = PACKS[code];
    it(`${pack.name}: its one-tap answers are understood by its own word lists`, () => {
      expect(confirms(pack.chips.confirm, pack)).toBe(true);
      expect(confirms(pack.chips.reject, pack)).toBe(false);
      expect(saysDone(pack.chips.done, pack)).toBe(true);
      expect(wantsMore(pack.chips.yes, pack)).toBe(true);
      expect(wantsMore(pack.chips.noMore, pack)).toBe(false);
      for (const slot of SLOTS) expect(applyTimeAnswer(parseDose("", pack), pack.slot(slot), pack).doses[slot], slot).toBe(1);
    });
  }
});

describe("a whole prescription dictated in one go", () => {
  const THREE = "शुगर की गोली सुबह और रात एक एक, खाने के बाद। बीपी की गोली सुबह एक, खाली पेट। रात को आधी गोली, खाने के बाद।";

  it("takes the medicines one by one, and each is marked, read back and confirmed on its own", () => {
    let s = run(atFirstMedicine("lines"), [THREE]);
    // the first of three: the page says which one it is, then how to mark its strip
    expect(s).toMatchObject({ step: "mark", medicines: [] });
    expect(s.queue).toHaveLength(2);
    expect(says(s)[0]).toBe("यह दवा: सुबह एक गोली, रात को एक गोली, खाने के बाद।");
    expect(says(s)[1]).toContain("एक लकीर");

    s = run(s, [hi.chips.done]);
    expect(s.step).toBe("readBack");
    // nothing is in the plan before its own read-back is confirmed
    expect(s.medicines).toHaveLength(0);

    // "sahi hai": straight on to the second, without "aur dawa hai?"
    s = run(s, [hi.chips.confirm]);
    expect(s).toMatchObject({ step: "mark", queue: [expect.any(String)] });
    expect(s.medicines).toHaveLength(1);
    expect(says(s)[0]).toBe("यह दवा: सुबह एक गोली, खाने से पहले।");
    expect(says(s)[1]).toContain("दो लकीर");

    s = run(s, [hi.chips.done, hi.chips.confirm, hi.chips.done, hi.chips.confirm]);
    // all three are in: only now "aur dawa hai?"
    expect(s).toMatchObject({ step: "more", queue: [] });
    expect(s.medicines.map((m) => m.doses)).toEqual([
      { morning: 1, afternoon: 0, night: 1 },
      { morning: 1, afternoon: 0, night: 0 },
      { morning: 0, afternoon: 0, night: 0.5 },
    ]);
    expect(s.medicines.map((m) => m.food)).toEqual(["after", "before", "after"]);
    // and still nothing to save before the whole plan is read back and confirmed
    expect(counterPlan(s)).toBeNull();
    s = run(s, [hi.chips.noMore]);
    expect(counterPlan(run(heardOut(s), [hi.chips.confirm]))?.medicines).toHaveLength(3);
  });

  it("'galat' on one of them asks for that one again and keeps the rest waiting", () => {
    let s = run(atFirstMedicine("lines"), [THREE, hi.chips.done, hi.chips.reject]);
    expect(s).toMatchObject({ step: "medicine", medicines: [] });
    expect(s.queue).toHaveLength(2);
    s = run(s, ["सुबह दो गोली", hi.chips.done, hi.chips.confirm]);
    expect(s.medicines.map((m) => m.doses.morning)).toEqual([2]);
    expect(s).toMatchObject({ step: "mark", queue: [expect.any(String)] });
  });

  it("leaves out one that is not daily, says so on screen, and goes on", () => {
    const s = run(atFirstMedicine("lines"), ["सुबह एक गोली खाने के बाद। बुखार होने पर एक गोली। रात को एक गोली।", hi.chips.done, hi.chips.confirm]);
    expect(s).toMatchObject({ step: "mark", problem: "not_daily", about: "बुखार होने पर एक गोली", queue: [] });
    expect(s.draft?.parsed.doses).toEqual({ morning: 0, afternoon: 0, night: 1 });
  });

  it("asks again for one it cannot read, and 'bas' leaves that one out", () => {
    let s = run(atFirstMedicine("lines"), ["पहली दवा सुबह एक गोली, दूसरी दवा सुबह एक गोली नहीं नहीं दो गोली, तीसरी दवा रात को एक गोली", hi.chips.done, hi.chips.confirm]);
    expect(s).toMatchObject({ step: "medicine", about: "दूसरी दवा सुबह एक गोली नहीं नहीं दो गोली" });
    expect(says(s)[0]).toBe(hi.counter.notUnderstood);
    expect(s.queue).toHaveLength(1);
    s = run(s, [hi.chips.noMore]);
    expect(s).toMatchObject({ step: "mark", queue: [], about: null });
    expect(s.draft?.parsed.doses.night).toBe(1);
  });

  it("holds no more than five, and says so on screen", () => {
    const six = ["सुबह", "दोपहर", "रात", "सुबह", "दोपहर", "रात"].map((slot, i) => `${i + 1}. ${slot} को ${i < 3 ? "एक" : "दो"} गोली`).join("\n");
    const s = run(atFirstMedicine("lines"), [six]);
    expect(s).toMatchObject({ step: "mark", problem: "too_many" });
    expect(s.queue).toHaveLength(4);
  });

  it("asks again, and keeps nothing, when two medicines run together without a break", () => {
    const s = run(atFirstMedicine("lines"), ["शुगर की गोली सुबह और रात एक एक खाने के बाद बीपी की गोली सुबह एक खाली पेट"]);
    expect(s).toMatchObject({ step: "medicine", draft: null, queue: [] });
    expect(says(s)[0]).toBe(hi.counter.notUnderstood);
  });

  it("asks again when the medicine giver takes something back", () => {
    const s = run(atFirstMedicine("lines"), ["Subah ek goli, nahi nahi, do goli."]);
    expect(s).toMatchObject({ step: "medicine", draft: null });
    expect(says(s)[0]).toBe(hi.counter.notUnderstood);
  });
});
