import { describe, expect, it } from "vitest";
import { applyTimeAnswer, en, hi, parseDose } from "../src";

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
