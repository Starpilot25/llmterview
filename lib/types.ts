import type { InterviewRules } from "./rules";
import type { Recommendation, StructureGrade } from "./structure";
import type { ComposureNote, EndReason, Loudness, Tone } from "./tone";
// Shared data shapes. Every record in the spec's "History and saved data" table maps to one of these.

export type Role = "user" | "team" | "instructor";
export type Length = "short" | "standard";
export type InterviewStatus = "in_progress" | "completed" | "ended_early" | "failed";
export type TurnKind = "question" | "followup";
export type AiStep = "question" | "follow-up" | "transcription" | "speech" | "report" | "evaluation" | "tone" | "rephrase" | "languages" | "terms";

export const QUESTIONS_FOR: Record<Length, number> = { short: 3, standard: 5 };
/** About how long each length takes, in minutes. \u2060 (word joiner) keeps the range on one line. */
export const MINUTES_FOR: Record<Length, string> = { short: "10–\u206015", standard: "15–\u206025" };
/** What each length option says on Setup, so both times can be compared before choosing. If it wraps, it wraps after the comma. */
export const lengthNote = (l: Length) => `${QUESTIONS_FOR[l]}\u00a0questions, ${MINUTES_FOR[l]}\u00a0min`;
export const DAILY_CAP = 3;
export const ANSWER_WARN_SEC = 150; // 2:30
export const ANSWER_MAX_SEC = 180; // 3:00

export interface Account {
  uid: string;
  googleSub: string;
  email: string;
  name: string;
  picture?: string | null;
  firstSignInAt: string; // ISO
  noticeAcceptedAt: string | null;
  timezone?: string | null;
  settings?: import("./settings").UserSettings;
}

export interface Word {
  w: string; // punctuated word as transcribed
  start: number; // seconds from start of the answer recording
  end: number;
  c?: number; // transcription confidence, 0-1
  l?: string; // language code, when it isn't English
}

/** Part of an answer that may have been misheard, and what a second transcription heard there (null if there was none). */
export interface Unclear {
  heard: string;
  maybe: string | null;
}

export interface Turn {
  id: string; // "t00", "t01", ...
  order: number;
  kind: TurnKind;
  mainIndex: number; // 0-based index of the main question this belongs to
  followupNumber?: number; // 1 or 2, on follow-ups
  text: string; // question or follow-up as spoken
  createdAt: string;
  questionAudioPath?: string | null;
  answerTranscript?: string | null;
  answerWords?: Word[] | null;
  unclear?: Unclear[] | null; // parts that may have been misheard, so nothing is built on them
  answerAudioPath?: string | null;
  answerAudioMime?: string | null;
  typed?: boolean; // typed by the AI grader's test account instead of spoken
  recordingSec?: number | null; // question end -> Done answering
  timeToStartSec?: number | null; // question end -> first word
  answerLengthSec?: number | null; // first word -> Done answering
  answeredAt?: string | null;
  autoSubmitted?: boolean; // turn ended by the time limit
  limitSec?: number | null; // the answer's time limit, including any "+2 minutes" extensions
  extensions?: number | null;
  repeats?: number | null; // times the candidate asked to hear the question again
  injectionSignals?: string[] | null; // prompt-injection patterns found in the answer (team view only)
  loudness?: Loudness | null; // measured in the browser while answering
  tone?: Tone | null; // tone of this turn's answer (words, with loudness as evidence)
  toneEvidence?: string | null;
  toneUnsure?: boolean; // a conduct tone was set aside: possibly misheard, or looked involuntary (team view only)
  skipped?: boolean; // the candidate asked to skip it
  emptyTries?: number; // times in a row nothing was heard
  noiseTries?: number; // attempts with only sounds like "mmm", and no words
  simplerText?: string | null; // the question in simpler words, if the candidate asked what it means
  simplerAudioPath?: string | null;
  timeAudioPath?: string | null;
  aiAudioPath?: string | null; // "I'm an AI" reply
  englishAudioPath?: string | null; // "please answer in English"
  asks?: ("rephrase" | "time" | "ai")[] | null; // what the candidate asked about this question
  toneNote?: string | null; // what the interviewer said about the previous answer's tone, before this question
}

