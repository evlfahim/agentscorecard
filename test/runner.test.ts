import { describe, it, expect, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCell, runTask } from "../src/runner.js";
import { openDb, listRuns } from "../src/store.js";
import type { Task } from "../src/task.js";

const task: Task = {
  name: "test-task",
  prompt: "do something",
  matrix: [{ harness: "fake", model: "m1" }],
  check: { type: "command", command: "true" },
};

const tmpDirs: string[] = [];
afterEach(async () => {
  while (tmpDirs.length) await rm(tmpDirs.pop()!, { recursive: true, force: true });
});

describe("runCell", () => {
  it("captures exit code, duration and output, and writes a Run record", async () => {
    const dir = await mkdtemp(join(tmpdir(), "as-test-"));
    tmpDirs.push(dir);
    const dbPath = join(dir, "runs.db");
    const res = await runCell(task, task.matrix[0], {
      dbPath,
      harnessCommand: "echo hello && echo err >&2 && exit 0",
    });
    expect(res.exitCode).toBe(0);
    expect(res.status).toBe("completed");
    expect(res.stdout).toContain("hello");
    expect(res.stderr).toContain("err");
    expect(res.durationMs).toBeGreaterThanOrEqual(0);
    expect(res.id).toBeGreaterThan(0);
    const db = openDb(dbPath);
    const runs = listRuns(db, "test-task");
    db.close();
    expect(runs).toHaveLength(1);
    expect(runs[0].harness).toBe("fake");
    expect(runs[0].model).toBe("m1");
    await rm(res.workspace, { recursive: true, force: true });
  });

  it("records non-zero exit code", async () => {
    const res = await runCell(task, task.matrix[0], { harnessCommand: "exit 3" });
    expect(res.exitCode).toBe(3);
    await rm(res.workspace, { recursive: true, force: true });
  });

  it("marks timeout status", async () => {
    const res = await runCell(task, task.matrix[0], {
      harnessCommand: "sleep 5",
      timeoutSeconds: 0.2,
    });
    expect(res.status).toBe("timeout");
    await rm(res.workspace, { recursive: true, force: true });
  });
});

describe("runTask", () => {
  it("runs every cell in the matrix", async () => {
    const t: Task = { ...task, matrix: [{ harness: "a", model: "m" }, { harness: "b", model: "m" }] };
    const results = await runTask(t, { harnessCommand: "true" });
    expect(results).toHaveLength(2);
    for (const r of results) await rm(r.workspace, { recursive: true, force: true });
  });
});
