// What was really said: noises, misheard words and repeated sounds (DECISIONS.md #68-70). Pure, unit-tested.
import type { Unclear, Word } from "./types";

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
const tokens = (words: Pick<Word, "w">[]) => words.map((w) => bare(w.w)).filter(Boolean);

/** Hums, hesitation sounds, and single consonants, which is how the speech service writes "ffff" or "shhh". */
const NOISE = /^(?:m*h*m+|u+h+m*|u+m+|e+h+|a+h+|o+h+|e+r+m*|h+u+h+|u+huh|f+|s+h*|[b-df-hj-np-tv-z])$/;

/** True when nothing in it is a word. */
export function isNoiseOnly(words: Pick<Word, "w">[]): boolean {
  const t = tokens(words);
  return t.length > 0 && t.every((w) => NOISE.test(w));
}

/** Two separate transcriptions of real speech mostly agree. Of hums and groans, each makes up different words. */
export function sameSpeech(a: Pick<Word, "w">[], b: Pick<Word, "w">[]): boolean {
  const x = tokens(a);
  const y = tokens(b);
  const left = [...y];
  let shared = 0;
  for (const w of x) {
    const k = left.indexOf(w);
    if (k < 0) continue;
    left.splice(k, 1);
    shared++;
  }
  return shared / Math.max(1, x.length, y.length) >= 0.34;
}

const COMMON = new Set("you your youre the and are for that this they them those these all with was were not but have".split(" "));
/** Did the second transcription hear the offending words too? Needs at least one telling word, and half of them. */
export function heardAgain(offending: string[], second: Pick<Word, "w">[]): boolean {
  const wanted = [...new Set(offending.flatMap((s) => s.split(/\s+/)).map(bare).filter((w) => w.length > 2 && !COMMON.has(w)))];
  if (!wanted.length) return true; // nothing to look for, so this check can't say
  const got = new Set(tokens(second));
  return wanted.filter((w) => got.has(w)).length >= wanted.length / 2;
}

/** A word scored below this may have been misheard. */
export const UNSURE_WORD = 0.7;
const MAX_UNCLEAR = 8;
/** Mixing these up changes nothing worth a second look. */
const SMALL = new Set("a an the and or but so of to in on at it is as i".split(" "));

type Spoken = Pick<Word, "w" | "c" | "l">;
const isWord = (w: Spoken) => !!bare(w.w) && !NOISE.test(bare(w.w));
const unsure = (w: Spoken) => typeof w.c === "number" && w.c < UNSURE_WORD && !SMALL.has(bare(w.w));

/** True when at least one real word was heard with low confidence, so a second transcription is worth making. */
export const hasUnsureWord = (words: Spoken[]) => words.some((w) => isWord(w) && unsure(w));

/** "realize" and "realized", or "set up" and "setup": the same thing for our purposes. */
function nearlySame(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.length - short.length <= 1 && long.startsWith(short);
}

/**
 * The parts of an answer that may have been misheard (DECISIONS.md #81): where a second transcription heard
 * something else, or, without a usable second one, the words the first wasn't sure about.
 * Only the first transcription is told which `terms` to expect, so the second can't cast doubt on those.
 */
export function unclearParts(first: Spoken[], second: Spoken[] | null, terms: string[] = []): Unclear[] {
  const expected = new Set(terms.flatMap((t) => t.split(" ")).map(bare));
  const a = first.filter(isWord);
  const b = (second ?? []).filter(isWord);
  const text = (ws: Spoken[]) => ws.map((w) => w.w).join(" ");
  if (!b.length || !sameSpeech(a, b)) return a.filter((w) => unsure(w) && !expected.has(bare(w.w))).slice(0, MAX_UNCLEAR).map((w) => ({ heard: w.w, maybe: null }));

  // Longest common run of words, to line the two up
  const x = a.map((w) => bare(w.w));
  const y = b.map((w) => bare(w.w));
  const len = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i][j] = x[i] === y[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);

  const out: Unclear[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && out.length < MAX_UNCLEAR) {
    if (j < y.length && x[i] === y[j]) {
      i++;
      j++;
      continue;
    }
    const i0 = i;
    const j0 = j;
    while (i < x.length && !(j < y.length && x[i] === y[j])) {
      if (j < y.length && len[i][j + 1] >= len[i + 1][j]) j++;
      else i++;
    }
    const heard = a.slice(i0, i);
    const maybe = b.slice(j0, i < x.length ? j : y.length);
    if (!heard.length || heard.every((w) => SMALL.has(bare(w.w)))) continue;
    if (!maybe.length && !heard.some(unsure)) continue; // the second one just skipped it
    if (heard.some((w) => expected.has(bare(w.w)))) continue;
    if ([...heard, ...maybe].some((w) => w.l)) continue; // an English pass can't check another language
    if (nearlySame(x.slice(i0, i).join(""), maybe.map((w) => bare(w.w)).join(""))) continue;
    out.push({ heard: text(heard), maybe: maybe.length ? text(maybe) : null });
  }
  return out;
}

