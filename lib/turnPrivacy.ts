// Which turn fields reach the browser. Page props are readable in the page source even when the
// screen doesn't show them, so team-only fields must be removed on the server.
import type { Turn } from "./types";

export type ViewTurn = Omit<Turn, "answerWords">;

/** Tone, its evidence, loudness and injection flags are for the team only. */
export function turnForViewer(turn: Turn, isStaff: boolean): ViewTurn {
  const { answerWords: _words, ...view } = turn;
  if (isStaff) return view;
  const { tone: _tone, toneEvidence: _evidence, toneUnsure: _unsure, injectionSignals: _signals, loudness: _loudness, ...own } = view;
  return own;
}
