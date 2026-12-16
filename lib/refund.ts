// Which failed interviews give the daily slot back (DECISIONS.md #52, #64).

import type { AiStep } from "./types";

export interface CallOutcome {
  step: AiStep;
  error: string | null;
  createdAt: string;
  model?: string;
}

/** Steps an interview can't go on without. Tone, the simpler wording and the report have their own fallbacks. */
const NEEDED: AiStep[] = ["question", "follow-up", "transcription", "speech"];

/** The speech service refusing the recording itself (corrupt or unsupported file). That's not an outage. */
const badAudio = (c: CallOutcome) => c.step === "transcription" && /^Deepgram (400|413|415|422)\b/.test(c.error ?? "");

/**
 * Did an AI failure end this interview? Only if the most recent call the interview depended on failed and
 * nothing it depended on has worked since. An error that a retry fixed doesn't count.
 */
export function brokenByAi(calls: CallOutcome[]): boolean {
  const last = calls
    // Cost rows, notes, and the extra transcription passes an answer can do without
    .filter((c) => NEEDED.includes(c.step) && !/live streaming|safety check|filler words|language check/.test(c.model ?? ""))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
  return !!last?.error && !badAudio(last);
}
