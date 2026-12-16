// How a turn is announced, so the candidate can tell a new question from a follow-up.
// Shared by the spoken audio (server) and tests. Every combination must read as coherent sentences.
import { TONE_LINES } from "./tone";

export function spokenLeadIn(kind: "question" | "followup", mainIndex: number, numQuestions: number, followupNumber = 1): string {
  if (kind === "followup") return followupNumber > 1 ? "One more follow-up on that." : "A follow-up on that.";
  if (mainIndex === 0) return "First question.";
  if (mainIndex === numQuestions - 1) return "Last question.";
  return `Next question, ${mainIndex + 1} of ${numQuestions}.`;
}

/**
 * Everything said before the question text: the tone line (if any), then the lead-in.
 * After a tone line, "A follow-up on that" would point at the tone line, so the follow-up lead-in changes:
 * after a nonsense answer the interviewer rephrases; after any other tone line it names "your answer".
 */
export function spokenIntro(toneNote: string | null | undefined, kind: "question" | "followup", mainIndex: number, numQuestions: number, followupNumber = 1): string {
  if (!toneNote) return spokenLeadIn(kind, mainIndex, numQuestions, followupNumber);
  if (kind === "question") return `${toneNote} ${spokenLeadIn(kind, mainIndex, numQuestions)}`;
  if (toneNote === TONE_LINES.nonsense) return `${toneNote} Let me ask it another way.`;
  return `${toneNote} Now, ${followupNumber > 1 ? "one more" : "a"} follow-up on your answer.`;
}
