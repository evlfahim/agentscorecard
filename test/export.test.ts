import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, writeFile, readFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderHtml, renderSingleFileReport, exportScorecard } from "../src/export.js";
import { buildScorecard } from "../src/scorecard.js";
import { cmdRun, cmdExport } from "../src/cli.js";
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

function scorecard() {
  return buildScorecard(task, [
    { run: run(), check: { pass: true, reason: "ok" } },
    { run: run({ harness: "h2", durationMs: 3000 }), check: { pass: false, reason: "bad <tag>" } },
  ]);
}

describe("export", () => {
  it("renders self-contained HTML with stats and rows", () => {
    const html = renderHtml(scorecard());
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("<style>");
    expect(html).toContain("demo");
    expect(html).toContain("PASS");
    expect(html).toContain("FAIL");
    expect(html).toContain("bad &lt;tag&gt;");
  });

  it("renders a single-file report identical to HTML export", () => {
    const sc = scorecard();
    expect(renderSingleFileReport(sc)).toBe(renderHtml(sc));
  });

  it("exportScorecard returns markdown + html", () => {
    const { markdown, html } = exportScorecard(scorecard());
    expect(markdown).toContain("# Scorecard: demo");
    expect(html).toContain("<!doctype html>");
  });

  describe("cmdExport", () => {
    let dir: string;
    let dbPath: string;
    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), "agentscorecard-export-"));
      dbPath = join(dir, "db.sqlite");
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it("writes HTML and Markdown files for a task", async () => {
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
      await cmdRun({ task: taskPath, db: dbPath, harnessCommand: "echo hello" });
      const outDir = join(dir, "out");
      const res = await cmdExport({ task: "smoke", db: dbPath, out: outDir });
      expect(res.markdown).toContain("Scorecard: smoke");
      expect(res.html).toContain("<!doctype html>");
      const files = await readdir(outDir);
      expect(files.some((f) => f.endsWith(".html"))).toBe(true);
      expect(files.some((f) => f.endsWith(".md"))).toBe(true);
      const htmlFile = files.find((f) => f.endsWith(".html"))!;
      const html = await readFile(join(outDir, htmlFile), "utf8");
      expect(html).toContain("smoke");
    });
  });
});

describe("cmdExport latest batch", () => {
  it("exports only the newest batch, not the newest run's batch ambiguity", async () => {
    const dir = await mkdtemp(join(tmpdir(), "agentscorecard-export-batch-"));
    try {
      const dbPath = join(dir, "db.sqlite");
      const taskPath = join(dir, "task.yaml");
      await writeFile(taskPath, `
name: batched
prompt: p
matrix:
  - harness: fake
    model: m1
check:
  type: command
  command: "true"
`);
      await cmdRun({ task: taskPath, db: dbPath, harnessCommand: "echo one" });
      await cmdRun({ task: taskPath, db: dbPath, harnessCommand: "echo two" });
      const res = await cmdExport({ task: "batched", db: dbPath, out: join(dir, "out") });
      // latest batch has 1 run; markdown should mention only one row (not two runs from two batches)
      const rows = res.markdown.split("\n").filter((l) => l.startsWith("|") && !l.includes("---") && !l.includes("Harness"));
      expect(rows.length).toBe(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
