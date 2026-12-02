import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, insertRun, listRuns } from "../src/store.js";
import { renderDashboard, runToView, createApp } from "../src/web.js";
import type { AddressInfo } from "node:net";

let dir: string;
let dbPath: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "agentscorecard-web-"));
  dbPath = join(dir, "db.sqlite");
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function seed() {
  const db = openDb(dbPath);
  insertRun(db, { taskName: "t", harness: "h", model: "m", exitCode: 0, durationMs: 1200, stdout: "ok", stderr: "", status: "completed", createdAt: new Date().toISOString() });
  insertRun(db, { taskName: "t", harness: "h", model: "m2", exitCode: 1, durationMs: 300, stdout: "", stderr: "boom", status: "completed", createdAt: new Date().toISOString() });
  db.close();
}

describe("web dashboard", () => {
  it("renders HTML with badges and stats", () => {
    seed();
    const db = openDb(dbPath);
    const runs = listRuns(db).map(runToView);
    db.close();
    const html = renderDashboard(runs);
    expect(html).toContain("AgentScorecard");
    expect(html).toContain("PASS");
    expect(html).toContain("FAIL");
    expect(html).toContain("<th>Task</th>");
  });

  it("serves / and /api/runs over HTTP", async () => {
    seed();
    const app = createApp(dbPath);
    const server = await new Promise<any>((res) => { const s = app.listen(0, () => res(s)); });
    const port = (server.address() as AddressInfo).port;
    try {
      const html = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
      expect(html).toContain("AgentScorecard");
      const api = await fetch(`http://127.0.0.1:${port}/api/runs`).then((r) => r.json()) as any[];
      expect(api.length).toBe(2);
      expect(api[0]).toHaveProperty("pass");
      const tasks = await fetch(`http://127.0.0.1:${port}/api/tasks`).then((r) => r.json()) as any[];
      expect(tasks[0].taskName).toBe("t");
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});

describe("web dashboard check results", () => {
  it("uses stored checkPass/checkReason when present", () => {
    const db = openDb(dbPath);
    insertRun(db, { taskName: "t", harness: "h", model: "m", exitCode: 0, durationMs: 100, stdout: "ok", stderr: "", status: "completed", checkPass: false, checkReason: "file assertion failed", createdAt: new Date().toISOString() });
    db.close();
    const db2 = openDb(dbPath);
    const runs = listRuns(db2).map(runToView);
    db2.close();
    expect(runs[0].pass).toBe(false);
    expect(runs[0].reason).toBe("file assertion failed");
  });
});
