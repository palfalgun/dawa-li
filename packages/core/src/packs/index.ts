import type { LangCode } from "../types";
import { en } from "./en";
import { hi } from "./hi";
import type { Pack } from "./types";

export type { Pack } from "./types";

/** Every language the product can speak. Add a pack here to add a language. */
export const PACKS: Record<LangCode, Pack> = { hi, en };

export const LANGUAGES: LangCode[] = ["hi", "en"];

export const getPack = (code: string | undefined): Pack => PACKS[(code as LangCode) ?? "hi"] ?? hi;

export { en, hi };
