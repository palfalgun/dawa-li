import { describe, expect, it } from "vitest";
import {
  begin,
  callScript,
  clashes,
  classify,
  confirms,
  en,
  hi,
  judge,
  nextCount,
  onHeard,
  parseDose,
  practiceItems,
  renderLines,
  supply,
  tabletsLeft,
  wantsMore,
  type AnswerKind,
  type CallContext,
  type Medicine,
} from "../src";

const med = (id: string, cue: Medicine["cue"], doses: [number, number, number], food: Medicine["food"] = "after"): Medicine => ({
  id,
  cue,
  doses: { morning: doses[0], afternoon: doses[1], night: doses[2] },
  food,
  days: 30,
});

const medicines = [
  med("m1", { kind: "lines", value: "1" }, [1, 0, 1]),
  med("m2", { kind: "lines", value: "2" }, [1, 0, 0], "before"),
  med("m3", { kind: "colour", value: "blue" }, [0, 0, 0.5], "any"),
];

const ctx: CallContext = { purpose: "dose", patient: { label: "पापा", callTo: "patient" }, plan: { medicines }, slot: "morning", first: true };

describe("sorting answers, Hindi", () => {
  const table: Array<[string | null, AnswerKind]> = [
    ["हाँ", "yes"],
    ["हां", "yes"],
    ["हा", "yes"],
    ["जी", "yes"],
    ["जी हाँ ले ली", "yes"],
    ["ले ली", "yes"],
    ["खा ली बेटा", "yes"],
    ["हो गया", "yes"],
    ["haan", "yes"],
    ["नहीं", "later"],
    ["अभी नहीं", "later"],
    ["नहीं ली", "later"],
    ["जी नहीं", "later"],
    ["हाँ, अभी लेता हूँ", "later"],
    ["बाद में", "later"],
    ["अभी खाना नहीं खाया", "later"],
    ["थोड़ी देर रुको", "later"],
    ["हाँ नहीं ली अभी", "later"],
    ["क्या?", "repeat"],
    ["कौन सी गोली?", "repeat"],
    ["फिर से बोलो", "repeat"],
    ["सुनाई नहीं दिया", "repeat"],
    ["समझ नहीं आया", "repeat"],
    ["चक्कर आ रहा है", "unwell"],
    ["हाँ ले ली पर चक्कर आ रहा है", "unwell"],
    ["दो बार खा ली", "unwell"],
    ["गलत गोली खा ली", "unwell"],
    ["सीने में दर्द है", "unwell"],
    ["तबीयत ठीक नहीं है", "unwell"],
    ["उल्टी हो गई", "unwell"],
    ["", "unclear"],
    [null, "unclear"],
    ["टीवी चल रहा है", "unclear"],
    ["अरे बहू", "unclear"],
  ];
  for (const [said, kind] of table) it(`${JSON.stringify(said)} is ${kind}`, () => expect(classify(said, hi).kind).toBe(kind));

  it("a yes the recogniser was unsure about is asked again", () => {
    expect(classify("हाँ", hi, 0.3).kind).toBe("unclear");
    expect(classify("हाँ", hi, 0.9).kind).toBe("yes");
  });
  it("an unsure 'unwell' still counts as unwell", () => expect(classify("चक्कर", hi, 0.2).kind).toBe("unwell"));
});

describe("sorting answers, English", () => {
  const table: Array<[string, AnswerKind]> = [
    ["Yes", "yes"],
    ["Yes, I took it", "yes"],
    ["I have taken it", "yes"],
    ["No", "later"],
    ["Not yet", "later"],
    ["I haven't taken it", "later"],
    ["I will take it later", "later"],
    ["What?", "repeat"],
    ["Which one?", "repeat"],
    ["Sorry, say again", "repeat"],
    ["I feel dizzy", "unwell"],
    ["Yes but I have chest pain", "unwell"],
    ["I took it twice", "unwell"],
    ["hmm", "unclear"],
  ];
  for (const [said, kind] of table) it(`${said} is ${kind}`, () => expect(classify(said, en).kind).toBe(kind));
});

