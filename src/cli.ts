#!/usr/bin/env node
import { Command } from "commander";
import { mkdir, writeFile, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadTask } from "./task.js";
import { runTask } from "./runner.js";
import { runCheck } from "./checker.js";
import { buildScorecard, renderMarkdown, type ScoredRun } from "./scorecard.js";
import { openDb, listRuns, updateRunCheck } from "./store.js";
import { parseUsageFromStdout, estimateCost } from "./cost.js";
import { computeRegression, renderRegression } from "./regression.js";
import { createApp } from "./web.js";
import { exportScorecard } from "./export.js";

export const DEFAULT_DB = ".agentscorecard/agentscorecard.db";

function reportsDir(dbPath: string): string {
  return join(dbPath.replace(/\/[^/]+$/, ""), "reports");
}

export async function cmdRun(opts: { task: string; db: string; harnessCommand?: string }): Promise<string> {
  const task = await loadTask(opts.task);
  const runs = await runTask(task, { dbPath: opts.db, harnessCommand: opts.harnessCommand });
  const scored: ScoredRun[] = [];
  const db = openDb(opts.db);
  try {
    for (const run of runs) {
      const check = await runCheck(task, run);
      scored.push({ run, check });
      if (run.id) updateRunCheck(db, run.id, check.pass, check.reason);
    }
  } finally {
    db.close();
  }
  const sc = buildScorecard(task, scored);
  const md = renderMarkdown(sc);
  const batchId = runs[0]?.batchId ?? null;
  const regression = computeRegression(task, scored, batchId, opts.db);
  const regMd = renderRegression(regression);
  const dir = reportsDir(opts.db);
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const reportPath = join(dir, `${task.name}-${stamp}.md`);
  await writeFile(reportPath, md);
  return `${md}\n${regMd}\nReport saved to ${reportPath}`;
}

export async function cmdReport(opts: { task: string; db: string }): Promise<string> {
  const dir = reportsDir(opts.db);
  let files: string[] = [];
  try {
    files = (await readdir(dir)).filter((f) => f.startsWith(`${opts.task}-`) && f.endsWith(".md")).sort();
  } catch {
    throw new Error(`No reports found for task "${opts.task}" in ${dir}`);
  }
  if (files.length === 0) throw new Error(`No reports found for task "${opts.task}" in ${dir}`);
  return await readFile(join(dir, files[files.length - 1]), "utf8");
}

export async function cmdExport(opts: { task: string; db: string; out?: string }): Promise<{ markdown: string; html: string; dir: string }> {
  const dir = reportsDir(opts.db);
  const db = openDb(opts.db);
  try {
    const runs = listRuns(db, opts.task);
    if (runs.length === 0) throw new Error(`No runs found for task "${opts.task}"`);
    const batchId = runs[0].batchId ?? null;
    const batch = runs.filter((r) => (r.batchId ?? null) === batchId);
    const scored = batch.map((r) => {
      const usage = parseUsageFromStdout(r.stdout);
      const costUsd = usage ? estimateCost(usage, r.model) : 0;
      const pass = r.checkPass ?? (r.status === "completed" && r.exitCode === 0);
      const reason = r.checkReason ?? `exit ${r.exitCode ?? "error"}`;
      return { run: { ...r, workspace: "" } as any, check: { pass, reason } as any, costUsd };
    });
    const sc = buildScorecard({ name: opts.task } as any, scored);
    const { markdown, html } = exportScorecard(sc);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const outDir = opts.out ?? dir;
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, `${opts.task}-${stamp}.html`), html);
    await writeFile(join(outDir, `${opts.task}-${stamp}.md`), markdown);
    return { markdown, html, dir: outDir };
  } finally {
    db.close();
  }
}

export async function cmdList(opts: { db: string; task?: string }): Promise<string> {
  const db = openDb(opts.db);
  try {
    const runs = listRuns(db, opts.task);
    if (runs.length === 0) return "No runs found.";
    const lines = ["ID\tTask\tHarness\tModel\tStatus\tExit\tTime\tCreated"];
    for (const r of runs) {
      lines.push(`${r.id}\t${r.taskName}\t${r.harness}\t${r.model}\t${r.status}\t${r.exitCode ?? "-"}\t${r.durationMs}ms\t${r.createdAt}`);
    }
    return lines.join("\n");
  } finally {
    db.close();
  }
}

export function buildProgram(): Command {
  const program = new Command();
  program.name("agentscorecard").description("Local-first AI agent benchmark").version("0.1.0");

  program
    .command("run")
    .description("Run a task file across its harness/model matrix")
    .argument("<task>", "path to task YAML/JSON file")
    .option("--db <path>", "SQLite db path", DEFAULT_DB)
    .option("--harness-command <cmd>", "override harness command (testing)")
    .action(async (task: string, opts: { db: string; harnessCommand?: string }) => {
      console.log(await cmdRun({ task, db: opts.db, harnessCommand: opts.harnessCommand }));
    });

  program
    .command("report")
    .description("Print the latest saved report for a task")
    .argument("<task>", "task name")
    .option("--db <path>", "SQLite db path", DEFAULT_DB)
    .action(async (task: string, opts: { db: string }) => {
      console.log(await cmdReport({ task, db: opts.db }));
    });

  program
    .command("list")
    .description("List stored runs")
    .option("--db <path>", "SQLite db path", DEFAULT_DB)
    .option("--task <name>", "filter by task name")
    .action(async (opts: { db: string; task?: string }) => {
      console.log(await cmdList({ db: opts.db, task: opts.task }));
    });

  program
    .command("export")
    .description("Export HTML/Markdown scorecard for a task")
    .argument("<task>", "task name")
    .option("--db <path>", "SQLite db path", DEFAULT_DB)
    .option("--out <dir>", "output directory")
    .action(async (task: string, opts: { db: string; out?: string }) => {
      const res = await cmdExport({ task, db: opts.db, out: opts.out });
      console.log(`Exported HTML/Markdown scorecard for "${task}" to ${res.dir}`);
    });

  program
    .command("serve")
    .description("Serve the local web dashboard")
    .option("--db <path>", "SQLite db path", DEFAULT_DB)
    .option("--port <n>", "port", "3737")
    .action(async (opts: { db: string; port: string }) => {
      const app = createApp(opts.db);
      const port = Number(opts.port);
      await new Promise<void>((resolveListen, rejectListen) => {
        const server = app.listen(port, () => {
          console.log(`AgentScorecard dashboard: http://localhost:${port}`);
          resolveListen();
        });
        server.on("error", rejectListen);
        // Keep the process alive until the user interrupts.
        const shutdown = () => { server.close(); process.exit(0); };
        process.on("SIGINT", shutdown);
        process.on("SIGTERM", shutdown);
      });
      // Stay alive: the listening server holds the event loop; do not return.
      await new Promise<void>(() => {});
    });

  return program;
}

export async function main(argv: string[] = process.argv): Promise<void> {
  await buildProgram().parseAsync(argv);
}

import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { realpathSync } from "node:fs";
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