/** The answer with each part that may be misheard marked where it stands, so the wrong wording isn't read as fact. */
export function markUnclear(answer: string, unclear: Unclear[] | null | undefined): string {
  let out = "";
  let rest = answer;
  for (const u of unclear ?? []) {
    const at = rest.indexOf(u.heard);
    if (at < 0) continue;
    out += `${rest.slice(0, at)}[unclear: "${u.heard}"${u.maybe ? ` or "${u.maybe}"` : ""}]`;
    rest = rest.slice(at + u.heard.length);
  }
  return out + rest;
}

/** A name in the question that only the first transcription heard, like the "Fred" that was really "for it". Null if there is none. */
export function doubtfulName(question: string, unclear: Unclear[] | null | undefined): string | null {
  for (const u of unclear ?? []) {
    if (!u.maybe) continue;
    const maybe = new Set(u.maybe.split(" ").map(bare));
    for (const w of u.heard.split(" ")) {
      const name = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      if (!/^\p{Lu}\p{L}{2,}/u.test(name) || maybe.has(bare(name))) continue;
      // Mid-sentence only, so an ordinary word that opens a sentence ("What did you...") isn't taken for a name
      if (new RegExp(`[\\p{L}\\d,;:]["“]?\\s+["“]?${name}(?!\\p{L})`, "u").test(question)) return name;
    }
  }
  return null;
}

/** Said twice on purpose: emphasis, or ordinary grammar ("I know that that works"). */
const FINE_TWICE = new Set("very really so no yes yeah okay ok bye many much long far that had more well never always please now there knock blah".split(" "));

/**
 * Sounds and words said again before going on: "I I I was", "w-w-was", "r r robotics".
 * Returns how many extra times, and up to three examples as transcribed.
 */
export function countRepeats(words: Pick<Word, "w">[]): { count: number; examples: string[] } {
  const raw = words.map((w) => w.w.replace(/[.,!?;:…]+$/u, "")).filter((w) => bare(w) && !NOISE_FILLER.test(bare(w)));
  let count = 0;
  const examples: string[] = [];
  let run: string[] = [];
  const close = () => {
    if (run.length > 1 && examples.length < 3) examples.push(run.join(" "));
    run = [];
  };
  for (let i = 0; i < raw.length; i++) {
    const parts = raw[i].split("-");
    // "w-w-was" written as one word: each short part starts the next one
    const inside = parts.slice(0, -1).filter((p, k) => bare(p).length <= 3 && bare(parts[k + 1]).startsWith(bare(p)) && bare(p)).length;
    const me = bare(inside ? parts[0] : raw[i]);
    const next = i + 1 < raw.length ? bare(raw[i + 1].split("-")[0]) : "";
    const again = !!next && ((me === next && !FINE_TWICE.has(me)) || (me.length === 1 && me !== "i" && me !== "a" && next.startsWith(me)));
    count += inside + (again ? 1 : 0);
    if (inside && !again && !run.length) {
      if (examples.length < 3) examples.push(raw[i]);
      continue;
    }
    if (again || run.length) run.push(raw[i]);
    if (!again) close();
  }
  close();
  return { count, examples };
}
const NOISE_FILLER = /^(?:u+h+m*|u+m+|h+m+|m{2,}|e+h+|e+r+m*|a+h+)$/;

/** Everyone repeats a word now and then, so it's only worth a note when it happens often (like fillers: over 5 a minute). */
export function repeatsWorthNoting(count: number, seconds: number | null | undefined): boolean {
  return count >= 3 && !!seconds && count / (seconds / 60) > 5;
}
