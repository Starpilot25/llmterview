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
