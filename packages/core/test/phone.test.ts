import { describe, expect, it } from "vitest";
import { en, hi, phoneDigits, wholeNumber } from "../src";

describe("the digits of a phone number said aloud", () => {
  it("takes digits however they are grouped or punctuated", () => {
    for (const said of ["9876543210", "98765 43210", "98765-43210", "9 8 7 6 5 4 3 2 1 0", "9876543210।", "98, 76, 54, 32, 10"]) {
      expect(phoneDigits(said, hi)).toBe("9876543210");
    }
    expect(phoneDigits("९८७६५ ४३२१०", hi)).toBe("9876543210");
    expect(phoneDigits("+91 98765 43210", hi)).toBe("919876543210");
  });

  it("reads digit words in either language, whichever language the page is in", () => {
    for (const pack of [hi, en]) {
      expect(phoneDigits("नौ आठ सात छह पांच", pack)).toBe("98765");
      expect(phoneDigits("nau aath saat chhe paanch", pack)).toBe("98765");
      expect(phoneDigits("nine eight seven six five", pack)).toBe("98765");
      expect(phoneDigits("नाइन एट सेवन सिक्स फाइव", pack)).toBe("98765");
    }
  });

  it("folds spelling the way heard words are folded", () => {
    // with and without a nukta, a chandrabindu or an anusvara
    expect(phoneDigits("ज़ीरो जीरो पाँच पांच फ़ोर फोर", hi)).toBe("005544");
    expect(phoneDigits("छः छह छे", hi)).toBe("666");
  });

  it("skips words that are not part of a number", () => {
    expect(phoneDigits("मेरा नंबर है 98765 43210", hi)).toBe("9876543210");
    expect(phoneDigits("the number is 98765 and then 43210", en)).toBe("9876543210");
    expect(phoneDigits("मरीज़ का मोबाइल नंबर बोलिए।", hi)).toBe("");
  });

  it("says a digit twice after 'double' and three times after 'triple'", () => {
    expect(phoneDigits("double seven", en)).toBe("77");
    expect(phoneDigits("triple nine", en)).toBe("999");
    expect(phoneDigits("डबल 7 ट्रिपल शून्य", hi)).toBe("77000");
    expect(phoneDigits("double oh seven", en)).toBe("007");
    // "double" with no digit after it changes nothing
    expect(phoneDigits("double the number 98", en)).toBe("98");
  });

  it("reads a number said in pairs", () => {
    expect(phoneDigits("ninety eight seventy six", en)).toBe("9876");
    expect(phoneDigits("ninety, eight", en)).toBe("98");
    expect(phoneDigits("twenty zero", en)).toBe("200");
    expect(phoneDigits("ten eleven nineteen", en)).toBe("101119");
    // A Hindi round ten is a pair of its own: it never joins the digit after it.
    expect(phoneDigits("नब्बे आठ", hi)).toBe("908");
    expect(phoneDigits("बीस तीस", hi)).toBe("2030");
  });
});

describe("a whole phone number", () => {
  it("is ten digits, with or without 0 or 91 in front", () => {
    expect(wholeNumber("9876543210")).toBe("9876543210");
    expect(wholeNumber("09876543210")).toBe("9876543210");
    expect(wholeNumber("919876543210")).toBe("9876543210");
  });

  it("is never cut to fit", () => {
    for (const digits of ["", "98765", "987654321", "98765432100", "19876543210", "9198765432100", "929876543210"]) {
      expect(wholeNumber(digits)).toBeNull();
    }
  });
});
