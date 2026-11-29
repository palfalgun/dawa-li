import { describe, expect, it } from "vitest";
import { applyTimeAnswer, en, hi, needsTime, parseDose, splitMedicines, understoodNothing } from "../src";

const d = (morning: number, afternoon: number, night: number) => ({ morning, afternoon, night });

describe("parseDose, Hindi", () => {
  const cases: Array<[string, ReturnType<typeof d>, Partial<{ food: string; days: number | null; purpose: string | null }>?]> = [
    ["शुगर की गोली, सुबह और रात एक एक, खाने के बाद। एक महीने की दवा है।", d(1, 0, 1), { food: "after", days: 30, purpose: "sugar" }],
    ["सुबह एक, रात को एक, खाने के बाद", d(1, 0, 1), { food: "after" }],
    ["सुबह दो गोली रात को एक गोली", d(2, 0, 1)],
    ["दो गोली सुबह और एक गोली रात को", d(2, 0, 1)],
    ["एक गोली सुबह और रात", d(1, 0, 1)],
    ["सिर्फ़ रात को एक गोली", d(0, 0, 1)],
    ["रात को आधी गोली सोते समय", d(0, 0, 0.5)],
    ["सुबह दोपहर रात एक एक गोली खाने के बाद", d(1, 1, 1), { food: "after" }],
    ["बीपी की गोली सुबह एक खाली पेट", d(1, 0, 0), { food: "before", purpose: "bp" }],
    ["दिन में दो बार खाने के बाद", d(1, 0, 1), { food: "after" }],
    ["दिन में तीन बार एक गोली", d(1, 1, 1)],
    ["दिन में दो बार सुबह शाम एक गोली", d(1, 0, 1)],
    ["1-0-1 खाने के बाद, 15 दिन", d(1, 0, 1), { food: "after", days: 15 }],
    ["१-०-१", d(1, 0, 1)],
    ["एक शून्य एक", d(1, 0, 1)],
    ["0-0-1", d(0, 0, 1)],
    ["½-0-½", d(0.5, 0, 0.5)],
    ["101 खाने के बाद", d(1, 0, 1), { food: "after" }],
    ["बीडी खाने के बाद", d(1, 0, 1), { food: "after" }],
    ["टीडीएस", d(1, 1, 1)],
    ["एचएस एक गोली", d(0, 0, 1)],
    ["Metformin 500 mg सुबह एक रात एक", d(1, 0, 1)],
    ["दो हफ्ते की दवा, सुबह एक", d(1, 0, 0), { days: 14 }],
    ["subah ek raat ek khane ke baad", d(1, 0, 1), { food: "after" }],
  ];

  for (const [said, doses, extra] of cases) {
    it(said, () => {
      const got = parseDose(said, hi);
      expect(got.doses).toEqual(doses);
      expect(got.uncertain).toEqual([]);
      expect(got.notDaily).toBeNull();
      if (extra?.food) expect(got.food).toBe(extra.food);
      if (extra && "days" in extra) expect(got.days).toBe(extra.days);
      if (extra && "purpose" in extra) expect(got.purpose).toBe(extra.purpose);
    });
  }

  it("asks for the time when only 'once a day' is said", () => {
    const got = parseDose("रोज़ एक गोली, ओडी", hi);
    expect(got.uncertain).toEqual(["time"]);
    expect(applyTimeAnswer(got, "सुबह", hi).doses).toEqual(d(1, 0, 0));
  });

  it("asks for the time when nothing about time is said", () => {
    expect(parseDose("यह शुगर की गोली है", hi).uncertain).toEqual(["time"]);
  });

  it("never reads a strength as a number of tablets", () => {
    expect(parseDose("2 mg की गोली रात को", hi).doses).toEqual(d(0, 0, 1));
  });

  it("never takes 0-0-0 for a dose", () => {
    for (const said of ["0-0-0", "शून्य शून्य शून्य", "000"]) expect(needsTime(parseDose(said, hi))).toBe(true);
  });
});

