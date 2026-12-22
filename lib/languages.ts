// Languages a candidate may use besides English, and the words we tell the speech service to expect
// (DECISIONS.md #66). Shared by the server and the browser.
import type { Word } from "./types";

export interface Language {
  code: string;
  name: string;
  /** Checked with real recordings or the evaluation suite. Everything else is offered as "beta". */
  tested?: boolean;
}

/** Deepgram Nova-3 multilingual, without English and regional duplicates. Yiddish isn't supported there. */
export const LANGUAGES: Language[] = [
  { code: "af", name: "Afrikaans" }, { code: "ar", name: "Arabic" }, { code: "be", name: "Belarusian" }, { code: "bn", name: "Bengali" },
  { code: "bs", name: "Bosnian" }, { code: "bg", name: "Bulgarian" }, { code: "ca", name: "Catalan" }, { code: "zh-HK", name: "Chinese (Cantonese)" },
  { code: "zh", name: "Chinese (Mandarin)" }, { code: "hr", name: "Croatian" }, { code: "cs", name: "Czech" }, { code: "da", name: "Danish" },
  { code: "nl", name: "Dutch" }, { code: "et", name: "Estonian" }, { code: "fi", name: "Finnish" }, { code: "nl-BE", name: "Flemish" },
  { code: "fr", name: "French" }, { code: "gl", name: "Galician" }, { code: "de", name: "German" }, { code: "el", name: "Greek" },
  { code: "gu", name: "Gujarati" }, { code: "he", name: "Hebrew", tested: true }, { code: "hi", name: "Hindi" }, { code: "hu", name: "Hungarian" },
  { code: "id", name: "Indonesian" }, { code: "it", name: "Italian" }, { code: "ja", name: "Japanese" }, { code: "kn", name: "Kannada" },
  { code: "ko", name: "Korean" }, { code: "lv", name: "Latvian" }, { code: "lt", name: "Lithuanian" }, { code: "mk", name: "Macedonian" },
  { code: "ms", name: "Malay" }, { code: "mr", name: "Marathi" }, { code: "no", name: "Norwegian" }, { code: "fa", name: "Persian" },
  { code: "pl", name: "Polish" }, { code: "pt", name: "Portuguese" }, { code: "ro", name: "Romanian" }, { code: "ru", name: "Russian" },
  { code: "sr", name: "Serbian" }, { code: "sk", name: "Slovak" }, { code: "sl", name: "Slovenian" }, { code: "es", name: "Spanish" },
  { code: "sv", name: "Swedish" }, { code: "tl", name: "Tagalog" }, { code: "ta", name: "Tamil" }, { code: "te", name: "Telugu" },
  { code: "th", name: "Thai" }, { code: "tr", name: "Turkish" }, { code: "uk", name: "Ukrainian" }, { code: "vi", name: "Vietnamese" },
  { code: "xh", name: "Xhosa" }, { code: "zu", name: "Zulu" },
];
const BY_CODE = new Map(LANGUAGES.map((l) => [l.code, l]));

/** More languages at once make mishearing likelier. */
export const MAX_EXTRA_LANGUAGES = 2;
/** Long lists pull ordinary words toward lookalikes ("nicks" became "nikkah" in testing), so keep it short. */
export const MAX_TERMS = 10;
/** Twice as many with another language on, since its words are listed in both alphabets. */
export const maxTerms = (languages: string[]) => (languages.length ? MAX_TERMS * 2 : MAX_TERMS);

export function languageName(code: string): string {
  return BY_CODE.get(code)?.name ?? code;
}

export function cleanLanguages(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  return [...new Set(x.filter((c): c is string => typeof c === "string" && BY_CODE.has(c)))].slice(0, MAX_EXTRA_LANGUAGES);
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j ? Math.min(up + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : i], []);
  return row[b.length];
}
/** The same word in another spelling, such as "chalef" and "chalaf". Two spellings only compete with each other. */
const sameTerm = (a: string, b: string) => a === b || (a[0] === b[0] && Math.min(a.length, b.length) >= 4 && distance(a, b) <= (Math.max(a.length, b.length) >= 8 ? 2 : 1));

