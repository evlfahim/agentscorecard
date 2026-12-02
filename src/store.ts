import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface RunRecord {
  id?: number;
  taskName: string;
  harness: string;
  model: string;
  exitCode: number | null;
  durationMs: number;
  stdout: string;
  stderr: string;
  status: "completed" | "timeout" | "error";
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
  return db;
}

export function insertRun(db: Database.Database, run: RunRecord): number {
  const stmt = db.prepare(`
    INSERT INTO runs (task_name, harness, model, exit_code, duration_ms, stdout, stderr, status, created_at)
    VALUES (@taskName, @harness, @model, @exitCode, @durationMs, @stdout, @stderr, @status, @createdAt)
  `);
  const info = stmt.run(run);
  return Number(info.lastInsertRowid);
}

export function listRuns(db: Database.Database, taskName?: string): RunRecord[] {
  const rows = taskName
    ? db.prepare("SELECT * FROM runs WHERE task_name = ? ORDER BY id DESC").all(taskName)
    : db.prepare("SELECT * FROM runs ORDER BY id DESC").all();
  return (rows as any[]).map((r) => ({
    id: r.id,
    taskName: r.task_name,
    harness: r.harness,
    model: r.model,
    exitCode: r.exit_code,
    durationMs: r.duration_ms,
    stdout: r.stdout,
    stderr: r.stderr,
    status: r.status,
    createdAt: r.created_at,
  }));
}
