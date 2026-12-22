// Which turn fields reach the browser. Page props are readable in the page source even when the
// screen doesn't show them, so team-only fields must be removed on the server.
import type { Turn, Word } from "./types";

/** Words with their times, for the player and its transcript. */
export type ViewWord = Pick<Word, "w" | "start" | "end">;
export type ViewTurn = Omit<Turn, "answerWords"> & { words: ViewWord[] };

/** Tone, its evidence, loudness and injection flags are for the team only. */
export function turnForViewer(turn: Turn, isStaff: boolean): ViewTurn {
  const { answerWords, ...rest } = turn;
  const view: ViewTurn = { ...rest, words: (answerWords ?? []).map(({ w, start, end }) => ({ w, start, end })) };
  if (isStaff) return view;
  const { tone: _tone, toneEvidence: _evidence, toneUnsure: _unsure, injectionSignals: _signals, loudness: _loudness, ...own } = view;
  return own;
}
