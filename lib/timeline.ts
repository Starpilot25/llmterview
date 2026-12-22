// What the report's player draws over a recording, from the saved word times. Pure, unit-tested.
import { findFillers, LENGTH_MIN_SEC, lengthMax, likeIndexes, normalizeForQuote, startFlagged } from "./measures";
import type { ViewWord } from "./turnPrivacy";
import type { TurnMeasures } from "./types";

/** A silence is long from here on. People also pause to think between sentences, so those get more time. */
export const SILENCE_SEC = 3;
export const SILENCE_BETWEEN_SENTENCES_SEC = 5;

const JOIN_SEC = 0.3; // gaps between words shorter than this are just speech
const SENTENCE_END = /[.?!…。？！]["'”’)\]]*$/u;

export interface Span {
  start: number;
  end: number;
}
export interface Timeline {
  recordedSec: number;
  scaleSec: number; // what the full width stands for; longer than the recording if it ended before the minimum
  speech: Span[];
  fillers: (Span & { name: string })[];
  silences: Span[];
  rambling: Span | null;
  minAt: number | null; // where the answer reaches the shortest and longest good length
  maxAt: number | null;
  wordsPerMin: number | null;
}

/** First and last word index of a quote, or null when it can't be matched word for word. */
export function findWords(quote: string | null | undefined, words: Pick<ViewWord, "w">[]): [number, number] | null {
  const split = (s: string) => normalizeForQuote(s).split(" ").filter(Boolean);
  const want = split(quote ?? "");
  if (!want.length) return null;
  const said = words.flatMap((x, at) => split(x.w).map((t) => ({ t, at })));
  for (let i = 0; i + want.length <= said.length; i++) {
    if (want.every((t, k) => said[i + k].t === t)) return [said[i].at, said[i + want.length - 1].at];
  }
  return null;
}

/** Word ranges of each sentence, by the punctuation the speech service adds. */
export function sentences(words: Pick<ViewWord, "w">[]): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  words.forEach((x, k) => {
    if (!SENTENCE_END.test(x.w) && k < words.length - 1) return;
    out.push([from, k]);
    from = k + 1;
  });
  return out;
}

export function buildTimeline(
  t: { words: ViewWord[]; recordingSec?: number | null; limitSec?: number | null },
  opts: { hasMin: boolean; countHesitations: boolean; measures?: TurnMeasures | null },
): Timeline {
  const { words } = t;
  const m = opts.measures;
  const last = words[words.length - 1];
  const recordedSec = Math.max(t.recordingSec ?? 0, last?.end ?? 0);
  const first = words[0]?.start ?? 0;
  const span = (a: number, b: number): Span => ({ start: words[a].start, end: words[b].end });

  const speech: Span[] = [];
  const silences: Span[] = words.length && startFlagged(first) ? [{ start: 0, end: first }] : [];
  words.forEach((x, k) => {
    const prev = words[k - 1];
    const gap = prev ? x.start - prev.end : Infinity;
    if (gap < JOIN_SEC) speech[speech.length - 1].end = Math.max(speech[speech.length - 1].end, x.end);
    else speech.push({ start: x.start, end: x.end });
    if (prev && gap >= (SENTENCE_END.test(prev.w) ? SILENCE_BETWEEN_SENTENCES_SEC : SILENCE_SEC)) silences.push({ start: prev.end, end: x.start });
  });

  const hits = findFillers(words, opts.countHesitations);
  // Older reports saved only how many "like"s were fillers. That says which ones only if it was all of them.
  const likes = likeIndexes(words);
  const likeAt = m?.likeAt ?? (likes.length === (m?.fillerBreakdown.like ?? 0) ? likes : []);
  const fillers = [...hits.filter((h) => h.counted).map((h) => ({ ...span(h.at, h.at + h.words - 1), name: h.name })), ...likeAt.filter((at) => words[at]).map((at) => ({ ...span(at, at), name: "like" }))].sort((a, b) => a.start - b.start);

  const quoted = m?.rambling ? findWords(m.ramblingQuote, words) : null;
  const minAt = words.length && opts.hasMin ? first + LENGTH_MIN_SEC : null;
  const maxAt = words.length ? first + lengthMax(t.limitSec) : null;

  // Pace while speaking: long silences and "um" would make a fast talker look slow
  const sounds = new Set(hits.filter((h) => h.words === 1 && h.name !== "basically").map((h) => h.at));
  const spoken = words.filter((x, k) => !sounds.has(k) && /[\p{L}\p{N}]/u.test(x.w)).length;
  const quiet = silences.filter((s) => s.start >= first).reduce((s, x) => s + x.end - x.start, 0);
  const speakingSec = last ? last.end - first - quiet : 0;

  return {
    recordedSec,
    scaleSec: Math.max(recordedSec, minAt ?? 0, 1),
    speech,
    fillers,
    silences,
    rambling: quoted ? span(...quoted) : null,
    minAt,
    maxAt: maxAt !== null && maxAt < recordedSec ? maxAt : null,
    wordsPerMin: spoken >= 10 && speakingSec >= 5 ? Math.round(spoken / (speakingSec / 60)) : null,
  };
}
