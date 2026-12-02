import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cmdRun, cmdList, cmdReport } from "../src/cli.js";

let dir: string;
let dbPath: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "agentscorecard-cli-"));
  dbPath = join(dir, "db.sqlite");
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("cli", () => {
  it("run -> list -> report round trip", async () => {
    const taskPath = join(dir, "task.yaml");
    await writeFile(taskPath, `
name: smoke
prompt: say hi
matrix:
  - harness: fake
    model: m1
check:
  type: llm-judge
  criteria: output present
`);
    const out = await cmdRun({ task: taskPath, db: dbPath, harnessCommand: "echo hello" });
    expect(out).toContain("Scorecard: smoke");
    expect(out).toContain("PASS");

    const list = await cmdList({ db: dbPath });
    expect(list).toContain("smoke");
    expect(list).toContain("fake");

    const report = await cmdReport({ task: "smoke", db: dbPath });
    expect(report).toContain("Scorecard: smoke");
  });

  it("list with no runs returns message", async () => {
    expect(await cmdList({ db: dbPath })).toBe("No runs found.");
  });
});
