import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Cell, Task } from "./task.js";
import { buildHarnessCommand } from "./adapters.js";
import { openDb, insertRun, type RunRecord } from "./store.js";

export interface RunCellOptions {
  dbPath?: string;
  harnessCommand?: string; // override for testing / custom harnesses
  timeoutSeconds?: number;
  batchId?: string; // group runs from a single task invocation
}

export interface RunCellResult extends Omit<RunRecord, "id"> {
  id: number | null;
  workspace: string;
}

export function defaultHarnessCommand(cell: Cell, task: Task): string {
  return buildHarnessCommand(cell, task, "");
}

export async function runCell(task: Task, cell: Cell, opts: RunCellOptions = {}): Promise<RunCellResult> {
  const workspace = await mkdtemp(join(tmpdir(), "agentscorecard-"));
  const timeoutMs = (opts.timeoutSeconds ?? task.timeoutSeconds ?? 120) * 1000;
  const command = opts.harnessCommand ?? buildHarnessCommand(cell, task, workspace);
  const started = Date.now();

  let stdout = "";
  let stderr = "";
  let exitCode: number | null = null;
  let status: RunRecord["status"] = "completed";

  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      const child = spawn(command, {
        cwd: workspace,
        shell: true,
        detached: true,
        env: { ...process.env, AGENTSCORECARD_WORKSPACE: workspace },
        stdio: ["ignore", "pipe", "pipe"],
      });
      const timer = setTimeout(() => {
        status = "timeout";
        try { process.kill(-child.pid!, "SIGKILL"); } catch { child.kill("SIGKILL"); }
      }, timeoutMs);
      child.stdout?.on("data", (d) => (stdout += d.toString()));
      child.stderr?.on("data", (d) => (stderr += d.toString()));
      child.on("error", (err) => {
        clearTimeout(timer);
        status = "error";
        reject(err);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    exitCode = code;
    if (status === "completed" && code !== 0) status = "completed";
  } catch (err) {
    stderr += `\n${err instanceof Error ? err.message : String(err)}`;
    status = "error";
    exitCode = null;
  }

  const durationMs = Date.now() - started;
  const record: RunRecord = {
    batchId: opts.batchId ?? null,
    taskName: task.name,
    harness: cell.harness,
    model: cell.model,
    exitCode,
    durationMs,
    stdout,
    stderr,
    status,
    createdAt: new Date().toISOString(),
  };

  let id: number | null = null;
  if (opts.dbPath) {
    const db = openDb(opts.dbPath);
    try {
      id = insertRun(db, record);
    } finally {
      db.close();
    }
  }

  return { ...record, id, workspace };
}

export async function runTask(task: Task, opts: RunCellOptions = {}): Promise<RunCellResult[]> {
  const batchId = opts.batchId ?? `batch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const results: RunCellResult[] = [];
  for (const cell of task.matrix) {
    results.push(await runCell(task, cell, { ...opts, batchId }));
  }
  return results;
}
