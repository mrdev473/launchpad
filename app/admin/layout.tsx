import type { Metadata } from "next";
import { isAdmin } from "@/lib/admin-auth";
import { readReports } from "@/lib/reports";
import { AdminLogin } from "@/components/admin/admin-login";
import { AdminShell } from "@/components/admin/shell";
import { networkName } from "@/components/admin/health";

export const metadata: Metadata = {
  title: "Admin — CoinFast",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) {
    return (
      <main className="flex-1 px-4">
        <AdminLogin />
      </main>
    );
  }
  const reports = await readReports().catch(() => []);
  const openReports = reports.filter((r) => r.status === "open").length;
  return (
    <AdminShell badges={{ "/admin/reports": openReports }} network={networkName()}>
      {children}
    </AdminShell>
  );
}
