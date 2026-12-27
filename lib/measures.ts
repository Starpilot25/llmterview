// Deterministic measures from the spec's measure table. Pure functions, unit-tested in tests/measures.test.ts.
import type { TurnMeasures, Word } from "./types";

export const FILLER_FLAG_PER_MIN = 5; // flagged when MORE than 5 per minute
export const LENGTH_MIN_SEC = 30;
export const LENGTH_MAX_SEC = 120;
export const START_MAX_SEC = 10;

const norm = (w: string) =>
  w
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z'-]/g, "");

const SINGLE: Record<string, string> = {
  um: "um",
  umm: "um",
  ummm: "um",
  uh: "uh",
  uhh: "uh",
  uhhh: "uh",
  basically: "basically",
};
/** Other hesitation sounds, which aren't on the spec's list. Heard only when the speech service writes them down, which it often doesn't. */
const SOUNDS: [RegExp, string][] = [[/^h+m+$/, "hmm"], [/^m{2,}$/, "mm"], [/^e+h+$/, "eh"], [/^e+r+m*$/, "er"], [/^a+h+$/, "ah"]];
/** "um" and "uh", however long they were held. These are on the spec's list. */
const HELD: [RegExp, string][] = [[/^u+m+$/, "um"], [/^u+h+m*$/, "uh"]];

// "kind of" / "sort of" are fillers in "it kind of worked" but not in "what kind of project".
const NOT_FILLER_BEFORE_KIND = new Set([
  "what", "which", "this", "that", "these", "those", "the", "a", "an", "any", "some", "every",
  "each", "same", "other", "another", "different", "certain", "one", "two", "all", "many", "no",
  "first", "best", "right", "wrong", "new", "only", "my", "your", "our", "their", "his", "her",
]);

export interface FillerHit {
  at: number; // index of its first word
  words: number; // how many words it spans: 2 for "you know"
  name: string;
  counted: boolean; // false for hesitation sounds the team's rules only list
}

/** Where each filler is. "like" is left out: only the analyzer can tell a filler "like" from a verb. */
export function findFillers(words: Pick<Word, "w">[], countHesitations = false): FillerHit[] {
  const t = words.map((x, at) => ({ s: norm(x.w), at })).filter((x) => x.s);
  const hits: FillerHit[] = [];
  const add = (i: number, n: number, name: string, counted = true) => hits.push({ at: t[i].at, words: t[i + n - 1].at - t[i].at + 1, name, counted });

  for (let i = 0; i < t.length; i++) {
    const a = t[i].s;
    const b = t[i + 1]?.s;
    const prev = t[i - 1]?.s;
    const sound = SINGLE[a] ?? HELD.find(([re]) => re.test(a))?.[1];
    if (sound) {
      add(i, 1, sound);
      continue;
    }
    const other = SOUNDS.find(([re]) => re.test(a))?.[1];
    if (other) {
      add(i, 1, other, countHesitations);
      continue;
    }
    if (a === "you" && b === "know") {
      // "you know what I did" / "do you know" are questions, not fillers
      const next = t[i + 2]?.s;
      if (prev !== "do" && prev !== "did" && prev !== "don't" && next !== "what" && next !== "how") {
        add(i, 2, "you know");
        i++;
      }
      continue;
    }
    if (a === "i" && b === "mean") {
      add(i, 2, "I mean");
      i++;
      continue;
    }
    if ((a === "kind" || a === "sort") && b === "of" && (!prev || !NOT_FILLER_BEFORE_KIND.has(prev))) {
      add(i, 2, `${a} of`);
      i++;
    }
  }
  return hits;
}

/** Word indexes of every "like", filler or not, in order. The analyzer picks from these. */
export const likeIndexes = (words: Pick<Word, "w">[]) => words.flatMap((x, at) => (norm(x.w) === "like" ? [at] : []));

/**
 * Counts the spec's filler words in a transcript. "like" (as filler) needs judgement, so it is
 * passed in separately (counted by the analyzer) and added on top.
 */
export function countFillers(words: Pick<Word, "w">[], likeFillerCount = 0, countHesitations = false) {
  const breakdown: Record<string, number> = {};
  const hesitations: Record<string, number> = {}; // listed apart, unless the team's rules count them too
  for (const { name, counted } of findFillers(words, countHesitations)) {
    const into = counted ? breakdown : hesitations;
    into[name] = (into[name] ?? 0) + 1;
  }
  if (likeFillerCount > 0) breakdown["like"] = likeFillerCount;
  const total = Object.values(breakdown).reduce((s, n) => s + n, 0);
  return { total, breakdown, hesitations };
}

export function perMinute(count: number, seconds: number | null | undefined): number | null {
  if (!seconds || seconds <= 0) return null;
  return Math.round((count / (seconds / 60)) * 10) / 10;
}

export function fillerFlagged(perMin: number | null) {
  return perMin !== null && perMin > FILLER_FLAG_PER_MIN;
}

