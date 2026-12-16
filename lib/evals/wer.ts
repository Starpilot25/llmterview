// Word error rate for the voice evaluations. Pure, so it is unit-tested.
const NUMBERISH = /^(\d[\d,.]*%?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|percent)$/;
/** Words for comparison. Numbers are dropped from both sides, since "forty five" and "45" are the same speech. */
export function werTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/%/g, " percent")
    .replace(/(\w)-(\w)/g, "$1$2") // "re-planned" and "replanned" are the same word
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !NUMBERISH.test(w));
}
export function wordErrorRate(ref: string, hyp: string): number {
  const r = werTokens(ref);
  const h = werTokens(hyp);
  if (!r.length) return h.length ? 1 : 0;
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)] as number[]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++)
    for (let j = 1; j <= h.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  return d[r.length][h.length] / r.length;
}
