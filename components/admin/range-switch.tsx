import Link from "next/link";
import { RANGES, type Range } from "@/lib/admin/range";

/** 7 / 30 / 90 day chips; plain links so the server page re-renders with the new span. */
export function RangeSwitch({ current, path }: { current: Range; path: string }) {
  return (
    <div className="flex gap-1">
      {RANGES.map((r) => (
        <Link key={r.id} href={`${path}?range=${r.id}`} scroll={false} className={`chip !px-3 !py-1 text-xs ${current === r.id ? "chip-active" : ""}`}>
          {r.label}
        </Link>
      ))}
    </div>
  );
}
