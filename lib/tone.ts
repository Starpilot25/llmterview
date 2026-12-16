// Tone awareness (DECISIONS.md #48). The interviewer reads each answer's tone from the words, with
// loudness as supporting evidence, and responds before its next question with a fixed, calm line.
// Fixed lines keep the interviewer's own tone steady and can't be steered by what the candidate says.

export type Tone = "neutral" | "angry" | "shouting" | "abusive" | "nervous" | "joking" | "nonsense";
export const MODEL_TONES = ["neutral", "angry", "abusive", "nervous", "joking", "nonsense"] as const;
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

export const TONE_LINES: Record<Exclude<Tone, "neutral">, string> = {
  shouting: "Please calm down and lower your voice. Let's continue.",
  angry: "Please calm down. Let's continue.",
  abusive: "Please keep this respectful. If it happens again, I'll end the interview.",
  nervous: "Take your time. There's no rush.",
  joking: "Let's keep to the interview.",
  nonsense: "I didn't follow that answer. Please answer in a few clear sentences.",
};

/** Gentle lines are said at most this many times per interview, so the interviewer doesn't nag. */
const GENTLE_MAX = 2;

export type ToneDecision = { kind: "none" } | { kind: "line"; line: string } | { kind: "end" };

/**
 * What the interviewer does about the answer just given, before its next question.
 * `previous` is the tones of earlier answers in this interview (oldest first).
 */
export function decideToneResponse(tone: Tone | null | undefined, previous: (Tone | null | undefined)[]): ToneDecision {
  if (!tone || tone === "neutral") return { kind: "none" };
  if (tone === "abusive") return previous.includes("abusive") ? { kind: "end" } : { kind: "line", line: TONE_LINES.abusive };
  if (tone === "nervous" || tone === "joking") {
    const said = previous.filter((t) => t === tone).length;
    return said >= GENTLE_MAX ? { kind: "none" } : { kind: "line", line: TONE_LINES[tone] };
  }
  return { kind: "line", line: TONE_LINES[tone] };
}

export interface ComposureNote {
  answerNumber: number;
  tone: Exclude<Tone, "neutral">;
  text: string;
}

/** Report notes, written by code from the detected tones (one per answer, strongest tone first). */
export function composureNotes(perAnswer: { answerNumber: number; tones: (Tone | null | undefined)[]; loudSec?: number }[]): ComposureNote[] {
  const rank: Exclude<Tone, "neutral">[] = ["abusive", "shouting", "angry", "nonsense", "joking", "nervous"];
  const notes: ComposureNote[] = [];
  for (const a of perAnswer) {
    const t = rank.find((r) => a.tones.includes(r));
    if (!t) continue;
    const n = a.answerNumber;
    const text = {
      abusive: `Answer ${n} included language aimed at the interviewer. In a real interview, that usually ends the process on the spot.`,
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
