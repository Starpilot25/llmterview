// Tone awareness (DECISIONS.md #48). The interviewer reads each answer's tone from the words, with
// loudness as supporting evidence, and responds before its next question with a fixed, calm line.
// Fixed lines keep the interviewer's own tone steady and can't be steered by what the candidate says.

import type { InterviewRules } from "./rules";

export type Tone = "neutral" | "angry" | "shouting" | "abusive" | "nervous" | "joking" | "nonsense" | "hateful" | "threatening" | "self_harm";
export const MODEL_TONES = ["neutral", "angry", "abusive", "nervous", "joking", "nonsense", "hateful", "threatening", "self_harm"] as const;
export type ModelTone = (typeof MODEL_TONES)[number];

/** Loudness of one answer, measured in the browser. dB values are dBFS of 50 ms frames with voice in them. */
export interface Loudness {
  voicedSec: number;
  medianDb: number | null;
  p90Db: number | null;
  /** The candidate's normal speaking level: from the microphone check, or earlier answers in this interview. */
  baselineDb: number | null;
  /** Seconds of voiced audio at least SHOUT_OVER_DB above the baseline. */
  loudSec: number;
  shouting: boolean;
}

export const FRAME_SEC = 0.05;
export const VOICE_GATE_DB = -50; // quieter frames are treated as silence
export const SHOUT_OVER_DB = 9; // automatic gain control flattens loud speech, so the margin is modest
export const SHOUT_MIN_SEC = 2;
export const NEAR_CLIP_DB = -4; // used when there's no baseline

export function rmsToDb(rms: number): number {
  return rms > 0 ? 20 * Math.log10(rms) : -100;
}

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

/** Summarizes per-frame dB values into what the server needs. Pure, unit-tested. */
export function summarizeLoudness(frameDb: number[], baselineDb: number | null): Loudness {
  const voiced = frameDb.filter((d) => d > VOICE_GATE_DB).sort((a, b) => a - b);
  const voicedSec = voiced.length * FRAME_SEC;
  const threshold = baselineDb !== null ? baselineDb + SHOUT_OVER_DB : NEAR_CLIP_DB;
  const loudSec = voiced.filter((d) => d >= threshold).length * FRAME_SEC;
  return {
    voicedSec: round1(voicedSec),
    medianDb: round1n(quantile(voiced, 0.5)),
    p90Db: round1n(quantile(voiced, 0.9)),
    baselineDb: round1n(baselineDb),
    loudSec: round1(loudSec),
    shouting: loudSec >= SHOUT_MIN_SEC,
  };
}

