import { describe, it, expect } from "vitest";
import { estimateCost, getPrice, parseUsageFromStdout, DEFAULT_PRICES } from "../src/cost.js";

describe("cost estimation", () => {
  it("computes cost from token usage", () => {
    const cost = estimateCost({ inputTokens: 1_000_000, outputTokens: 500_000 }, "gpt-4o");
    expect(cost).toBeCloseTo(2.5 + 5, 5);
  });
  it("falls back to default price for unknown models", () => {
    const cost = estimateCost({ inputTokens: 1_000_000, outputTokens: 0 }, "unknown-model");
    expect(cost).toBeCloseTo(DEFAULT_PRICES.default.inputPer1M, 5);
  });
  it("applies per-model overrides", () => {
    const overrides = { "my-model": { inputPer1M: 10, outputPer1M: 20 } };
    expect(getPrice("my-model", overrides)).toEqual(overrides["my-model"]);
    expect(estimateCost({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, "my-model", overrides)).toBeCloseTo(30, 5);
  });
  it("parses JSON usage from stdout", () => {
    expect(parseUsageFromStdout('some log\n{"inputTokens": 1200, "outputTokens": 300}\n')).toEqual({ inputTokens: 1200, outputTokens: 300 });
    expect(parseUsageFromStdout('{"input_tokens": 100, "output_tokens": 50}')).toEqual({ inputTokens: 100, outputTokens: 50 });
  });
  it("parses plain-text usage markers", () => {
    expect(parseUsageFromStdout("input: 1,200 output: 300")).toEqual({ inputTokens: 1200, outputTokens: 300 });
  });
  it("returns null when no usage found", () => {
    expect(parseUsageFromStdout("no tokens here")).toBeNull();
    expect(parseUsageFromStdout("")).toBeNull();
  });
});
