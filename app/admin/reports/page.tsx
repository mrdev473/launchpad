import { isAdmin } from "@/lib/admin-auth";
import { readReports } from "@/lib/reports";
import { msAgo } from "@/lib/admin/traffic";
import { ReportList } from "@/components/admin/report-list";
import { Card, PageHeader, Tile, Tiles } from "@/components/admin/ui";

/** Bug reports and questions sent through the site. */
export default async function ReportsPage() {
  if (!(await isAdmin())) return null;

  const reports = await readReports();
  const open = reports.filter((r) => r.status === "open").length;
  const week = reports.filter((r) => r.createdAt >= msAgo(7)).length;

  return (
    <>
      <PageHeader title="Reports" description="Bug reports and questions from the report button on the site." />
      <Tiles cols={3}>
        <Tile label="Open" value={open} tone={open > 0 ? "good" : "neutral"} />
        <Tile label="New, 7 days" value={week} />
        <Tile label="Total" value={reports.length} />
      </Tiles>
      <Card>
        <ReportList initial={reports} />
      </Card>
    </>
  );
}
