"use client";

import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn-secondary h-9 px-4 text-xs"
      onClick={async () => {
        await fetch("/api/admin/login", { method: "DELETE" }).catch(() => {});
        router.refresh();
      }}
    >
      Log out
    </button>
  );
}
