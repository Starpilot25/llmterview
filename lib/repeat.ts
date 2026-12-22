// Spots a spoken request to hear the question again ("Sorry, could you repeat that?").
// Only a short utterance that is *nothing but* the request counts, so an answer like
// "My manager asked me to repeat the test" never triggers a replay.

export const REPEAT_WINDOW_SEC = 15; // only listen for it at the start of an answer
const MAX_WORDS = 12;

const LEAD = "(?:(?:sorry|um+|uh+|so|okay|ok|hmm+|excuse me|pardon me|i'?m sorry|apologies|yeah|hi|hey)\\s+)*";
const POLITE = "(?:\\s+(?:please|again|one more time|for me|once more|real quick))*";
const OBJ = "(?:that|it|this|the question|that question|the last question|the last part|the follow ?up|that again)";

const CORE = [
  `(?:can|could|would|will) you (?:please )?(?:repeat|say|ask|read|restate|rephrase) ${OBJ}`,
  `(?:can|could|would|will) you (?:please )?repeat`,
  `(?:please )?(?:repeat|restate|rephrase) ${OBJ}`,
  `(?:please )?repeat`,
  `what was (?:that|the question|it)`,
  `what (?:is|was) the question`,
  `i (?:didn'?t|did not|couldn'?t|could not) (?:catch|hear|get|understand) ${OBJ}`,
  `(?:can|could|may) i (?:hear|get) ${OBJ}`,
  `(?:pardon|come again|say again|say that again|one more time)`,
];

const RE = new RegExp(`^${LEAD}(?:${CORE.join("|")})${POLITE}$`);

export function normalizeUtterance(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^a-z' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isRepeatRequest(utterance: string): boolean {
  const n = normalizeUtterance(utterance);
  if (!n) return false;
  if (n.split(" ").length > MAX_WORDS) return false;
  return RE.test(n);
}

/** Other short things a candidate may ask instead of answering (DECISIONS.md #58). */
export type AskKind = "repeat" | "rephrase" | "time" | "skip" | "ai";

const OPEN = "(?:(?:wait|actually|well|but)\\s+)?";
const END = "(?:\\s+(?:please|exactly|again|for me|here|sorry))*";
const THIS = "(?:this|that|it|this one|that one|this question|that question|the question|the follow ?up)";
const BOT = "(?:(?:a|an)\\s+)?(?:(?:real|actual|live)\\s+)*(?:human being|human|person|bot|chat ?bot|robot|machine|computer|ai|a i|recording|real)";
const PERSON = "(?:(?:a|an|the|any|some|another)\\s+)?(?:(?:real|actual|live|human)\\s+)*(?:human being|human|person|people|someone|somebody|interviewer|recruiter)";
/** "Are you a bot?" and "Can I talk to a person?" get the same honest reply (DECISIONS.md #83). */
const AI_ASK = `(?:${[
  `are you (?:actually |really |just |even )?${BOT}(?: or ${BOT})?`,
  `(?:is this|am i (?:talking|speaking) (?:to|with)) (?:actually |really |just )?${BOT}(?: or ${BOT})?`,
  `is there ${PERSON}(?: (?:here|there|i can (?:talk|speak) (?:to|with)))?`,
  `(?:(?:can|could|may) i (?:please )?|let me |i want to |i need to |i'?d (?:like|prefer) to |i'?d rather |i would (?:like|prefer) to |i would rather )(?:talk|speak) (?:to|with) ${PERSON}(?: instead)?`,
  `(?:i want|i need|i'?d like|i would like|i'?d prefer) ${PERSON}(?: instead)?`,
  `(?:(?:can|could|would|will) you (?:please )?)?(?:get|give|connect|transfer) me (?:to |with )?${PERSON}`,
  `schedule me an appointment with ${PERSON}`,
].join("|")})`;
const ASKS: { kind: AskKind; core: string[] }[] = [
  {
    kind: "rephrase",
    core: [
      "what do you mean(?: by (?:that|this|it|the question|that question|\\w+(?: \\w+){0,3}))?",
      `what does ${THIS} mean`,
      `i (?:don'?t|do not|didn'?t|did not) (?:really |quite )?understand(?: (?:${THIS}|what you mean|what you'?re asking))?`,
      `i'?m not sure (?:i understand|what you mean|what you'?re asking)(?: ${THIS})?`,
      `(?:(?:can|could|would|will) you (?:please )?)?(?:rephrase|reword|explain|clarify|simplify)(?: ${THIS})?`,
      `(?:can|could) you (?:please )?(?:say|ask|put) ${THIS} (?:another way|in another way|differently|in simpler words|more simply)`,
    ],
  },
  {
    kind: "time",
    core: [
      "how (?:long|much time) do i (?:have|get)(?: (?:left|to answer|for this|for this one|for each answer|for each question))?",
      "how long (?:should|can) (?:my answer|i|the answer|this) (?:be|talk|take|speak)(?: for)?",
      "(?:is there|what'?s|what is) (?:a |the )?time limit",
    ],
  },
  {
    kind: "skip",
    core: [
      "skip",
      "pass",
      "next question",
      `(?:(?:can|could|may) (?:we|i|you) |let'?s |i'?d like to |i would like to |i want to |i'?ll |i'?m going to )(?:please )?(?:skip|pass on|pass)(?: ${THIS})?`,
      `(?:please )?skip ${THIS}`,
      "(?:(?:can|could|may) we |let'?s )(?:please )?(?:move on|go to the next (?:one|question))(?: to the next (?:one|question))?",
    ],
  },
  { kind: "ai", core: [`${AI_ASK}(?:${END} ${AI_ASK})?`] },
];
const ASK_RES = ASKS.map((a) => ({ kind: a.kind, re: new RegExp(`^${LEAD}${OPEN}(?:${a.core.join("|")})${END}$`) }));

/** What the candidate is asking for, or null when it's an answer. Only counts when it's all they said. */
export function askKind(utterance: string): AskKind | null {
  const n = normalizeUtterance(utterance);
  if (!n || n.split(" ").length > MAX_WORDS) return null;
  return ASK_RES.find((a) => a.re.test(n))?.kind ?? (isRepeatRequest(utterance) ? "repeat" : null);
}

export const AI_LINE = "I'm an AI, and this is a practice interview, so there's no person I can bring in. Go ahead with your answer whenever you're ready.";
export const TIME_LINE = "You have up to 3 minutes for each answer, and pausing is fine. Go ahead whenever you're ready.";
