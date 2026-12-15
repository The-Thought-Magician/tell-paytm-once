import type { Run } from "@/lib/engine/types";
import { dayEn, has, sentence } from "@/lib/format";

export function Timeline({ run }: { run: Run }) {
  return (
    <section aria-labelledby="timeline-h" className="mt-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 id="timeline-h" className="text-xl font-extrabold">
          References and deadlines
        </h3>
        <p className="rounded-lg border-2 border-navy px-2.5 py-0.5 text-sm font-bold">Simulated, not sent</p>
      </div>
      <ol className="ml-2.5 border-l-4 border-navy">
        {run.tracker.map((t) => (
          <li key={t.label} className="relative pb-4 pl-6 last:pb-0">
            <span aria-hidden className="absolute -left-[13px] top-1.5 size-5 rounded-full border-4 border-navy bg-white" />
            <p className="text-lg font-extrabold leading-snug">{t.label}</p>
            <p className="text-base">
              {has(t.ref) ? <span className="font-bold">{t.ref}. </span> : null}
              {has(t.due) ? `Due ${dayEn(t.due)}${t.days_left === null ? "" : `, ${t.days_left} days left`}` : "No deadline"}
            </p>
            <p className="text-sm text-navy/80">{sentence(t.state)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