describe("the reminder call", () => {
  it("opens with who it is, the time, each strip, and the question", () => {
    const step = begin(ctx);
    expect(renderLines(step.say, hi)).toEqual([
      "नमस्ते।",
      "मैं दवा याद दिलाने वाला कंप्यूटर सहायक हूँ। आपके परिवार ने मुझे लगाया है।",
      "सुबह के आठ बजे हैं।",
      "एक लकीर वाले पत्ते से एक गोली, खाने के बाद।",
      "दो लकीर वाले पत्ते से एक गोली, खाने से पहले।",
      "दवा ले ली?",
    ]);
    expect(step.listen).toBe(true);
  });

  it("says the same thing in English for the on-screen line", () => {
    expect(renderLines(begin({ ...ctx, first: false }).say, en)).toEqual([
      "Hello.",
      "It is 8 in the morning.",
      "One tablet from the strip with one line, after food.",
      "One tablet from the strip with two lines, before food.",
      "Did you take your medicine?",
    ]);
  });

  it("only names the strips due at that time", () => {
    const night = renderLines(begin({ ...ctx, slot: "night", first: false }).say, hi);
    expect(night).toContain("एक लकीर वाले पत्ते से एक गोली, खाने के बाद।");
    expect(night).toContain("नीले निशान वाले पत्ते से आधी गोली।");
    expect(night.join(" ")).not.toContain("दो लकीर");
  });

  it("yes ends the call", () => {
    const step = onHeard(ctx, begin(ctx).state, "हाँ ले ली", hi);
    expect(step.outcome).toBe("said_yes");
    expect(renderLines(step.say, hi)).toEqual(["बहुत अच्छा। धन्यवाद।"]);
  });

  it("later ends the call and promises another", () => {
    const step = onHeard(ctx, begin(ctx).state, "अभी नहीं", hi);
    expect(step.outcome).toBe("later");
  });

  it("'what?' repeats the strips and asks again", () => {
    const step = onHeard(ctx, begin(ctx).state, "क्या?", hi);
    expect(step.outcome).toBeUndefined();
    expect(step.listen).toBe(true);
    expect(renderLines(step.say, hi)[0]).toBe("फिर से सुनिए।");
    expect(onHeard(ctx, step.state, "हाँ", hi).outcome).toBe("said_yes");
  });

  it("feeling unwell alerts the family at once, whatever else was said", () => {
    const step = onHeard(ctx, begin(ctx).state, "हाँ, पर चक्कर आ रहा है", hi);
    expect(step.outcome).toBe("unwell");
    expect(renderLines(step.say, hi)).toEqual(["आपके परिवार को ख़बर दी जा रही है। डॉक्टर को दिखाइए।"]);
  });

  it("silence is never a yes: it asks once more, then gives up", () => {
    const first = onHeard(ctx, begin(ctx).state, null, hi);
    expect(first.outcome).toBeUndefined();
    expect(renderLines(first.say, hi)).toEqual(["दवा ले ली हो तो हाँ बोलिए।"]);
    const second = onHeard(ctx, first.state, null, hi);
    expect(second.outcome).toBe("unclear");
  });

  it("judges a whole transcript with our own rules", () => {
    expect(judge(ctx, ["क्या?", "हाँ ले ली"], hi)).toBe("said_yes");
    expect(judge(ctx, ["टीवी", "कुछ नहीं"], hi)).toBe("later");
    expect(judge(ctx, [], hi)).toBe("unclear");
    expect(judge(ctx, ["Yes, I took it"], en)).toBe("said_yes");
  });

  it("gives a calling service every sentence it may need", () => {
    const script = callScript({ ...ctx, first: false }, hi);
    expect(script.opening).toBe("नमस्ते। सुबह के आठ बजे हैं। एक लकीर वाले पत्ते से एक गोली, खाने के बाद। दो लकीर वाले पत्ते से एक गोली, खाने से पहले। दवा ले ली?");
    expect(script.yes).toBe("बहुत अच्छा। धन्यवाद।");
    expect(script.who).toBe("मैं दवा याद दिलाने वाला कंप्यूटर सहायक हूँ। आपके परिवार ने मुझे लगाया है।");
  });

  it("asks a helper to give the medicine when someone else gives it", () => {
    const say = renderLines(begin({ ...ctx, first: false, patient: { label: "पापा", callTo: "helper" } }).say, hi);
    expect(say[1]).toBe("पापा को सुबह की दवा दे दीजिए।");
    expect(say.at(-1)).toBe("दवा दे दी?");
  });
});

