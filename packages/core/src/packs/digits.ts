/*
 * The words a phone number is said in. People say a number the same way whichever language
 * the page is in ("nine eight double seven", "nau aath saat"), and a speech recogniser may
 * write English digits in Hindi letters ("नाइन एट"), so every language pack shares this list.
 *
 * Most recognisers write a spoken number as digits already. These words are for the times
 * one does not.
 */

/** One digit, said as a word. */
const DIGITS: Record<string, number> = {
  "शून्य": 0, "ज़ीरो": 0, "ओ": 0, shunya: 0, sunya: 0, zero: 0, oh: 0, o: 0,
  "एक": 1, "वन": 1, ek: 1, one: 1,
  "दो": 2, "टू": 2, do: 2, two: 2,
  "तीन": 3, "थ्री": 3, teen: 3, tin: 3, three: 3,
  "चार": 4, "फ़ोर": 4, char: 4, chaar: 4, four: 4,
  "पाँच": 5, "फ़ाइव": 5, paanch: 5, panch: 5, five: 5,
  "छह": 6, "छः": 6, "छे": 6, "छ": 6, "सिक्स": 6, chhah: 6, chhe: 6, chah: 6, cheh: 6, six: 6,
  "सात": 7, "सेवन": 7, saat: 7, seven: 7,
  "आठ": 8, "एट": 8, aath: 8, eight: 8,
  "नौ": 9, "नाइन": 9, nau: 9, nine: 9,
};

/** "Double seven" is 77 and "triple nine" is 999. */
const REPEATS: Record<string, number> = { double: 2, "डबल": 2, dabal: 2, triple: 3, "ट्रिपल": 3, tripal: 3 };

/**
 * A number said in pairs: "ninety eight, seventy six". In English the next digit joins a
 * round ten ("ninety eight" is 98). In Hindi every pair is one word of its own, which a
 * recogniser writes as digits, so only the round tens are listed.
 */
const PAIRS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  "दस": 10, "बीस": 20, "तीस": 30, "चालीस": 40, "पचास": 50, "साठ": 60, "सत्तर": 70, "अस्सी": 80, "नब्बे": 90,
};

export const PHONE_WORDS = { digits: DIGITS, repeats: REPEATS, pairs: PAIRS };