describe("asking the time of day afterwards", () => {
  const ask = (medicine: string, answer: string, pack = hi) => applyTimeAnswer(parseDose(medicine, pack), answer, pack);

  it("keeps the number of tablets that was said with the medicine", () => {
    expect(ask("रोज़ दो गोली", "सुबह").doses).toEqual(d(2, 0, 0));
    expect(ask("रोज़ आधी गोली", "रात को").doses).toEqual(d(0, 0, 0.5));
    expect(ask("दिन में एक बार दो गोली", "सुबह").doses).toEqual(d(2, 0, 0));
    expect(ask("Two tablets once a day", "at night", en).doses).toEqual(d(0, 0, 2));
  });

  it("lets a number said with the time win, for each time it was said with", () => {
    expect(ask("रोज़ एक गोली", "सुबह दो रात एक").doses).toEqual(d(2, 0, 1));
    expect(ask("रोज़ दो गोली", "सुबह एक").doses).toEqual(d(1, 0, 0));
  });

  it("takes one tablet when no number was said at all", () => {
    expect(ask("यह शुगर की गोली है", "सुबह और रात").doses).toEqual(d(1, 0, 1));
    expect(ask("ओडी", "सोते समय").doses).toEqual(d(0, 0, 1));
  });

  it("still asks when the answer names no time of day", () => {
    const got = ask("रोज़ एक गोली", "पता नहीं");
    expect(got.uncertain).toEqual(["time"]);
    expect(needsTime(got)).toBe(true);
  });

  it("keeps the food, the days and the purpose that were said first", () => {
    expect(ask("शुगर की गोली, रोज़ एक, खाने के बाद, 15 दिन", "सुबह")).toMatchObject({ doses: d(1, 0, 0), food: "after", days: 15, purpose: "sugar", uncertain: [] });
  });
});

describe("telling a medicine from noise", () => {
  it("knows when nothing about a medicine was said", () => {
    for (const noise of ["हेलो हेलो", "अच्छा", "दवा", "0-0-0", ""]) expect(understoodNothing(parseDose(noise, hi)), noise).toBe(true);
    expect(understoodNothing(parseDose("hello, can you hear me", en))).toBe(true);
  });

  it("does not throw away anything that was understood", () => {
    for (const real of ["रोज़ एक गोली", "roz ek goli", "यह शुगर की गोली है", "खाने के बाद", "एक महीने की दवा", "बीडी", "1-0-1", "दिन में एक बार"])
      expect(understoodNothing(parseDose(real, hi)), real).toBe(false);
  });
});

describe("parseDose, English", () => {
  it("one in the morning and one at night after food for 30 days", () => {
    const got = parseDose("One in the morning and one at night, after food, for 30 days", en);
    expect(got.doses).toEqual(d(1, 0, 1));
    expect(got.food).toBe("after");
    expect(got.days).toBe(30);
  });
  it("twice a day", () => expect(parseDose("One tablet twice a day", en).doses).toEqual(d(1, 0, 1)));
  it("three times a day", () => expect(parseDose("three times a day after meals", en).doses).toEqual(d(1, 1, 1)));
  it("half a tablet at bedtime", () => expect(parseDose("half a tablet at bedtime", en).doses).toEqual(d(0, 0, 0.5)));
  it("BD", () => expect(parseDose("BP tablet, BD", en).doses).toEqual(d(1, 0, 1)));
  it("one zero one", () => expect(parseDose("one zero one", en).doses).toEqual(d(1, 0, 1)));
});