describe("the practice call", () => {
  const practice: CallContext = { ...ctx, purpose: "practice", first: true };

  it("asks him to pick up each medicine in turn", () => {
    const one = begin(practice);
    expect(renderLines(one.say, hi).at(-1)).toBe("एक लकीर वाला पत्ता हाथ में उठाइए। मिल जाए तो हाँ बोलिए।");
    const two = onHeard(practice, one.state, "हाँ", hi);
    expect(renderLines(two.say, hi).at(-1)).toBe("दो लकीर वाला पत्ता हाथ में उठाइए। मिल जाए तो हाँ बोलिए।");
    const three = onHeard(practice, two.state, "हाँ मिल गया", hi);
    expect(renderLines(three.say, hi).at(-1)).toBe("नीला निशान वाला पत्ता हाथ में उठाइए। मिल जाए तो हाँ बोलिए।");
    expect(onHeard(practice, three.state, "हाँ", hi).outcome).toBe("practice_ok");
  });

  it("tells the family when he cannot find one", () => {
    const one = begin(practice);
    const again = onHeard(practice, one.state, "नहीं मिला", hi);
    expect(again.outcome).toBeUndefined();
    expect(onHeard(practice, again.state, "नहीं मिल रहा", hi).outcome).toBe("practice_failed");
  });

  it("practises boxes once per time of day", () => {
    const boxed = [med("a", { kind: "box", value: "" }, [1, 0, 1]), med("b", { kind: "box", value: "" }, [1, 0, 0])];
    expect(practiceItems(boxed).map((i) => i.slot)).toEqual(["morning", "night"]);
    const say = renderLines(begin({ ...ctx, plan: { medicines: boxed }, first: false }).say, hi);
    expect(say).toContain("सुबह वाले डिब्बे के हर पत्ते से एक गोली, खाने के बाद।");
  });
});

describe("pehchaan and supply", () => {
  it("never lets two medicines share a description", () => {
    expect(clashes({ kind: "lines", value: "1" }, medicines)).toBe(true);
    expect(clashes({ kind: "lines", value: "3" }, medicines)).toBe(false);
    expect(clashes({ kind: "look", value: "छोटी सफ़ेद गोली" }, [med("x", { kind: "look", value: "छोटी सफेद गोली।" }, [1, 0, 0])])).toBe(true);
  });
  it("hands out the next free number of lines", () => expect(nextCount("lines", medicines)).toBe(3));
  it("reads sahi hai and galat", () => {
    expect(confirms("सही है", hi)).toBe(true);
    expect(confirms("नहीं, गलत है", hi)).toBe(false);
    expect(confirms("हम्म", hi)).toBeNull();
  });
  it("does not take words that carry on dictating, or its own read-back, as sahi hai", () => {
    for (const said of ["ठीक है, अगली दवा सुबह एक गोली", "जी, रात को एक गोली", "haan ji BP ki goli subah ek", "Theek hai, 1-0-1"]) {
      expect(confirms(said, hi), said).toBeNull();
    }
    expect(confirms("ok next one is morning one tablet", en)).toBeNull();
    expect(confirms("एक लकीर वाला पत्ता: सुबह एक गोली, रात को आधी गोली, खाने के बाद। 30 दिन की दवा। सही है?", hi)).toBeNull();
    // a plain yes still counts, however it is spelled or dressed up
    for (const said of ["हाँ जी, सही है", "Haan ji, bilkul sahi hai.", "ek dum sahi hai", "Thik hai."]) expect(confirms(said, hi), said).toBe(true);
    // and a no still beats everything
    expect(confirms("नहीं, सुबह एक गोली गलत है", hi)).toBe(false);
  });
  it("reads the spellings a dictation tool writes", () => {
    expect(parseDose("Subha ek goli, khaane ke baad.", hi)).toMatchObject({ doses: { morning: 1, afternoon: 0, night: 0 }, food: "after" });
    expect(parseDose("Ek goli subah, ek goli sham ko.", hi).doses).toEqual({ morning: 1, afternoon: 0, night: 1 });
    expect(parseDose("Raat ko adhi goli.", hi).doses.night).toBe(0.5);
    expect(parseDose("ढाई गोली सुबह", hi).doses.morning).toBe(2.5);
    // "saath" is also "with": "khane ke saath" is not sixty days of tablets
    expect(parseDose("khane ke saath din mein do baar", hi).days).toBeNull();
    expect(wantsMore("Aur hain.", hi)).toBe(true);
    expect(wantsMore("और नहीं", hi)).toBe(false);
  });
  it("warns five days before the tablets run out", () => {
    const plan = { medicines, startDate: "2026-11-01" };
    expect(supply(plan, "2026-11-20").warn).toBe(false);
    expect(supply(plan, "2026-11-26")).toMatchObject({ lastDay: "2026-11-30", daysLeft: 5, warn: true });
  });
  it("knows how many tablets should be left, for the monthly count", () => {
    expect(tabletsLeft(medicines[0], "2026-11-01", "2026-11-11")).toBe(40);
  });
});
