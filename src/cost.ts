// Cost estimation: token usage -> USD via a local price table with per-model overrides.

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelPrice {
  inputPer1M: number; // USD per 1M input tokens
  outputPer1M: number; // USD per 1M output tokens
}

// Local price table (USD per 1M tokens). Override per model via the `overrides` arg.
export const DEFAULT_PRICES: Record<string, ModelPrice> = {
  "claude-code": { inputPer1M: 3, outputPer1M: 15 },
  "claude-3-5-sonnet": { inputPer1M: 3, outputPer1M: 15 },
  "gpt-4o": { inputPer1M: 2.5, outputPer1M: 10 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "codex": { inputPer1M: 2.5, outputPer1M: 10 },
  "default": { inputPer1M: 1, outputPer1M: 5 },
};

export function getPrice(model: string, overrides: Record<string, ModelPrice> = {}): ModelPrice {
  if (overrides[model]) return overrides[model];
  if (DEFAULT_PRICES[model]) return DEFAULT_PRICES[model];
  return DEFAULT_PRICES["default"];
}

export function estimateCost(usage: TokenUsage, model: string, overrides: Record<string, ModelPrice> = {}): number {
  const price = getPrice(model, overrides);
  return (usage.inputTokens / 1_000_000) * price.inputPer1M + (usage.outputTokens / 1_000_000) * price.outputPer1M;
}

// Best-effort parse of token usage from harness stdout.
// Accepts a JSON object with inputTokens/outputTokens (or input_tokens/output_tokens),
// or a line containing "input: N" / "output: N" style markers.
export function parseUsageFromStdout(stdout: string): TokenUsage | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  // Try to find a JSON object in the output
  const jsonMatch = trimmed.match(/\{[^{}]*(?:input|output)[^{}]*\}/i);
  if (jsonMatch) {
    try {
      const obj = JSON.parse(jsonMatch[0]);
      const input = Number(obj.inputTokens ?? obj.input_tokens ?? obj.input ?? 0);
      const output = Number(obj.outputTokens ?? obj.output_tokens ?? obj.output ?? 0);
      if (input > 0 || output > 0) return { inputTokens: input, outputTokens: output };
    } catch { /* fall through */ }
  }
  const inMatch = trimmed.match(/(?:input|prompt)[^0-9]{0,20}([0-9][0-9,]*)/i);
  const outMatch = trimmed.match(/(?:output|completion)[^0-9]{0,20}([0-9][0-9,]*)/i);
  if (inMatch || outMatch) {
    const inputTokens = inMatch ? Number(inMatch[1].replace(/,/g, "")) : 0;
    const outputTokens = outMatch ? Number(outMatch[1].replace(/,/g, "")) : 0;
    if (inputTokens > 0 || outputTokens > 0) return { inputTokens, outputTokens };
  }
  return null;
}
