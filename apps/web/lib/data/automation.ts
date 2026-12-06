import "server-only";
import type { JobRow, WorkerStatusRow } from "@follower-arena/database";
import type { Db } from "./arena";

/** O worker avisa a cada 30 s; sem sinal por 90 s = offline. */
export const ONLINE_MS = 90_000;

export interface AutomationStatus {
  online: WorkerStatusRow[];
  lastSeen: WorkerStatusRow | null;
  jobs: Pick<JobRow, "id" | "kind" | "payload" | "status" | "attempts" | "max_attempts" | "last_error" | "run_at" | "created_at" | "finished_at" | "match_id">[];
  hasPendingManual: boolean;
}

export async function getAutomationStatus(db: Db, accountId: string): Promise<AutomationStatus> {
  const [workers, jobs] = await Promise.all([
    db.from("worker_status").select("*").order("last_seen_at", { ascending: false }).limit(10),
    db
      .from("jobs")
      .select("id, kind, payload, status, attempts, max_attempts, last_error, run_at, created_at, finished_at, match_id")
      .eq("social_account_id", accountId)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);
  if (workers.error) throw new Error(workers.error.message);
  if (jobs.error) throw new Error(jobs.error.message);
  const now = Date.now();
  const online = workers.data.filter((w) => now - new Date(w.last_seen_at).getTime() < ONLINE_MS && w.activity !== "Desligado");
  return {
    online,
    lastSeen: workers.data[0] ?? null,
    jobs: jobs.data,
    hasPendingManual: jobs.data.some((j) => j.kind === "manual_match" && (j.status === "queued" || j.status === "running")),
  };
}
