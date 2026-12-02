import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface RunRecord {
  id?: number;
  batchId?: string | null;
  taskName: string;
  harness: string;
  model: string;
  exitCode: number | null;
  durationMs: number;
  stdout: string;
  stderr: string;
  status: "completed" | "timeout" | "error";
  checkPass?: boolean | null;
  checkReason?: string | null;
  createdAt: string;
}

export function openDb(dbPath: string): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_name TEXT NOT NULL,
      harness TEXT NOT NULL,
      model TEXT NOT NULL,
      exit_code INTEGER,
      duration_ms INTEGER NOT NULL,
      stdout TEXT NOT NULL,
      stderr TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_runs_task ON runs(task_name);
  `);
  // Migration: add batch_id column if missing
  const cols = db.prepare("PRAGMA table_info(runs)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "batch_id")) {
    db.exec("ALTER TABLE runs ADD COLUMN batch_id TEXT");
    db.exec("CREATE INDEX IF NOT EXISTS idx_runs_batch ON runs(batch_id)");
  }
  if (!cols.some((c) => c.name === "check_pass")) {
    db.exec("ALTER TABLE runs ADD COLUMN check_pass INTEGER");
    db.exec("ALTER TABLE runs ADD COLUMN check_reason TEXT");
  }
  return db;
}

export function insertRun(db: Database.Database, run: RunRecord): number {
  const stmt = db.prepare(`
    INSERT INTO runs (batch_id, task_name, harness, model, exit_code, duration_ms, stdout, stderr, status, check_pass, check_reason, created_at)
    VALUES (@batchId, @taskName, @harness, @model, @exitCode, @durationMs, @stdout, @stderr, @status, @checkPass, @checkReason, @createdAt)
  `);
  const info = stmt.run({ ...run, batchId: run.batchId ?? null, checkPass: run.checkPass === null || run.checkPass === undefined ? null : (run.checkPass ? 1 : 0), checkReason: run.checkReason ?? null });
  return Number(info.lastInsertRowid);
}

export function listRuns(db: Database.Database, taskName?: string): RunRecord[] {
  const rows = taskName
    ? db.prepare("SELECT * FROM runs WHERE task_name = ? ORDER BY id DESC").all(taskName)
    : db.prepare("SELECT * FROM runs ORDER BY id DESC").all();
  return (rows as any[]).map((r) => ({
    id: r.id,
    batchId: r.batch_id ?? null,
    taskName: r.task_name,
    harness: r.harness,
    model: r.model,
    exitCode: r.exit_code,
    durationMs: r.duration_ms,
    stdout: r.stdout,
    stderr: r.stderr,
    status: r.status,
    checkPass: r.check_pass === null || r.check_pass === undefined ? null : Boolean(r.check_pass),
    checkReason: r.check_reason ?? null,
    createdAt: r.created_at,
  }));
}

export function updateRunCheck(db: Database.Database, id: number, pass: boolean, reason: string): void {
  db.prepare("UPDATE runs SET check_pass = ?, check_reason = ? WHERE id = ?").run(pass ? 1 : 0, reason, id);
}

export interface BatchSummary {
  batchId: string | null;
  taskName: string;
  createdAt: string;
  runs: RunRecord[];
}

// Group runs for a task into batches (one batch = one `agentscorecard run` invocation).
// Batches are ordered newest first.
export function listBatches(db: Database.Database, taskName: string): BatchSummary[] {
  const runs = listRuns(db, taskName);
  const map = new Map<string, BatchSummary>();
  for (const r of runs) {
    const key = r.batchId ?? `legacy-${r.createdAt}`;
    let b = map.get(key);
    if (!b) {
      b = { batchId: r.batchId ?? null, taskName: r.taskName, createdAt: r.createdAt, runs: [] };
      map.set(key, b);
    }
    b.runs.push(r);
  }
  return [...map.values()].sort((a, b) => {
    const aMax = Math.max(...a.runs.map((r) => r.id ?? 0));
    const bMax = Math.max(...b.runs.map((r) => r.id ?? 0));
    return bMax - aMax;
  });
}
