import { describe, it, expect } from "vitest";
import { getAdapter, buildHarnessCommand, claudeCodeAdapter, codexAdapter, shellAdapter } from "../src/adapters.js";
import { runCheck, stubJudge, type LlmJudge } from "../src/checker.js";
import type { Task } from "../src/task.js";
import type { RunCellResult } from "../src/runner.js";

const task: Task = {
  name: "t",
  prompt: "do it",
  matrix: [{ harness: "claude-code", model: "claude-3-5-sonnet" }],
  check: { type: "llm-judge", criteria: "works" },
};

describe("harness adapters", () => {
  it("claude-code adapter builds a claude command", () => {
    const cmd = claudeCodeAdapter.buildCommand({ harness: "claude-code", model: "m" }, task, "/tmp/ws");
    expect(cmd).toContain("claude");
    expect(cmd).toContain("--model");
    expect(cmd).toContain("do it");
  });
  it("codex adapter builds a codex exec command", () => {
    const cmd = codexAdapter.buildCommand({ harness: "codex", model: "gpt-4o" }, task, "/tmp/ws");
    expect(cmd).toContain("codex exec");
    expect(cmd).toContain("gpt-4o");
  });
  it("shell adapter falls back for unknown harnesses", () => {
    expect(getAdapter("unknown-harness")).toBe(shellAdapter);
    const cmd = buildHarnessCommand({ harness: "unknown-harness", model: "m" }, task, "/tmp/ws");
    expect(cmd).toContain("unknown-harness");
  });
  it("adapters parse usage from stdout", () => {
    expect(claudeCodeAdapter.parseUsage('{"inputTokens": 10, "outputTokens": 5}')).toEqual({ inputTokens: 10, outputTokens: 5 });
  });
});

describe("pluggable LLM judge", () => {
  const run: RunCellResult = {
    id: 1, batchId: null, taskName: "t", harness: "claude-code", model: "m",
    exitCode: 0, durationMs: 1, stdout: "done", stderr: "", status: "completed",
    createdAt: new Date().toISOString(), workspace: "/tmp/ws",
  };
  it("stub judge passes on completed run with output", async () => {
    const r = await runCheck(task, run);
    expect(r.pass).toBe(true);
  });
  it("custom judge is used when provided", async () => {
    const judge: LlmJudge = { judge: () => ({ pass: false, reason: "custom judge says no" }) };
    const r = await runCheck(task, run, { judge });
    expect(r.pass).toBe(false);
    expect(r.reason).toBe("custom judge says no");
  });
  it("stub judge fails on empty output", async () => {
    const r = await runCheck(task, { ...run, stdout: "" });
    expect(r.pass).toBe(false);
  });
  it("stubJudge is exported and callable", () => {
    expect(stubJudge.judge("c", run).pass).toBe(true);
  });
});
