import { describe, it, expect } from "vitest";
import { buildScorecard, renderMarkdown, scoreRun } from "../src/scorecard.js";
import type { Task } from "../src/task.js";
import type { RunCellResult } from "../src/runner.js";

const task: Task = {
  name: "demo",
  prompt: "do it",
  matrix: [{ harness: "h", model: "gpt-4o" }],
  check: { type: "command", command: "true" },
};

function run(over: Partial<RunCellResult> = {}): RunCellResult {
  return {
    taskName: "demo", harness: "h", model: "gpt-4o",
    exitCode: 0, durationMs: 1200, stdout: '{"inputTokens":1000,"outputTokens":500}',
    stderr: "", status: "completed", createdAt: "2026-01-01T00:00:00.000Z",
    id: 1, workspace: "/tmp/x", ...over,
  };
}

describe("scorecard", () => {
  it("scores a run with cost from usage", () => {
    const sc = scoreRun(task, run(), { pass: true, reason: "ok" });
    expect(sc.pass).toBe(true);
    expect(sc.costUsd).toBeGreaterThan(0);
  });

  it("builds aggregate scorecard", () => {
    const sc = buildScorecard(task, [
      { run: run(), check: { pass: true, reason: "ok" } },
      { run: run({ harness: "h2", durationMs: 3000 }), check: { pass: false, reason: "bad" } },
    ]);
    expect(sc.total).toBe(2);
    expect(sc.passed).toBe(1);
    expect(sc.passRate).toBeCloseTo(0.5);
    expect(sc.totalDurationMs).toBe(4200);
  });

  it("renders markdown with snapshot", () => {
    const sc = buildScorecard(task, [
      { run: run(), check: { pass: true, reason: "ok" } },
      { run: run({ harness: "h2", durationMs: 3000, stdout: "" }), check: { pass: false, reason: "bad | thing" } },
    ]);
    sc.generatedAt = "2026-01-01T00:00:00.000Z";
    expect(renderMarkdown(sc)).toMatchSnapshot();
  });
});