describe("medicines that are not taken every day", () => {
  // A plan only holds doses for every day. "Once a week" must never become "every morning".
  const hindi = [
    "हफ्ते में एक बार एक गोली",
    "हफ़्ते में एक बार, रविवार को",
    "महीने में एक बार",
    "एक दिन छोड़कर एक गोली रात को",
    "हर दूसरे दिन सुबह एक",
    "बुखार होने पर एक गोली",
    "दर्द हो तो एक गोली ले लेना",
    "ज़रूरत पड़ने पर",
    "SOS",
    "हर सोमवार सुबह एक गोली",
    "hafte mein ek baar ek goli",
    "ek din chhod kar",
  ];
  for (const said of hindi) it(said, () => expect(parseDose(said, hi).notDaily).not.toBeNull());

  const english = ["One tablet once a week", "Weekly, one tablet", "Every other day at night", "Alternate days, one in the morning", "Only when needed", "One tablet as needed for pain", "Monday and Thursday, one tablet"];
  for (const said of english) it(said, () => expect(parseDose(said, en).notDaily).not.toBeNull());

  it("does not take days of supply for a weekly medicine", () => {
    for (const said of ["एक महीने की दवा है, सुबह एक", "दो हफ्ते की दवा, सुबह एक", "1-0-1 खाने के बाद, 15 दिन", "रोज़ एक गोली"]) expect(parseDose(said, hi).notDaily, said).toBeNull();
    for (const said of ["One in the morning for 30 days", "One tablet daily for a month", "Twice a day for two weeks"]) expect(parseDose(said, en).notDaily, said).toBeNull();
  });

  it("is not thrown away as noise", () => expect(understoodNothing(parseDose("SOS", hi))).toBe(false));

  it("can be said in the answer to 'when?'", () => {
    expect(applyTimeAnswer(parseDose("रोज़ एक गोली", hi), "सोमवार को सुबह", hi).notDaily).not.toBeNull();
    expect(applyTimeAnswer(parseDose("रोज़ एक गोली", hi), "हफ्ते में एक बार", hi).notDaily).not.toBeNull();
    expect(applyTimeAnswer(parseDose("रोज़ एक गोली", hi), "सुबह", hi).notDaily).toBeNull();
  });
});

describe("'in a day' is not days of supply", () => {
  it("reads 'ek din mein do baar' as twice a day", () => {
    expect(parseDose("एक दिन में दो बार एक गोली", hi)).toMatchObject({ doses: d(1, 0, 1), days: null });
    expect(parseDose("एक दिन में दो बार दो गोली", hi)).toMatchObject({ doses: d(2, 0, 2), days: null });
    expect(parseDose("ek din mein teen baar", hi)).toMatchObject({ doses: d(1, 1, 1), days: null });
  });
  it("still reads days of supply", () => {
    expect(parseDose("सुबह एक गोली, 15 दिन", hi).days).toBe(15);
    expect(parseDose("एक दिन की दवा, सुबह एक", hi).days).toBe(1);
  });
});

describe("parseDose, text as a dictation tool writes it", () => {
  // Digits for numbers, full stops and capitals, a medicine's name and strength in the sentence.
  const cases: Array<[string, ReturnType<typeof d>, Partial<{ food: string; days: number | null }>?]> = [
    ["Raat ko 1/2 goli.", d(0, 0, 0.5)],
    ["रात को 0.5 गोली।", d(0, 0, 0.5)],
    ["Subah 1.5 goli.", d(1.5, 0, 0)],
    ["Glimepiride 2, subah ek goli.", d(1, 0, 0)],
    ["Amlodipine 2.5 mg, subah ek goli.", d(1, 0, 0)],
    ["Atenolol 100, raat ko ek goli.", d(0, 0, 1)],
    ["Allegra 120, raat ko ek goli.", d(0, 0, 1)],
    ["Dopahar 2 baje ek goli.", d(0, 1, 0)],
    ["Subah khane se aadha ghanta pehle ek goli.", d(1, 0, 0), { food: "before" }],
    ["Subah 1, dopahar 0, raat 1.", d(1, 0, 1)],
    ["दोपहर को नहीं, सुबह और रात एक एक", d(1, 0, 1)],
    ["2. Raat ko ek goli.", d(0, 0, 1)],
    ["T.D.S.", d(1, 1, 1)],
    ["1-1-1.", d(1, 1, 1)],
    ["Glimepiride 2, 1-0-1.", d(1, 0, 1)],
    ["Metformin 500, din mein do baar, khane ke baad.", d(1, 0, 1), { food: "after", days: null }],
  ];
  for (const [said, doses, extra] of cases) {
    it(said, () => {
      const got = parseDose(said, hi);
      expect(got.doses).toEqual(doses);
      expect(got.unclear).toBe(false);
      if (extra?.food) expect(got.food).toBe(extra.food);
      if (extra && "days" in extra) expect(got.days).toBe(extra.days);
    });
  }

  it("reads halves in English too", () => {
    expect(parseDose("1/2 tablet at night.", en).doses).toEqual(d(0, 0, 0.5));
    expect(parseDose("One and a half tablets in the morning.", en).doses).toEqual(d(1.5, 0, 0));
  });

  it("leaves out a medicine that is only for when it is needed, however it is put", () => {
    for (const said of ["Dard ho toh ek goli.", "Week mein ek baar ek goli."]) expect(parseDose(said, hi).notDaily, said).toBeTruthy();
  });
});

