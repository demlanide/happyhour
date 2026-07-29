import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminEmail } from "@/lib/admin";
import { countOpenDealReports } from "@/lib/db";
import AdminOptOut from "./AdminOptOut";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await adminEmail();
  if (!admin) notFound();
  const openReports = await countOpenDealReports();

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6">
      <AdminOptOut />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold">HappyEverHour admin</h1>
          <p className="mt-0.5 text-[13px] text-ink-soft">{admin}</p>
        </div>
        <nav className="flex gap-2">
          <Link
            href="/admin"
            className="rounded-full bg-card px-4 py-2 text-[13px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
          >
            Overview
          </Link>
          <Link
            href="/admin/moderation"
            className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-[13px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
          >
            Moderation
            {openReports > 0 && (
              <span className="rounded-full bg-ending px-2 py-0.5 text-[11px] font-bold text-white">
                {openReports}
              </span>
            )}
          </Link>
          <Link
            href="/admin/discover"
            className="rounded-full bg-card px-4 py-2 text-[13px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
          >
            Discover
          </Link>
          <Link
            href="/admin/traffic"
            className="rounded-full bg-card px-4 py-2 text-[13px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
          >
            Traffic
          </Link>
          <Link
            href="/admin/seo"
            className="rounded-full bg-card px-4 py-2 text-[13px] font-semibold text-ink shadow-[0_1px_3px_rgba(31,33,36,0.06)] transition hover:shadow-md"
          >
            SEO
          </Link>
          <Link
            href="/"
            className="rounded-full px-4 py-2 text-[13px] font-semibold text-ink-soft transition hover:text-ink"
          >
            ← App
          </Link>
        </nav>
      </header>
      {children}
    </div>
  );
}
