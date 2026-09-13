/**
 * User-submitted bug reports and questions, shown on the /admin dashboard.
 * Stored in Postgres (`reports` table).
 */

import { randomUUID } from "crypto";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";

export type ReportCategory = "bug" | "question";
export type ReportStatus = "open" | "resolved";

export interface Report {
  id: string;
  category: ReportCategory;
  message: string;
  email?: string;
  wallet?: string;
  /** Epoch ms. */
  createdAt: number;
  status: ReportStatus;
}

export const MAX_REPORTS = 500;

function toReport(row: typeof schema.reports.$inferSelect): Report {
  return {
    id: row.id,
    category: row.category as ReportCategory,
    message: row.message,
    email: row.email ?? undefined,
    wallet: row.wallet ?? undefined,
    createdAt: row.createdAt.getTime(),
    status: row.status as ReportStatus,
  };
}

/** Newest first, at most MAX_REPORTS. */
export async function readReports(): Promise<Report[]> {
  const rows = await getDb()
    .select()
    .from(schema.reports)
    .orderBy(desc(schema.reports.createdAt))
    .limit(MAX_REPORTS);
  return rows.map(toReport);
}

export async function addReport(
  report: Omit<Report, "id" | "createdAt" | "status">
): Promise<Report> {
  const full: Report = {
    ...report,
    id: randomUUID(),
    createdAt: Date.now(),
    status: "open",
  };
  await getDb().insert(schema.reports).values({
    id: full.id,
    category: full.category,
    message: full.message,
    email: full.email ?? null,
    wallet: full.wallet ?? null,
    status: full.status,
    createdAt: new Date(full.createdAt),
  });
  return full;
}

/** Returns false when the id is unknown. */
export async function setReportStatus(
  id: string,
  status: ReportStatus
): Promise<boolean> {
  const updated = await getDb()
    .update(schema.reports)
    .set({ status })
    .where(eq(schema.reports.id, id))
    .returning({ id: schema.reports.id });
  return updated.length > 0;
}