describe("parseDose, words that must be said again", () => {
  it("does not guess when the medicine giver takes something back", () => {
    for (const said of ["Subah ek goli, nahi nahi, do goli.", "रात को एक गोली, नहीं, आधी गोली।", "Raat ko, umm, matlab subah ek goli."]) {
      expect(parseDose(said, hi).unclear, said).toBe(true);
    }
    expect(parseDose("One tablet in the morning, no no, two tablets.", en).unclear).toBe(true);
  });

  it("does not blend two medicines into one", () => {
    for (const said of [
      "शुगर की गोली सुबह और रात एक एक खाने के बाद बीपी की गोली सुबह एक खाली पेट",
      "Subah khali pet ek goli aur raat ko khane ke baad ek goli",
      "Metformin 1-0-1 Amlodipine 1-0-0",
      "Metformin twice a day after food, Amlodipine once in the morning",
    ]) {
      expect(parseDose(said, hi).unclear, said).toBe(true);
    }
  });

  it("does not guess when the numbers cannot be matched to the times of day", () => {
    expect(parseDose("Ek goli subah, dopahar ko do, raat ko ek.", hi).unclear).toBe(true);
    // the number before each time of day, all the way through, is clear
    expect(parseDose("Do goli subah, ek goli raat ko, ek mahine ki dawa", hi)).toMatchObject({ doses: d(2, 0, 1), days: 30, unclear: false });
  });

  it("does not guess whether a small number after a name is the strength or the number of tablets", () => {
    for (const said of ["Glimepiride 2 BD.", "Glimepiride 2 OD", "ग्लिमेपिराइड 2 बीडी", "Glimepiride 2 subah"]) expect(parseDose(said, hi).unclear, said).toBe(true);
    // with "goli" beside the count, or a count that has one elsewhere, it is clear
    expect(parseDose("Glimepiride 2 goli BD", hi)).toMatchObject({ doses: d(2, 0, 2), unclear: false });
    expect(parseDose("Glimepiride 2, subah ek goli.", hi)).toMatchObject({ doses: d(1, 0, 0), unclear: false });
    // a number said as a word is a count
    expect(parseDose("Amlodipine ek subah", hi)).toMatchObject({ doses: d(1, 0, 0), unclear: false });
    expect(parseDose("This is the BP tablet, Amlodipine, one in the morning.", en)).toMatchObject({ doses: d(1, 0, 0), unclear: false });
    // and plain words before a number are not a name
    expect(parseDose("Roz 2 BD", hi)).toMatchObject({ doses: d(2, 0, 2), unclear: false });
    expect(parseDose("Sugar ki goli 2 BD", hi)).toMatchObject({ doses: d(2, 0, 2), unclear: false });
    expect(parseDose("Metformin 500 subah shaam ek ek", hi)).toMatchObject({ doses: d(1, 0, 1), unclear: false });
  });

  it("still reads a plain 'none in the afternoon', a lone 'nahi' and an ordinary sentence", () => {
    expect(parseDose("दोपहर को नहीं, सुबह और रात एक एक", hi).unclear).toBe(false);
    expect(parseDose("Subah ek goli, subah nashte ke baad", hi).unclear).toBe(false);
    // "nahi" on its own is an answer ("no more medicines"), not a medicine
    expect(parseDose("nahi", hi).unclear).toBe(false);
    expect(understoodNothing(parseDose("nahi", hi))).toBe(true);
  });

  it("asks the time again after an answer that takes itself back", () => {
    const asked = parseDose("रोज़ एक गोली", hi);
    expect(needsTime(applyTimeAnswer(asked, "nahi nahi, raat ko", hi))).toBe(true);
    expect(applyTimeAnswer(asked, "raat ko", hi).doses).toEqual(d(0, 0, 1));
  });
});

