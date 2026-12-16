// AI prices used to estimate cost per call (USD). Check these against the providers' pricing pages
// before relying on the Team view's cost numbers; they change.
//   Anthropic: https://platform.claude.com/docs/en/about-claude/pricing
//   Deepgram:  https://deepgram.com/pricing

export const MODELS = {
  fast: "claude-haiku-5-5", // questions and follow-ups (speed: I4)
  report: "claude-sonnet-5-5", // feedback report (quality)
  stt: "nova-3",
  tts: "aura-2-thalia-en",
} as const;

const ANTHROPIC_PER_MTOK: Record<string, { in: number; out: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5 }, // prompts up to 100k tokens
  "claude-sonnet-5-5": { in: 2, out: 10 },
};

const DEEPGRAM = {
  sttPrerecordedPerMin: 0.0043,
  sttStreamingPerMin: 0.0077,
  ttsPer1kChars: 0.03,
  multilingualPerMin: 0.001, // on top of the English rate
  keytermsPerMin: 0.0013,
};

export function anthropicCost(model: string, inputTokens: number, outputTokens: number) {
  const p = ANTHROPIC_PER_MTOK[model];
  if (!p) return 0;
  return (inputTokens * p.in + outputTokens * p.out) / 1_000_000;
}

export function sttCost(seconds: number, streaming = false, extra: { multilingual?: boolean; terms?: boolean } = {}) {
  const rate = (streaming ? DEEPGRAM.sttStreamingPerMin : DEEPGRAM.sttPrerecordedPerMin) + (extra.multilingual ? DEEPGRAM.multilingualPerMin : 0) + (extra.terms ? DEEPGRAM.keytermsPerMin : 0);
  return (Math.max(0, seconds) / 60) * rate;
}

export function ttsCost(chars: number) {
  return (Math.max(0, chars) / 1000) * DEEPGRAM.ttsPer1kChars;
}