/** Expected words from a model reply: short, letters only, no duplicates. */
export function cleanTerms(x: unknown, max = MAX_TERMS): string[] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of x) {
    if (typeof raw !== "string") continue;
    const t = raw.trim().replace(/\s+/g, " ");
    if (t.length < 2 || t.length > 40 || t.split(" ").length > 3 || !/^[\p{L}\p{M}\p{N}' ’׳״"-]+$/u.test(t)) continue;
    const k = t.toLowerCase();
    if ([...seen].some((s) => sameTerm(s, k))) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** The newest words come first, so the oldest drop out when the list is full. */
export const mergeTerms = (fresh: string[], old: string[], max = MAX_TERMS) => cleanTerms([...fresh, ...old], max);

/** Language settings for a Deepgram request, the same for the live transcript and the saved one. */
export function sttLanguageParams(languages: string[], terms: string[]): [string, string][] {
  return [
    ...(languages.length ? ([["language", "multi"], ["language_hint", "en"], ...languages.map((l) => ["language_hint", l])] as [string, string][]) : ([["language", "en"]] as [string, string][])),
    ...terms.map((t) => ["keyterm", t] as [string, string]),
  ];
}

const base = (c: string) => c.toLowerCase().split("-")[0];
/** The speech service can mix these up, so one counts as the other. */
const ALIKE = [["no", "nb", "nn", "da", "sv"], ["hr", "sr", "bs", "sl"], ["id", "ms"], ["cs", "sk"], ["hi", "ur", "mr"], ["es", "ca", "gl", "pt"], ["ru", "uk", "be", "bg", "mk"], ["nl", "af"], ["xh", "zu"]];
const alike = (a: string, b: string) => a === b || ALIKE.some((g) => g.includes(a) && g.includes(b));

export function meanConfidence(words: Pick<Word, "c">[]): number {
  const c = words.map((w) => w.c).filter((n): n is number => typeof n === "number");
  return c.length ? c.reduce((s, n) => s + n, 0) / c.length : 0;
}

/**
 * The language of an answer given almost entirely in one that isn't turned on, or null.
 * Cautious on purpose: when in doubt, the answer goes through as usual.
 */
export function unexpectedLanguage(words: Pick<Word, "w" | "l" | "c">[], on: string[]): string | null {
  if (words.length < 3 || meanConfidence(words) < 0.7) return null;
  const counts = new Map<string, number>();
  for (const w of words) counts.set(base(w.l ?? "en"), (counts.get(base(w.l ?? "en")) ?? 0) + 1);
  const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
  if (top === "en" || n / words.length < 0.6) return null;
  if (on.some((o) => alike(base(o), top))) return null;
  return LANGUAGES.find((l) => base(l.code) === top)?.code ?? null;
}

const UM = /^(u+m+|u+h+m*|h+m+|m{2,}|e+h+|e+r+m*|a+h+|mhmm|mm-mm|uh-uh|uh-huh|nuh-uh)$/;
const isUm = (w: string) => UM.test(w.toLowerCase().replace(/[^a-z-]/g, ""));

/**
 * Multilingual transcription leaves out "um" and "uh", which the filler count needs. They're taken from an
 * English transcription of the same recording and put back where they were said, unless something else was heard there.
 */
export function addFillers(words: Word[], english: Word[]): Word[] {
  const extra = english.filter((f) => {
    if (!isUm(f.w)) return false;
    const len = Math.max(0.01, f.end - f.start);
    return !words.some((w) => isUm(w.w) ? Math.abs(w.start - f.start) < 0.4 : (Math.min(w.end, f.end) - Math.max(w.start, f.start)) / len > 0.5);
  });
  return extra.length ? [...words, ...extra].sort((a, b) => a.start - b.start) : words;
}

export const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
/** Transcript text after addFillers. Languages written without spaces keep the service's own text. */
export function textOf(words: Word[], original: string, changed: boolean): string {
  return !changed || NO_SPACES.test(original) ? original : words.map((w) => w.w).join(" ");
}

/** Share of words said in another language. */
export function otherLanguageShare(words: Pick<Word, "l">[]): number {
  return words.length ? words.filter((w) => w.l && base(w.l) !== "en").length / words.length : 0;
}

/** Anything the English interviewer's voice can't read, such as Hebrew letters. */
export const NON_LATIN = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;

export const ENGLISH_LINE = "I couldn't follow that language. Please give that answer again in English.";
