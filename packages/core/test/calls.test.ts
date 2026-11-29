import { describe, expect, it } from "vitest";
import {
  begin,
  callScript,
  callSentences,
  counterSentences,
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

describe("picking up the phone is not an answer", () => {
  const greetings: Array<[string, typeof hi]> = [
    ["हेलो", hi],
    ["हेलो? कौन?", hi],
    ["हाँ जी, बोलिए", hi],
    ["हाँ बोलो", hi],
    ["जी बताइए", hi],
    ["haan ji boliye", hi],
    ["Hello?", en],
    ["Yes, speaking", en],
    ["Yes, go ahead", en],
    ["Yes? Who is this?", en],
  ];
  for (const [said, pack] of greetings) it(`"${said}" brings the reminder again and is never a yes`, () => expect(classify(said, pack).kind).toBe("repeat"));

  it("a greeting on a real call is not judged as a yes, and the answer after it is", () => {
    expect(judge(ctx, ["हाँ जी बोलिए"], hi)).toBe("unclear");
    expect(judge(ctx, ["हेलो", "हाँ ले ली"], hi)).toBe("said_yes");
    expect(judge(ctx, ["हाँ जी बोलिए", "अभी नहीं"], hi)).toBe("later");
  });

  it("the call's own 'haan boliye', heard back by a microphone, is not a yes either", () => {
    expect(classify(hi.call.unclear, hi).kind).toBe("repeat");
  });
});

describe("the reminder call", () => {
  it("opens with who it is, the time, each strip, and the question", () => {
    const step = begin(ctx);
    expect(renderLines(step.say, hi)).toEqual([
      "नमस्ते जी।",
      "मैं दवा याद दिलाने वाली कंप्यूटर सहायिका बोल रही हूँ। आपके परिवार ने मुझे लगाया है।",
      "सुबह के आठ बज गए हैं, दवा का समय हो गया है।",
      "अभी दो दवा लेनी हैं।",
      "एक लकीर वाले पत्ते से एक गोली, खाने के बाद।",
      "और दो लकीर वाले पत्ते से भी एक गोली, खाने से पहले।",
      "क्या आपने दवा ले ली?",
    ]);
    expect(step.listen).toBe(true);
  });

  it("says the same thing in English for the on-screen line, sentence for sentence", () => {
    const say = begin({ ...ctx, first: false }).say;
    expect(renderLines(say, en)).toEqual([
      "Hello.",
      "It is 8 in the morning, time for your medicine.",
      "There are two medicines to take now.",
      "One tablet from the strip with one line, after food.",
      "And one tablet from the strip with two lines as well, before food.",
      "Did you take your medicine?",
    ]);
    expect(renderLines(say, hi)).toHaveLength(renderLines(say, en).length);
  });

  it("only names the strips due at that time", () => {
    const night = renderLines(begin({ ...ctx, slot: "night", first: false }).say, hi);
    expect(night).toContain("एक लकीर वाले पत्ते से एक गोली, खाने के बाद।");
    expect(night).toContain("और नीले निशान वाले पत्ते से भी आधी गोली।");
    expect(night.join(" ")).not.toContain("दो लकीर");
  });

  it("says one medicine as one whole sentence, with no count before it", () => {
    const one = [med("m1", { kind: "lines", value: "3" }, [0, 0, 1])];
    expect(renderLines(begin({ ...ctx, plan: { medicines: one }, slot: "night", first: false }).say, hi)).toEqual([
      "नमस्ते जी।",
      "रात के नौ बज गए हैं, दवा का समय हो गया है।",
      "तीन लकीर वाले पत्ते से एक गोली लेनी है, खाने के बाद।",
      "क्या आपने दवा ले ली?",
    ]);
    const two = [med("m1", { kind: "look", value: "छोटी सफ़ेद गोली" }, [2, 0, 0])];
    expect(renderLines(begin({ ...ctx, plan: { medicines: two }, first: false }).say, hi)[2]).toBe("छोटी सफ़ेद गोली, दो गोली लेनी हैं, खाने के बाद।");
  });

  it("keeps a sentence and a number of tablets for every strip, however many there are", () => {
    const three = [
      med("m1", { kind: "lines", value: "1" }, [1, 0, 0]),
      med("m2", { kind: "lines", value: "2" }, [2, 0, 0], "before"),
      med("m3", { kind: "lines", value: "3" }, [0.5, 0, 0], "any"),
    ];
    expect(renderLines(begin({ ...ctx, plan: { medicines: three }, first: false }).say, hi).slice(2, 6)).toEqual([
      "अभी तीन दवा लेनी हैं।",
      "एक लकीर वाले पत्ते से एक गोली, खाने के बाद।",
      "दो लकीर वाले पत्ते से भी दो गोली, खाने से पहले।",
      "और तीन लकीर वाले पत्ते से भी आधी गोली।",
    ]);
    const byPurpose = [med("m1", { kind: "purpose", value: "sugar" }, [1, 0, 0]), med("m2", { kind: "purpose", value: "bp" }, [1, 0, 0], "before")];
    expect(renderLines(begin({ ...ctx, plan: { medicines: byPurpose }, first: false }).say, hi).slice(3, 5)).toEqual([
      "शुगर की एक गोली, खाने के बाद।",
      "और बीपी की भी एक गोली, खाने से पहले।",
    ]);
  });

  it("yes ends the call", () => {
    const step = onHeard(ctx, begin(ctx).state, "हाँ ले ली", hi);
    expect(step.outcome).toBe("said_yes");
    expect(renderLines(step.say, hi)).toEqual(["बहुत अच्छा। अपना ध्यान रखिएगा। नमस्ते।"]);
  });

  it("later ends the call and promises another", () => {
    const step = onHeard(ctx, begin(ctx).state, "अभी नहीं", hi);
    expect(step.outcome).toBe("later");
  });

  it("'what?' repeats the strips and asks again", () => {
    const step = onHeard(ctx, begin(ctx).state, "क्या?", hi);
    expect(step.outcome).toBeUndefined();
    expect(step.listen).toBe(true);
    expect(renderLines(step.say, hi)[0]).toBe("जी, फिर से बताती हूँ।");
    expect(onHeard(ctx, step.state, "हाँ", hi).outcome).toBe("said_yes");
  });

  it("feeling unwell alerts the family at once, whatever else was said", () => {
    const step = onHeard(ctx, begin(ctx).state, "हाँ, पर चक्कर आ रहा है", hi);
    expect(step.outcome).toBe("unwell");
    expect(renderLines(step.say, hi)).toEqual(["आप घबराइए मत। मैं अभी आपके परिवार को ख़बर कर रही हूँ। डॉक्टर को ज़रूर दिखाइए।"]);
  });

  it("silence is never a yes: it asks once more, then gives up", () => {
    const first = onHeard(ctx, begin(ctx).state, null, hi);
    expect(first.outcome).toBeUndefined();
    expect(renderLines(first.say, hi)).toEqual(["माफ़ कीजिए, ठीक से सुनाई नहीं दिया। दवा ले ली हो तो हाँ बोलिए।"]);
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
    expect(script.opening).toBe(
      "नमस्ते जी। सुबह के आठ बज गए हैं, दवा का समय हो गया है। अभी दो दवा लेनी हैं। एक लकीर वाले पत्ते से एक गोली, खाने के बाद। और दो लकीर वाले पत्ते से भी एक गोली, खाने से पहले। क्या आपने दवा ले ली?",
    );
    expect(script.repeat).toBe(`जी, फिर से बताती हूँ। ${script.opening.replace("नमस्ते जी। ", "")}`);
    expect(script.yes).toBe("बहुत अच्छा। अपना ध्यान रखिएगा। नमस्ते।");
    expect(script.who).toBe("मैं दवा याद दिलाने वाली कंप्यूटर सहायिका बोल रही हूँ। आपके परिवार ने मुझे लगाया है।");
  });

  it("speaks as a woman wherever a sentence says 'I'", () => {
    const script = callScript({ ...ctx, first: false }, hi);
    const all = [...Object.values(script), hi.call.practiceDone, hi.call.practiceFail].join(" ");
    for (const feminine of ["बोल रही हूँ", "बताती हूँ", "फ़ोन करूँगी", "ख़बर कर रही हूँ", "बता देती हूँ"]) expect(all).toContain(feminine);
    for (const masculine of ["वाला कंप्यूटर", "करूँगा", "रहा हूँ", "बताता हूँ", "देता हूँ"]) expect(all).not.toContain(masculine);
  });

  it("tells a helper what to give, when someone else gives the medicine", () => {
    const say = renderLines(begin({ ...ctx, first: false, patient: { label: "पापा", callTo: "helper" } }).say, hi);
    expect(say).toEqual([
      "नमस्ते जी।",
      "पापा की सुबह की दवा का समय हो गया है।",
      "अभी दो दवा देनी हैं।",
      "एक लकीर वाले पत्ते से एक गोली, खाने के बाद।",
      "और दो लकीर वाले पत्ते से भी एक गोली, खाने से पहले।",
      "क्या आपने दवा दे दी?",
    ]);
    const one = [med("m1", { kind: "lines", value: "1" }, [2, 0, 0])];
    expect(renderLines(begin({ ...ctx, first: false, plan: { medicines: one }, patient: { label: "पापा", callTo: "helper" } }).say, hi)[2]).toBe("एक लकीर वाले पत्ते से दो गोली देनी हैं, खाने के बाद।");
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
    expect(say).toContain("सुबह वाले डिब्बे के हर पत्ते से एक गोली लेनी है, खाने के बाद।");
    // a strip that cannot go in the box is joined on after it, and the box is not counted aloud
    const mixed = [...boxed, med("c", { kind: "lines", value: "1" }, [2, 0, 0])];
    expect(renderLines(begin({ ...ctx, plan: { medicines: mixed }, first: false }).say, hi).slice(2, 4)).toEqual([
      "सुबह वाले डिब्बे के हर पत्ते से एक गोली लेनी है, खाने के बाद।",
      "और एक लकीर वाले पत्ते से भी दो गोली, खाने के बाद।",
    ]);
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

describe("the sentences prepared before a call", () => {
  const plan = {
    medicines: [med("a", { kind: "lines", value: "1" }, [1, 0, 1]), med("b", { kind: "colour", value: "red" }, [1, 1, 0], "before"), med("c", { kind: "look", value: "chhoti safed goli" }, [0, 0, 1])],
  };
  const answers = ["kya?", "kya?", "kya?", "abhi nahi", "haan", "chakkar aa raha hai", null, null, "pata nahi"];

  for (const [pack, who] of [
    [hi, "patient"],
    [hi, "helper"],
    [en, "patient"],
  ] as const) {
    it(`hold every sentence a call can say (${pack.code}, to the ${who})`, () => {
      const patient = { label: "पापा", callTo: who };
      const ready = new Set(callSentences(patient, plan, pack));
      const said: string[] = [];
      for (const purpose of ["dose", "practice"] as const)
        for (const slot of ["morning", "afternoon", "night"] as const)
          for (const first of [true, false])
            for (let start = 0; start < answers.length; start++) {
              const ctx: CallContext = { purpose, patient, plan, slot, first };
              let step = begin(ctx);
              said.push(...renderLines(step.say, pack));
              for (const answer of answers.slice(start)) {
                if (step.outcome) break;
                step = onHeard(ctx, step.state, answer, pack);
                said.push(...renderLines(step.say, pack));
              }
            }
      const missing = [...new Set(said)].filter((s) => !ready.has(s));
      expect(missing).toEqual([]);
    });
  }

  it("give the pharmacy's fixed questions in each language, and none twice", () => {
    for (const pack of [hi, en]) {
      const all = counterSentences(pack);
      expect(all.length).toBeGreaterThan(15);
      expect(new Set(all).size).toBe(all.length);
      expect(all.every((s) => s.trim().length > 0)).toBe(true);
    }
  });
});
