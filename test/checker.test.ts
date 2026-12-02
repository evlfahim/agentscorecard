import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/checker.js";
import type { Task } from "../src/task.js";
import type { RunCellResult } from "../src/runner.js";

let ws: string;
beforeEach(async () => { ws = await mkdtemp(join(tmpdir(), "asc-check-")); });
afterEach(async () => { await rm(ws, { recursive: true, force: true }); });

function makeRun(overrides: Partial<RunCellResult> = {}): RunCellResult {
  return {
    id: null, taskName: "t", harness: "h", model: "m", exitCode: 0, durationMs: 1,
    stdout: "ok", stderr: "", status: "completed", createdAt: new Date().toISOString(),
    workspace: ws, ...overrides,
  };
}

describe("command check", () => {
  it("passes on exit 0", async () => {
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "command", command: "true" } } as Task;
    const r = await runCheck(task, makeRun());
    expect(r.pass).toBe(true);
  });
  it("fails on non-zero exit", async () => {
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "command", command: "false" } } as Task;
    const r = await runCheck(task, makeRun());
    expect(r.pass).toBe(false);
    expect(r.reason).toContain("failed");
  });
});

describe("file check", () => {
  it("passes when file exists with expected content", async () => {
    await writeFile(join(ws, "out.txt"), "hello world");
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "file", path: "out.txt", contains: "world" } } as Task;
    const r = await runCheck(task, makeRun());
    expect(r.pass).toBe(true);
  });
  it("fails when file missing", async () => {
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "file", path: "nope.txt" } } as Task;
    const r = await runCheck(task, makeRun());
    expect(r.pass).toBe(false);
    expect(r.reason).toContain("not found");
  });
  it("fails when content mismatch", async () => {
    await writeFile(join(ws, "out.txt"), "hello");
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "file", path: "out.txt", contains: "goodbye" } } as Task;
    const r = await runCheck(task, makeRun());
    expect(r.pass).toBe(false);
  });
});

describe("llm-judge stub", () => {
  it("passes with output", async () => {
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "llm-judge", criteria: "looks good" } } as Task;
    const r = await runCheck(task, makeRun());
    expect(r.pass).toBe(true);
  });
  it("fails on empty output", async () => {
    const task = { name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "llm-judge", criteria: "looks good" } } as Task;
    const r = await runCheck(task, makeRun({ stdout: "  " }));
    expect(r.pass).toBe(false);
  });
});
