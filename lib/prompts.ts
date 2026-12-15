// All prompts live here, each with a version that is saved in every AI call log (spec: AI call log record).
// Used by the server and by scripts/rerun-report.ts (D2: rerun the analyzer offline with a new prompt).
import type { Turn } from "./types";

export const PROMPT_VERSIONS = {
  questions: "questions-v1",
  followup: "followup-v1",
  report: "report-v1",
} as const;

const PERSONA =
  "You are the interviewer in a mock behavioral interview: one person, balanced and businesslike. " +
  "You are polite but not chatty, you never give feedback or praise during the interview, and you never coach.";

export function questionsPrompt(targetRole: string | null, count: number) {
  return {
    system: PERSONA,
    user: [
      `Write ${count} behavioral interview questions${targetRole ? ` for a candidate applying for: "${targetRole}"` : " for a student or new graduate applying for an internship or first job"}.`,
      "Rules:",
      "- Each asks about a specific past experience (\"Tell me about a time…\", \"Describe a situation…\").",
      "- Cover different competencies: teamwork or conflict, ownership, failure or mistake, ambiguity, influence, achievement.",
      targetRole ? "- Fit the role, but keep them behavioral, not technical." : "- Keep them general enough for any field.",
      "- One or two sentences each, under 30 words, natural to say aloud.",
      "- The first question should be a gentle opener.",
      'Reply with JSON only: {"questions": ["...", "..."]}',
    ].join("\n"),
  };
}

export function followupPrompt(targetRole: string | null, mainQuestion: string, answer: string) {
  return {
    system: PERSONA,
    user: [
      targetRole ? `The candidate is applying for: "${targetRole}".` : "",
      `You asked: "${mainQuestion}"`,
      `The candidate answered (speech transcript):\n"""\n${answer}\n"""`,
      "",
      "Ask ONE follow-up question that refers to something specific the candidate said — a name, number, decision, tool, or event from their answer — and digs deeper (their own role, the reasoning, the measurable result, or what they would do differently).",
      "Rules: quote or name the specific detail; one sentence, under 35 words; no praise, no feedback, no preamble like \"Great answer\".",
      "If the answer is very short or off-topic, ask them to give a concrete example instead, still referring to what they said.",
      'Reply with JSON only: {"followup": "...", "refersTo": "the specific detail you picked"}',
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export interface ReportInputTurn {
  turnId: string;
  kind: Turn["kind"];
  text: string;
  transcript: string;
  answerLengthSec: number | null;
  timeToStartSec: number | null;
  fillerCountWithoutLike: number;
}

export interface ReportInputGroup {
  answerNumber: number;
  question: string;
  turns: ReportInputTurn[];
}

export function reportPrompt(targetRole: string | null, groups: ReportInputGroup[]) {
  const body = groups
    .map((g) =>
      [
        `### Answer ${g.answerNumber}`,
        `Main question: ${g.question}`,
        ...g.turns.map((t) =>
          [
            `- Turn ${t.turnId} (${t.kind === "question" ? "answer to main question" : "answer to follow-up"})`,
            t.kind === "followup" ? `  Follow-up asked: ${t.text}` : "",
            `  Answer length: ${t.answerLengthSec ?? "?"} s. Time to start: ${t.timeToStartSec ?? "?"} s. Filler words counted so far (excluding "like"): ${t.fillerCountWithoutLike}.`,
            `  Transcript: """${t.transcript}"""`,
          ]
            .filter(Boolean)
            .join("\n"),
        ),
      ].join("\n"),
    )
    .join("\n\n");

  return {
    system:
      "You are an expert interview coach writing a feedback report on a mock behavioral interview. " +
      "You are specific, honest and kind. You only quote words that appear verbatim in the transcripts.",
    user: [
      targetRole ? `Target role: ${targetRole}` : "No target role was given.",
      "",
      body,
      "",
      "For EACH answer number above, write:",
      "- note: 1–2 sentences on how well the candidate answered the question (situation, their specific action, a clear result — STAR), considering the main answer and follow-up together.",
      "- quote: a short verbatim excerpt (5–20 words) copied exactly from that answer's transcripts that supports the note.",
      "- for EACH turn: likeFillerCount = how many times \"like\" is used as a filler (not as a verb or comparison, e.g. not \"I like\" or \"looks like\"); rambling = true if the answer repeats the same point or never reaches a result; if rambling, ramblingQuote = verbatim excerpt showing where, and ramblingReason = one short sentence.",
      "",
      "Then write EXACTLY 3 fixes, most important first. Each is concrete, actionable, names a specific answer by number, and cites evidence (a number, time or quote). Example: \"Get to the result sooner. In answer 2 the outcome came after two minutes.\"",
      "",
      "Reply with JSON only, in this shape:",
      '{"answers":[{"answerNumber":1,"note":"...","quote":"...","turns":[{"turnId":"t00","likeFillerCount":0,"rambling":false,"ramblingQuote":null,"ramblingReason":null}]}],"fixes":[{"answerNumber":1,"text":"..."},{"answerNumber":2,"text":"..."},{"answerNumber":1,"text":"..."}]}',
    ].join("\n"),
  };
}
