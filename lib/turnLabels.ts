// How a turn is announced, so the candidate can tell a new question from a follow-up.
// Shared by the spoken audio (server) and the on-screen label (client).
export function spokenLeadIn(kind: "question" | "followup", mainIndex: number, numQuestions: number): string {
  if (kind === "followup") return "A follow-up on that.";
  if (mainIndex === 0) return "First question.";
  if (mainIndex === numQuestions - 1) return "Last question.";
  return `Next question, ${mainIndex + 1} of ${numQuestions}.`;
}
