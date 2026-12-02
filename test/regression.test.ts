import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTask } from "../src/runner.js";
import { runCheck } from "../src/checker.js";
import { buildScorecard, type ScoredRun } from "../src/scorecard.js";
import { computeRegression, renderRegression } from "../src/regression.js";
import { openDb, updateRunCheck } from "../src/store.js";
import type { Task } from "../src/task.js";

const task: Task = {
  name: "reg-task",
  prompt: "do it",
  matrix: [{ harness: "fake", model: "m1" }],
  check: { type: "llm-judge", criteria: "output present" },
};

let dir: string;
let dbPath: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "as-reg-"));
  dbPath = join(dir, "db.sqlite");
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function runOnce(harnessCommand: string) {
  const runs = await runTask(task, { dbPath, harnessCommand });
  const scored: ScoredRun[] = [];
  const db = openDb(dbPath);
  try {
    for (const r of runs) {
      const check = await runCheck(task, r);
      scored.push({ run: r, check });
      if (r.id) updateRunCheck(db, r.id, check.pass, check.reason);
      await rm(r.workspace, { recursive: true, force: true });
    }
  } finally {
    db.close();
  }
  return { runs, scored, batchId: runs[0].batchId ?? null };
}

describe("regression", () => {
  it("reports baseline with no previous run", async () => {
    const { scored, batchId } = await runOnce("echo ok");
    const d = computeRegression(task, scored, batchId, dbPath);
    expect(d.previous).toBeNull();
    expect(renderRegression(d)).toContain("baseline");
  });

  it("detects a regression vs previous run", async () => {
    await runOnce("echo ok");
    const { scored, batchId } = await runOnce("exit 1");
    const d = computeRegression(task, scored, batchId, dbPath);
    expect(d.previous).not.toBeNull();
    expect(d.regressions).toContain("fake/m1");
    expect(d.passRateDelta).toBeLessThan(0);
    expect(renderRegression(d)).toContain("Regressions");
  });

  it("detects an improvement vs previous run", async () => {
    await runOnce("exit 1");
    const { scored, batchId } = await runOnce("echo ok");
    const d = computeRegression(task, scored, batchId, dbPath);
    expect(d.improvements).toContain("fake/m1");
    expect(d.passRateDelta).toBeGreaterThan(0);
  });
});