/** Upper bound for "Answer length": 2/3 of the answer's time limit, which is the spec's 2:00 at the default 3:00. */
export function lengthMax(limitSec: number | null | undefined) {
  if (!limitSec || limitSec <= 180) return LENGTH_MAX_SEC;
  return Math.round((limitSec * 2) / 3);
}

/** `hasMin` is false for follow-ups when the team's rules allow short ones. */
export function lengthFlagged(sec: number | null | undefined, limitSec?: number | null, hasMin = true) {
  if (sec === null || sec === undefined) return false;
  return (hasMin && sec < LENGTH_MIN_SEC) || sec > lengthMax(limitSec);
}

export function startFlagged(sec: number | null | undefined) {
  if (sec === null || sec === undefined) return false;
  return sec > START_MAX_SEC;
}

/**
 * Timing from the answer recording. The recording starts the moment the question finishes
 * playing, and stops at Done answering.
 *  - time to start = first word's start
 *  - answer length = recording length - first word's start
 */
export function timing(words: Word[], recordingSec: number) {
  if (!words.length) return { timeToStartSec: null, answerLengthSec: null };
  const first = Math.max(0, words[0].start);
  const t2s = Math.round(first * 10) / 10;
  const len = Math.max(0, Math.round((recordingSec - first) * 10) / 10);
  return { timeToStartSec: t2s, answerLengthSec: len };
}

export function formatDuration(sec: number | null | undefined) {
  if (sec === null || sec === undefined || !isFinite(sec)) return "—";
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export interface MeasureRow {
  name: string;
  value: string;
  detail: string | null; // the words counted
  goal: string;
  flagged: boolean;
}

/** The spec's four measures for one answer, in words, for the Measures popover. */
export function measureRows(m: TurnMeasures, hasMin: boolean): MeasureRow[] {
  const max = formatDuration(m.lengthMaxSec ?? LENGTH_MAX_SEC);
  const words = Object.entries(m.fillerBreakdown).map(([w, n]) => `“${w}” ×${n}`).join(", ");
  return [
    { name: "Filler words", value: `${m.fillerCount}${m.fillerPerMin === null ? "" : ` (${m.fillerPerMin} a minute)`}`, detail: words || null, goal: `${FILLER_FLAG_PER_MIN} a minute or fewer`, flagged: m.fillerFlagged },
    { name: "Answer length", value: m.answerLengthSec === null ? "Not measured" : formatDuration(m.answerLengthSec), detail: null, goal: hasMin ? `${formatDuration(LENGTH_MIN_SEC)} to ${max}` : `${max} or less`, flagged: m.lengthFlagged },
    { name: "Rambling", value: m.rambling ? "Yes" : "No", detail: null, goal: "Make each point once and reach a result", flagged: m.rambling },
    { name: "Time to start", value: m.timeToStartSec === null ? "Not measured" : `${m.timeToStartSec} s`, detail: null, goal: `${START_MAX_SEC} seconds or less`, flagged: m.startFlagged },
  ];
}

/** Loose match used to check that analyzer quotes really appear in the transcript. */
export function normalizeForQuote(s: string) {
  return s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, " ") // any alphabet, so Hebrew quotes are checked too
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteAppearsIn(quote: string, transcript: string) {
  const q = normalizeForQuote(quote);
  if (q.length < 3) return false;
  return normalizeForQuote(transcript).includes(q);
}

/** Drops all but the last of a run of repeats: "I I I w w was" becomes "I was". Keeps each word's source position. */
function withoutRepeats(words: { t: string; at: number }[]) {
  return words.filter(({ t }, i) => {
    const next = words[i + 1]?.t;
    return !next || !(t === next || (t.length <= 2 && t !== "i" && t !== "a" && next.startsWith(t) && words[i - 1]?.t === t) || (t.length === 1 && t !== "i" && t !== "a" && next.startsWith(t)));
  });
}

/**
 * The quote as it was really said, or null if it wasn't. The report writer tends to tidy a stutter
 * out of a quote, so when it isn't there word for word, repeats are ignored and the spoken words returned.
 */
export function spokenQuote(quote: string, transcript: string): string | null {
  if (quoteAppearsIn(quote, transcript)) return quote;
  const raw = transcript.split(/\s+/).filter(Boolean);
  const split = (s: string, at: number) => normalizeForQuote(s).split(" ").filter(Boolean).map((t) => ({ t, at }));
  const said = withoutRepeats(raw.flatMap((w, at) => split(w, at)));
  const want = withoutRepeats(split(quote, 0)).map((w) => w.t);
  if (want.length < 3) return null; // too short to be sure it's the same words
  for (let i = 0; i + want.length <= said.length; i++) {
    if (want.every((t, k) => said[i + k].t === t)) return raw.slice(said[i].at, said[i + want.length - 1].at + 1).join(" ");
  }
  return null;
}