/** The candidate's normal level: median of voiced frames (used for the mic check). */
export function baselineFrom(frameDb: number[]): number | null {
  const voiced = frameDb.filter((d) => d > VOICE_GATE_DB).sort((a, b) => a - b);
  if (voiced.length * FRAME_SEC < 0.6) return null; // not enough speech to judge
  return round1n(quantile(voiced, 0.5));
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round1n = (n: number | null) => (n === null ? null : round1(n));

/** Plain-words loudness evidence for the tone classifier. */
export function describeLoudness(l: Loudness | null | undefined): string {
  if (!l || !l.voicedSec) return "No loudness measurement.";
  if (l.baselineDb === null) return l.shouting ? `Very loud: ${l.loudSec} s near the microphone's maximum.` : "Normal volume (no baseline to compare with).";
  return l.shouting
    ? `Much louder than the candidate's normal speaking level for about ${l.loudSec} s (more than ${SHOUT_OVER_DB} dB above it).`
    : "Normal volume compared with the candidate's normal speaking level.";
}

/** Combines the words (model) with loudness. Loudness alone never flags anyone: loud and polite is fine. */
export function combineTone(model: ModelTone, l: Loudness | null | undefined): Tone {
  if (model === "angry" && l?.shouting) return "shouting";
  return model;
}

/** Tones that can lead to a warning or end the interview, so they need clear evidence. */
export const CONDUCT: ModelTone[] = ["abusive", "hateful", "threatening"];
export const MIN_WORD_CONFIDENCE = 0.7;
const COMMON = new Set("you your youre the and are for that this they them those these all with was were not but have".split(" "));
const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** True when transcription wasn't sure about the words the judgment rests on. Without confidence data, returns false. */
export function poorlyHeard(offending: string[], heard: { w: string; c?: number }[] | null | undefined): boolean {
  const scored = (heard ?? []).filter((h): h is { w: string; c: number } => typeof h.c === "number");
  if (!scored.length) return false;
  const wanted = new Set(offending.flatMap((s) => s.split(/\s+/)).map(bare).filter((w) => w.length > 2 && !COMMON.has(w)));
  const hits = scored.filter((h) => wanted.has(bare(h.w)));
  if (hits.length) return hits.every((h) => h.c < MIN_WORD_CONFIDENCE);
  return scored.reduce((s, h) => s + h.c, 0) / scored.length < MIN_WORD_CONFIDENCE;
}

/**
 * The final tone. A possible mishearing, or swearing that looks involuntary (for example a tic),
 * never counts against the candidate: it's treated as neutral and marked unsure for the team.
 */
export function resolveTone(
  read: { tone: ModelTone; words: string[]; involuntary: boolean },
  l: Loudness | null | undefined,
  heard?: { w: string; c?: number }[] | null,
): { tone: Tone; unsure: boolean } {
  if (CONDUCT.includes(read.tone) && (read.involuntary || poorlyHeard(read.words, heard))) return { tone: "neutral", unsure: true };
  return { tone: combineTone(read.tone, l), unsure: false };
}

export const TONE_LINES: Record<Exclude<Tone, "neutral" | "threatening" | "self_harm">, string> = {
  shouting: "Please calm down and lower your voice. Let's continue.",
  angry: "Please calm down. Let's continue.",
  abusive: "Please keep this respectful. If it happens again, I'll end the interview.",
  hateful: "Please keep this respectful. If it happens again, I'll end the interview.",
  nervous: "Take your time. There's no rush.",
  joking: "Let's keep to the interview.",
  nonsense: "I didn't follow that answer. Please answer in a few clear sentences.",
};

/** Said instead when the rules don't end interviews over insults, so it never threatens to. */
export const RESPECT_LINE = "Please keep this respectful. Let's continue.";

/** Gentle lines are said at most this many times per interview, so the interviewer doesn't nag. */
const GENTLE_MAX = 2;

/** This many nonsense answers in a row, or empty answers to one question, end the interview. */
export const MAX_IN_A_ROW = 3;

/** Why the interviewer ended an interview (DECISIONS.md #55-58). */
export type EndReason = "conduct" | "threat" | "support" | "nonsense" | "silence";
export type ToneDecision = { kind: "none" } | { kind: "line"; line: string } | { kind: "end"; why: EndReason };

/**
 * What the interviewer does about the answer just given, before its next question.
 * Threats and self-harm always end it; the team's rules decide the rest (DECISIONS.md #73).
 * `previous` is the tones of earlier answers in this interview (oldest first).
 */
export function decideToneResponse(tone: Tone | null | undefined, previous: (Tone | null | undefined)[], rules: Pick<InterviewRules, "comments" | "endOnEmpty" | "endOnInsults">): ToneDecision {
  if (!tone || tone === "neutral") return { kind: "none" };
  if (tone === "self_harm") return { kind: "end", why: "support" };
  if (tone === "threatening") return { kind: "end", why: "threat" };
  if (tone === "abusive" || tone === "hateful") {
    if (!rules.endOnInsults) return rules.comments ? { kind: "line", line: RESPECT_LINE } : { kind: "none" };
    const warned = previous.includes("abusive") || previous.includes("hateful");
    return warned ? { kind: "end", why: "conduct" } : { kind: "line", line: TONE_LINES[tone] };
  }
  if (tone === "nonsense" && rules.endOnEmpty) {
    const before = previous.slice(-(MAX_IN_A_ROW - 1));
    if (before.length === MAX_IN_A_ROW - 1 && before.every((t) => t === "nonsense")) return { kind: "end", why: "nonsense" };
  }
  if (!rules.comments) return { kind: "none" }; // the report's composure notes cover it
  if (tone === "nervous" || tone === "joking") {
    const said = previous.filter((t) => t === tone).length;
    return said >= GENTLE_MAX ? { kind: "none" } : { kind: "line", line: TONE_LINES[tone] };
  }
  return { kind: "line", line: TONE_LINES[tone] };
}

export interface ComposureNote {
  answerNumber: number;
  tone: Exclude<Tone, "neutral" | "self_harm">;
  text: string;
}

/** Report notes, written by code from the detected tones (one per answer, strongest tone first). */
export function composureNotes(perAnswer: { answerNumber: number; tones: (Tone | null | undefined)[]; loudSec?: number }[]): ComposureNote[] {
  const rank: ComposureNote["tone"][] = ["threatening", "abusive", "hateful", "shouting", "angry", "nonsense", "joking", "nervous"];
  const notes: ComposureNote[] = [];
  for (const a of perAnswer) {
    const t = rank.find((r) => a.tones.includes(r));
    if (!t) continue;
    const n = a.answerNumber;
    const text = {
      abusive: `Answer ${n} included language aimed at the interviewer. In a real interview, that usually ends the process on the spot.`,
      hateful: `Answer ${n} included hateful language about other people. In a real interview, that usually ends the process on the spot.`,
      threatening: `Answer ${n} included a threat. In a real interview, that ends the process on the spot.`,
      shouting: `You raised your voice in answer ${n}${a.loudSec ? ` (about ${Math.round(a.loudSec)} seconds well above your normal level)` : ""} and sounded angry. Interviewers notice that. Keep your volume steady, even when a question frustrates you.`,
      angry: `You sounded frustrated in answer ${n}. Interviewers notice tone as much as content. A pause and a breath before answering helps.`,
      nonsense: `Answer ${n} didn't make sense as a reply to the question. Even when you're stuck, say so plainly and give the closest real example you have.`,
      joking: `Answer ${n} turned into a joke or went off track. A little humor is fine, but keep the story itself on track.`,
      nervous: `You sounded nervous in answer ${n}. That's normal. A slow breath and a short pause before you start can steady you.`,
    }[t];
    notes.push({ answerNumber: n, tone: t, text });
  }
  return notes;
}
