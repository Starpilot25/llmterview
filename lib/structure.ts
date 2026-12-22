// Recommended answer structures and the optional structure grade (DECISIONS.md #87). Pure, unit-tested.
// The AI picks a structure for each question and marks each part; the score is worked out here.
import { reportTextProblem } from "./safety";

export const STRUCTURE_IDS = ["star", "star_learning", "soar"] as const;
export type StructureId = (typeof STRUCTURE_IDS)[number];

export interface StructurePart {
  key: string;
  name: string;
  what: string; // what belongs in it, in a few words
}

export interface Structure {
  name: string;
  fits: string; // which questions it suits, for the question prompt
  why: string; // shown when the AI gave no usable reason
  parts: StructurePart[];
}

const SITUATION: StructurePart = { key: "situation", name: "Situation", what: "Where and when it was, and who was involved" };
const TASK: StructurePart = { key: "task", name: "Task", what: "What you were responsible for" };
const ACTION: StructurePart = { key: "action", name: "Action", what: "What you did yourself, step by step" };
const RESULT: StructurePart = { key: "result", name: "Result", what: "How it turned out, with a number if you have one" };

export const STRUCTURES: Record<StructureId, Structure> = {
  star: {
    name: "STAR",
    fits: "most questions about a past experience, such as teamwork, conflict, ownership, influence or achievement",
    why: "This question asks for one specific experience, and STAR tells it from start to finish.",
    parts: [SITUATION, TASK, ACTION, RESULT],
  },
  star_learning: {
    name: "STAR + Learning",
    fits: "questions about a failure, a mistake, criticism or something the candidate would do differently",
    why: "This question is about something that went wrong, so what you learned matters as much as the result.",
    parts: [SITUATION, TASK, ACTION, RESULT, { key: "learning", name: "Learning", what: "What you learned, or do differently now" }],
  },
  soar: {
    name: "SOAR",
    fits: "questions about a challenge, an obstacle, pressure, or working with unclear instructions",
    why: "This question is about a difficulty, so name the obstacle clearly before you say what you did.",
    parts: [SITUATION, { key: "obstacle", name: "Obstacle", what: "What stood in the way, and why it was hard" }, ACTION, RESULT],
  },
};

/** The structure recommended for one planned question, and why. */
export interface Recommendation {
  id: StructureId;
  why: string;
}

/** The AI's pick for a question. A missing or unknown one becomes STAR, which fits any past experience. */
export function cleanRecommendation(id: unknown, why: unknown): Recommendation {
  if (!STRUCTURE_IDS.includes(id as StructureId)) return { id: "star", why: STRUCTURES.star.why };
  const known = id as StructureId;
  const usable = typeof why === "string" && !reportTextProblem(why, 200) && !/[<>{}[\]*#`|\n\r]/.test(why.trim());
  return { id: known, why: usable ? (why as string).trim() : STRUCTURES[known].why };
}

/** The structures to grade an interview against: none unless its owner had the setting on when it started. */
export const gradedStructures = (i: { structureGrading?: boolean; structures?: Recommendation[] }): StructureId[] | null => (i.structureGrading && i.structures?.length ? i.structures.map((s) => s.id) : null);

export const MARKS = ["clear", "partial", "missing"] as const;
export type Mark = (typeof MARKS)[number];
export const MARK_NAMES: Record<Mark, string> = { clear: "Clear", partial: "Partial", missing: "Missing" };
const CREDIT: Record<Mark, number> = { clear: 1, partial: 0.5, missing: 0 };

export const NOT_GRADED = ["nonsense", "joke", "insult", "instructions", "no_answer"] as const;
export type NotGraded = (typeof NOT_GRADED)[number];
export const NOT_GRADED_TEXT: Record<NotGraded | "skipped", string> = {
  nonsense: "the answer couldn't be followed",
  joke: "the answer wasn't a serious one",
  insult: "there was no answer besides insults",
  instructions: "it gave the AI instructions instead of an answer",
  no_answer: "you didn't give an answer",
  skipped: "you skipped this question",
};

export interface PartGrade {
  key: string;
  mark: Mark;
  note: string | null; // what was weak or missing
}

/** Either parts with a score, or the reason there is none. */
export interface StructureGrade {
  id: StructureId;
  score: number | null; // percent
  parts: PartGrade[];
  notGraded: NotGraded | null;
}

/** Every part counts equally: clear is full credit, partial half, missing none. Order doesn't matter. */
export function structureScore(marks: Mark[]): number | null {
  if (!marks.length) return null;
  return Math.round((marks.reduce((s, m) => s + CREDIT[m], 0) / marks.length) * 100);
}

/** Reads the AI's marks for one answer. Throws when a part is missing, so the report is retried rather than saved without its grade. */
export function readGrade(id: StructureId, x: unknown): StructureGrade {
  const r = (x && typeof x === "object" ? x : {}) as { notGraded?: unknown; parts?: unknown };
  const given = (Array.isArray(r.parts) ? r.parts : []) as { part?: unknown; mark?: unknown; note?: unknown }[];
  const why = typeof r.notGraded === "string" ? r.notGraded.trim().toLowerCase() : "";
  const known = NOT_GRADED.includes(why as NotGraded);
  // A reason in the AI's own words, with no marks, still means there was nothing to grade
  if (known || (why && !/^(?:null|none)$/.test(why) && !given.length)) return { id, score: null, parts: [], notGraded: known ? (why as NotGraded) : "no_answer" };
  const parts = STRUCTURES[id].parts.map(({ key, name }): PartGrade => {
    const p = given.find((y) => typeof y?.part === "string" && y.part.trim().toLowerCase() === key);
    const mark = typeof p?.mark === "string" ? (p.mark.trim().toLowerCase() as Mark) : null;
    if (!mark || !MARKS.includes(mark)) throw new Error(`No structure mark for ${name}`);
    const note = mark !== "clear" && typeof p?.note === "string" && !reportTextProblem(p.note, 300) ? p.note.trim() : null;
    return { key, mark, note };
  });
  return { id, score: structureScore(parts.map((p) => p.mark)), parts, notGraded: null };
}

/** The interview's score: the average of its graded answers, or null when none was graded. */
export function overallStructure(answers: { structure?: StructureGrade }[]): { score: number | null; graded: number } {
  const scores = answers.flatMap((a) => (typeof a.structure?.score === "number" ? [a.structure.score] : []));
  return { score: scores.length ? Math.round(scores.reduce((s, n) => s + n, 0) / scores.length) : null, graded: scores.length };
}
