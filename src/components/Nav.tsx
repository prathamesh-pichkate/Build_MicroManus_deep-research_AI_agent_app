"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function Nav({
  credits,
  active,
}: {
  credits: number;
  active: "chat" | "settings" | "usage";
}) {
  const router = useRouter();

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  }

  const linkClass = (page: string) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition ${
      active === page
        ? "bg-neutral-800 text-white"
        : "text-neutral-400 hover:text-white"
    }`;

  return (
    <header className="flex items-center justify-between border-b border-neutral-800 bg-neutral-950 px-4 py-3">
      <div className="flex items-center gap-4">
        <Link href="/chat" className="font-semibold tracking-tight">
          MicroManus
        </Link>
        <nav className="flex items-center gap-1">
          <Link href="/chat" className={linkClass("chat")}>
            Chat
          </Link>
          <Link href="/settings" className={linkClass("settings")}>
            Settings
          </Link>
          <Link href="/usage" className={linkClass("usage")}>
            Usage
          </Link>
        </nav>
      </div>
      <div className="flex items-center gap-3">
        <span className="rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1 text-xs font-medium text-neutral-300">
          {credits} credit{credits === 1 ? "" : "s"}
        </span>
        <button
          onClick={signOut}
          className="text-sm text-neutral-400 hover:text-white"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}
