// The AI grader's test account (class requirement, Dec 25; DECISIONS.md #grader).
// Project Rank's reviewer can't use Google sign-in or a microphone, so /grader signs it in with the
// class key (Render env GRADER_KEY, never in the repo) as this fixed account: an ordinary user with no
// daily limit, who types answers instead of speaking.

export const GRADER_UID = "grader_ai";
export const GRADER_EMAIL = "ai-grader@llmterview.invalid"; // .invalid can never be a real mailbox or a Team email
export const GRADER_NAME = "AI Grader";

export function isGraderUid(uid: string | null | undefined): boolean {
  return uid === GRADER_UID;
}

/**
 * Skip audio is for the test account only (DECISIONS.md #92): it runs out of steps waiting for each question to
 * be read out. For a voice user, "time to start" counts from the end of the audio, so they don't get it.
 */
export function canSkipAudio(typed: boolean, phase: string): boolean {
  return typed && phase === "speaking";
}

/**
 * Typed answers start at this fixed point. The time before the first keystroke isn't used: an AI reviewer
 * types slowly, so every typed answer would otherwise be flagged "slow start" with a long silence.
 */
export const TYPED_START_SEC = 1;

/** Speaking pace used to estimate how long a typed answer would take to say. */
export const TYPED_WPM = 150;
export const TYPED_MAX_CHARS = 6000;

/**
 * Word timings for a typed answer, as if it were spoken at TYPED_WPM starting at `startSec`,
 * so filler counts and per-minute measures work the same as for speech.
 */
export function typedWords(text: string, startSec: number): { w: string; start: number; end: number }[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const step = 60 / TYPED_WPM;
  return tokens.map((w, k) => ({ w, start: round2(startSec + k * step), end: round2(startSec + (k + 0.8) * step) }));
}

const round2 = (n: number) => Math.round(n * 100) / 100;