describe("splitMedicines", () => {
  const doses = (text: string, pack = hi) => splitMedicines(text, pack).map((piece) => parseDose(piece, pack).doses);

  it("splits a prescription said in one go, by purpose, by food and by the time of day", () => {
    expect(doses("शुगर की गोली सुबह और रात एक एक, खाने के बाद। बीपी की गोली सुबह एक, खाली पेट। रात को आधी गोली, खाने के बाद।")).toEqual([d(1, 0, 1), d(1, 0, 0), d(0, 0, 0.5)]);
    expect(doses("Sugar ki goli subah do aur raat ko ek. BP ki goli dopahar ko ek. Gas ki goli subah khali pet ek.")).toEqual([d(2, 0, 1), d(0, 1, 0), d(1, 0, 0)]);
  });

  it("splits at a name with a strength, at a list number and at written shorthand", () => {
    expect(doses("Metformin 500 mg subah aur raat ko ek-ek goli, khane ke baad. Amlodipine 5 mg subah ek goli. Atorvastatin 10 mg raat ko ek goli.")).toEqual([d(1, 0, 1), d(1, 0, 0), d(0, 0, 1)]);
    expect(doses("1. शुगर की गोली: सुबह और रात एक-एक, खाने के बाद।\n2. बीपी की गोली: सुबह एक।\n3. कोलेस्ट्रॉल की गोली: रात को एक।")).toEqual([d(1, 0, 1), d(1, 0, 0), d(0, 0, 1)]);
    expect(doses("Metformin 1-0-1, Amlodipine 1-0-0, Atorvastatin 0-0-1.")).toEqual([d(1, 0, 1), d(1, 0, 0), d(0, 0, 1)]);
  });

  it("splits at 'agli dawa', 'doosri', 'second' and 'next'", () => {
    expect(doses("Subah ek goli khane ke baad, agli dawa raat ko ek goli, agli dawa subah aur raat ek-ek")).toEqual([d(1, 0, 0), d(0, 0, 1), d(1, 0, 1)]);
    expect(doses("पहली दवा सुबह दो गोली खाने के बाद, दूसरी दवा सुबह एक गोली खाली पेट, तीसरी दवा रात को एक गोली")).toEqual([d(2, 0, 0), d(1, 0, 0), d(0, 0, 1)]);
    expect(doses("First medicine 1-0-1 after food, second 0-0-1, third 1-1-1 before food", en)).toEqual([d(1, 0, 1), d(0, 0, 1), d(1, 1, 1)]);
  });

  it("keeps a medicine that is not daily apart from the daily ones beside it", () => {
    const pieces = splitMedicines("सुबह एक गोली खाने के बाद। बुखार होने पर एक गोली। रात को एक गोली।", hi);
    expect(pieces.map((piece) => Boolean(parseDose(piece, hi).notDaily))).toEqual([false, true, false]);
  });

  it("leaves one medicine whole, in the words it was said in", () => {
    for (const said of [
      "शुगर की गोली, सुबह और रात एक एक, खाने के बाद। एक महीने की दवा है।",
      "1-0-1 खाने के बाद, 15 दिन",
      "Metformin 500 mg. Subah ek, raat ek. Khane ke baad. 30 din.",
      "B.D. khane ke baad. 15 din ki dawa.",
      "यह शुगर की गोली है। सुबह और रात एक एक।",
      "Subah: 1 goli. Raat: 1 goli.",
      "- Subah ek goli\n- Raat ko ek goli",
      "Subah ek goli. Yeh sugar ki goli hai. 30 din ki dawa.",
      "Amlodipine 2.5 mg, subah ek goli.",
      "T.D.S. khane ke baad.",
      "sahi hai",
    ]) {
      expect(splitMedicines(said, hi), said).toEqual([said]);
    }
    expect(splitMedicines("First thing in the morning, one tablet.", en)).toHaveLength(1);
    expect(splitMedicines("   ", hi)).toEqual([]);
  });

  it("leaves out the words that only say another medicine starts", () => {
    expect(splitMedicines("Sugar tablet, one in the morning and one at night, after food. Next medicine: BP tablet, one in the morning.", en)).toEqual([
      "Sugar tablet, one in the morning and one at night, after food",
      "BP tablet, one in the morning",
    ]);
    expect(splitMedicines("सुबह एक गोली, खाने के बाद। अगली दवा। रात को एक गोली।", hi)).toEqual(["सुबह एक गोली, खाने के बाद", "रात को एक गोली"]);
  });
});