export interface Interview {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  targetRole: string | null;
  languages?: string[]; // besides English (DECISIONS.md #66)
  terms?: string[]; // words the speech service should expect, updated after each answer
  rules?: InterviewRules; // the rules it started with; missing on interviews from before they existed
  length: Length;
  numQuestions: number;
  plannedQuestions: string[];
  structures?: Recommendation[]; // the recommended structure for each planned question; missing on older interviews
  structureGrading?: boolean; // the owner's setting when it started
  startedAt: string;
  endedAt: string | null;
  lastActivityAt: string;
  status: InterviewStatus;
  failureReason: string | null;
  endedForConduct?: boolean; // ended by the interviewer after a warning about abusive language
  endReason?: EndReason; // set when the interviewer ended it
  countsTowardCap?: boolean; // old records only: "failed" with no AI error. These now end early instead (DECISIONS.md #74)
  connectionLost?: string; // ended early because this step failed twice with no AI error
  deletedByUser: boolean;
  deletedAt: string | null;
  timezone: string;
  dayKey: string; // YYYY-MM-DD in the user's time zone, for the daily cap
  turnCount: number;
  reportStatus: "none" | "pending" | "ready" | "error";
  reportError: string | null;
  aiCostUsd: number;
  summary: { fillerPerMin: number | null; avgAnswerSec: number | null; answers: number; structureScore?: number | null } | null;
}

export interface TurnMeasures {
  turnId: string;
  kind: TurnKind;
  fillerCount: number;
  fillerPerMin: number | null;
  fillerFlagged: boolean;
  fillerBreakdown: Record<string, number>;
  hesitations?: Record<string, number>; // "hmm", "eh"… heard but not counted above
  otherLanguage?: boolean; // a good part of the answer wasn't in English, where fillers aren't counted
  answerLengthSec: number | null;
  lengthFlagged: boolean;
  lengthMaxSec: number; // flagged above this (2/3 of the answer's limit; 2:00 at the default 3:00)
  rambling: boolean;
  ramblingQuote: string | null;
  ramblingQuoteEnglish?: string | null;
  ramblingReason: string | null;
  timeToStartSec: number | null;
  startFlagged: boolean;
  likeAt?: number[]; // indexes in answerWords of each "like" used as a filler; missing on older reports
  typicalSec?: number | null; // AI estimate: how long most people would take to give this answer in full
}

export interface ReportAnswer {
  mainIndex: number;
  question: string;
  note: string;
  quote: string;
  quoteEnglish?: string | null; // translation, when the quote isn't in English
  structure?: StructureGrade; // only when the interview started with structure grading on
  turns: TurnMeasures[];
}

export interface ReportFix {
  text: string;
  answerNumber: number; // 1-based
}

export interface Report {
  interviewId: string;
  createdAt: string;
  promptVersion: string;
  model: string;
  answers: ReportAnswer[];
  fixes: ReportFix[];
  composure?: ComposureNote[]; // tone notes, written by code from the detected tones
  skipped?: { questionNumber: number; kind: TurnKind; question: string }[];
  noises?: { questionNumber: number; kind: TurnKind; times: number }[];
  repeats?: { answerNumber: number; count: number; examples: string[] }[]; // left out when the owner turned this feedback off
}

export type Agreement = "yes" | "somewhat" | "no";
export const AGREEMENT: Agreement[] = ["yes", "somewhat", "no"];

export interface Rating {
  interviewId: string;
  score: number;
  comment: string | null;
  /** Fixed peer-testing questions (TESTING.md). */
  followupsConnected?: Agreement | null;
  reportSpecific?: Agreement | null;
  confusion?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiCallLog {
  id?: string;
  interviewId: string | null;
  uid: string | null;
  step: AiStep;
  promptVersion: string | null;
  model: string;
  input: string;
  output: string | null;
  responseMs: number;
  costUsd: number;
  error: string | null;
  createdAt: string;
}

export function statusLabel(i: Pick<Interview, "status">): string {
  switch (i.status) {
    case "completed":
      return "Completed";
    case "ended_early":
      return "Ended early";
    case "failed":
      return "Failed";
    default:
      return "In progress";
  }
}
