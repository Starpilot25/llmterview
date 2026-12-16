import "server-only";
import { col, firestore } from "./firebase";
import { changedRules, cleanRules, DEFAULT_RULES, ruleValue, type InterviewRules } from "../rules";

export interface RuleChange {
  at: string;
  by: string;
  rule: keyof InterviewRules;
  from: string;
  to: string;
}
export interface SavedRules {
  rules: InterviewRules;
  changes: RuleChange[]; // newest first
}

const KEEP = 30;
const ref = () => col.config().doc("rules");
const parse = (d: FirebaseFirestore.DocumentData | undefined): SavedRules => ({ rules: cleanRules(d?.rules), changes: Array.isArray(d?.changes) ? (d.changes as RuleChange[]) : [] });

/** The rules for new interviews. Throws if they can't be read: starting with the wrong rules would be worse than a retry. */
export async function loadRules(): Promise<SavedRules> {
  return parse((await ref().get()).data());
}

/** For text on Setup and Help, where the defaults are good enough if the read fails. */
export const rulesForText = () => loadRules().then((s) => s.rules, () => DEFAULT_RULES);

export async function saveRules(patch: unknown, by: string): Promise<SavedRules> {
  return firestore().runTransaction(async (tx) => {
    const now = parse((await tx.get(ref())).data());
    const rules = cleanRules(patch, now.rules);
    const at = new Date().toISOString();
    const fresh = changedRules(now.rules, rules).map((rule) => ({ at, by, rule, from: ruleValue(rule, now.rules), to: ruleValue(rule, rules) }));
    const next = { rules, changes: [...fresh, ...now.changes].slice(0, KEEP) };
    if (fresh.length) tx.set(ref(), next);
    return next;
  });
}
