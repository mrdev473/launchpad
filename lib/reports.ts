/**
 * User-submitted bug reports and questions, shown on the /admin dashboard.
 * Same zero-database pattern as the launch registry: one JSON array in
 * Vercel Blob (local file in dev). Read-modify-write is racy under heavy
 * concurrency — fine at current report volume.
 */

import { randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

export type ReportCategory = "bug" | "question";
export type ReportStatus = "open" | "resolved";

export interface Report {
  id: string;
  category: ReportCategory;
  message: string;
  email?: string;
  wallet?: string;
  createdAt: number;
  status: ReportStatus;
}

export const MAX_REPORTS = 500;

const LOCAL_PATH = path.join(process.cwd(), ".uploads", "reports.json");
const BLOB_PATH = "reports/reports.json";

async function readReportsStrict(): Promise<Report[]> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { list } = await import("@vercel/blob");
    const { blobs } = await list({ prefix: BLOB_PATH, limit: 1 });
    if (!blobs.length) return [];
    const res = await fetch(blobs[0].url, { cache: "no-store" });
    if (!res.ok) throw new Error(`reports read failed: ${res.status}`);
    const data: unknown = await res.json();
    if (!Array.isArray(data)) throw new Error("reports read: not an array");
    return data as Report[];
  }
  try {
    return JSON.parse(await readFile(LOCAL_PATH, "utf8")) as Report[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

/** Newest first — maintained by addReport's unshift. */
export async function readReports(): Promise<Report[]> {
  try {
    return await readReportsStrict();
  } catch (err) {
    console.error("readReports failed:", err);
    return [];
  }
}

async function writeReports(reports: Report[]): Promise<void> {
  const json = JSON.stringify(reports);
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    await put(BLOB_PATH, json, {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return;
  }
  await mkdir(path.dirname(LOCAL_PATH), { recursive: true });
  await writeFile(LOCAL_PATH, json);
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
  const reports = await readReportsStrict();
  reports.unshift(full);
  await writeReports(reports.slice(0, MAX_REPORTS));
  return full;
}

/** Returns false when the id is unknown. */
export async function setReportStatus(
  id: string,
  status: ReportStatus
): Promise<boolean> {
  const reports = await readReportsStrict();
  const report = reports.find((r) => r.id === id);
  if (!report) return false;
  report.status = status;
  await writeReports(reports);
  return true;
}
