// Interview rules the team can change (Team view → Interview rules, DECISIONS.md #73). Pure, unit-tested.
// Each interview saves the rules it started with, so a change never affects one in progress.
import type { Turn } from "./types";

export const FOLLOWUP_RULES = ["smart_1_2", "always_1", "smart_0_1", "smart_0_2"] as const;
export type FollowupRule = (typeof FOLLOWUP_RULES)[number];

export interface InterviewRules {
  followups: FollowupRule;
  comments: boolean; // "Please calm down", "I didn't follow that" during the interview
  endOnEmpty: boolean; // end after three nonsense answers, or three without words, in a row
  endOnInsults: boolean; // one warning about insults or hate, then end
  countHesitations: boolean; // "hmm", "eh", "er" count toward the filler measure
  flagShortFollowups: boolean; // answers to follow-ups are flagged under 30 seconds, like main answers
}

/** Follows the spec, except for the insult rule, which the team chose to keep. */
export const DEFAULT_RULES: InterviewRules = { followups: "smart_1_2", comments: false, endOnEmpty: false, endOnInsults: true, countHesitations: false, flagShortFollowups: true };
/** "Reset to spec": nothing departs from it. */
export const SPEC_RULES: InterviewRules = { ...DEFAULT_RULES, endOnInsults: false };
/** How interviews worked before these rules existed. Used for interviews saved without any. */
export const EARLIER_RULES: InterviewRules = { followups: "always_1", comments: true, endOnEmpty: true, endOnInsults: true, countHesitations: true, flagShortFollowups: true };

/** A rule added after an interview was saved had, until then, always worked as in EARLIER_RULES. */
export const rulesOf = (i: { rules?: InterviewRules | null }): InterviewRules => ({ ...EARLIER_RULES, ...i.rules });

/** Keeps only known values; anything missing or wrong comes from `base`. */
export function cleanRules(x: unknown, base: InterviewRules = DEFAULT_RULES): InterviewRules {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const flag = (k: "comments" | "endOnEmpty" | "endOnInsults" | "countHesitations" | "flagShortFollowups") => (typeof o[k] === "boolean" ? (o[k] as boolean) : base[k]);
  return {
    followups: FOLLOWUP_RULES.includes(o.followups as FollowupRule) ? (o.followups as FollowupRule) : base.followups,
    comments: flag("comments"),
    endOnEmpty: flag("endOnEmpty"),
    endOnInsults: flag("endOnInsults"),
    countHesitations: flag("countHesitations"),
    flagShortFollowups: flag("flagShortFollowups"),
  };
}

/** Every question gets at least `min` follow-ups; up to `max` when the answer leads to them. */
export const followupRange = (r: FollowupRule) =>
  ({ smart_1_2: { min: 1, max: 2 }, always_1: { min: 1, max: 1 }, smart_0_1: { min: 0, max: 1 }, smart_0_2: { min: 0, max: 2 } })[r];

export const FOLLOWUP_NAMES: Record<FollowupRule, string> = {
  smart_1_2: "Smart: one or two",
  always_1: "Always one",
  smart_0_1: "Smart: none or one",
  smart_0_2: "Smart: none to two",
};
export const RULE_NAMES: Record<keyof InterviewRules, string> = {
  followups: "Follow-ups per question",
  comments: "Comments during the interview",
  endOnEmpty: "End after three nonsense or silent answers in a row",
  endOnInsults: "End after repeated insults or hate",
  countHesitations: "Count “hmm”, “eh” and “er” as fillers",
  flagShortFollowups: "Flag follow-ups under 30 seconds",
};
export const RULE_KEYS = Object.keys(RULE_NAMES) as (keyof InterviewRules)[];
export const ruleValue = (k: keyof InterviewRules, r: InterviewRules) => (k === "followups" ? FOLLOWUP_NAMES[r.followups] : r[k] ? "On" : "Off");
export const changedRules = (a: InterviewRules, b: InterviewRules) => RULE_KEYS.filter((k) => a[k] !== b[k]);

/** Which parts of the spec a choice departs from. Empty: it follows the spec. */
export function departures(k: keyof InterviewRules, r: InterviewRules): string[] {
  if (k === "followups") return followupRange(r.followups).min === 0 ? ["I3"] : [];
  if (k === "flagShortFollowups") return r[k] ? [] : ["the answer-length limits"];
  if (!r[k]) return [];
  return { comments: ["F1"], endOnEmpty: ["I7"], endOnInsults: ["F1", "I7"], countHesitations: ["the filler-word list"] }[k];
}

/** A short name for the set an interview used, for Team view. */
export function rulesLabel(r: InterviewRules | null | undefined): string {
  if (!r) return "Earlier version";
  r = rulesOf({ rules: r });
  if (!changedRules(r, SPEC_RULES).length) return "Spec";
  return changedRules(r, DEFAULT_RULES).length ? "Custom" : "Default";
}

/** One sentence for Setup and Help. */
export const FOLLOWUP_TEXT: Record<FollowupRule, string> = {
  smart_1_2: "Each question gets a follow-up about what you said, and sometimes a second one.",
  always_1: "Each question gets one follow-up about what you said.",
  smart_0_1: "The interviewer may ask a follow-up about what you said.",
  smart_0_2: "The interviewer may ask one or two follow-ups about what you said.",
};

/** True when nothing planned is left: every question was answered, with its required follow-ups, and nothing asked is unanswered. */
export function allAnswered(turns: Pick<Turn, "kind" | "mainIndex" | "answerTranscript">[], numQuestions: number, r: InterviewRules): boolean {
  if (turns.some((t) => !t.answerTranscript)) return false;
  const { min } = followupRange(r.followups);
  return Array.from({ length: numQuestions }, (_, q) => turns.filter((t) => t.mainIndex === q)).every(
    (ts) => ts.some((t) => t.kind === "question") && ts.filter((t) => t.kind === "followup").length >= min,
  );
}
