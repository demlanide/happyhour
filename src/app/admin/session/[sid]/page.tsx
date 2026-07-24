import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionEvents } from "@/lib/db";
import { deviceOf, fmtDuration, fmtTime, fmtWhen } from "../../format";

export const dynamic = "force-dynamic";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ sid: string }>;
}) {
  const { sid } = await params;
  const data = await getSessionEvents(sid);
  if (!data) notFound();

  const first = new Date(data.events[0].ts).getTime();
  const last = new Date(data.events[data.events.length - 1].ts).getTime();
  const visible = data.events.filter((e) => e.type !== "ping");

  return (
    <div className="mt-6">
      <Link href="/admin" className="text-[13px] font-semibold text-accent hover:underline">
        ← All sessions
      </Link>
      <h2 className="font-serif mt-2 text-xl font-bold">Session {sid.slice(0, 8)}…</h2>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Meta label="Started" value={fmtWhen(data.events[0].ts)} />
        <Meta label="Duration" value={fmtDuration(Math.round((last - first) / 1000))} />
        <Meta label="Location" value={data.geo ? `📍 ${data.geo}` : "unknown"} />
        <Meta label="Device" value={deviceOf(data.ua)} />
      </div>
      <p className="mt-2 text-[12px] text-ink-soft/70">
        Device id: {data.did ? `…${data.did.slice(-8)}` : "unknown"}
      </p>

      <p className="mt-4 max-w-full truncate text-[12px] text-ink-soft" title={data.ua}>
        {data.ua}
      </p>

      <ol className="mt-5 space-y-1.5">
        {visible.map((e, i) => (
          <li
            key={i}
            className="flex items-start gap-3 rounded-xl bg-card px-3.5 py-2.5 text-[13px] shadow-[0_1px_3px_rgba(31,33,36,0.04)]"
          >
            <span className="w-[74px] shrink-0 tabular-nums text-ink-soft">{fmtTime(e.ts)}</span>
            {e.type === "view" ? (
              <>
                <span className="shrink-0 rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-bold text-accent">
                  view
                </span>
                <span className="min-w-0 truncate font-medium">{e.path}</span>
              </>
            ) : (
              <>
                <span className="shrink-0 rounded-full bg-gold/20 px-2 py-0.5 text-[11px] font-bold text-ink">
                  click
                </span>
                <span className="min-w-0 truncate">
                  <span className="font-medium">{e.label ?? "(unlabeled)"}</span>
                  {e.href && <span className="text-ink-soft"> → {e.href}</span>}
                  <span className="text-ink-soft/70"> · on {e.path}</span>
                </span>
              </>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[12px] text-ink-soft">
        {visible.length} events shown · heartbeat pings hidden (used only for duration).
      </p>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] bg-card p-3 shadow-[0_1px_3px_rgba(31,33,36,0.05)]">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className="mt-0.5 text-[14px] font-semibold">{value}</p>
    </div>
  );
}
