import type { Run } from "@/lib/engine/types";
import { dayEn, has, sentence } from "@/lib/format";

export function Timeline({ run }: { run: Run }) {
  return (
    <section aria-labelledby="timeline-h" className="mt-8">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 id="timeline-h" className="text-xl font-semibold">
          References and deadlines
        </h3>
        <p className="text-sm text-navy/70">Simulated, not sent</p>
      </div>
      <ol className="ml-2 border-l-2 border-navy/20">
        {run.tracker.map((t) => (
          <li key={t.label} className="relative pb-5 pl-6 last:pb-0">
            <span aria-hidden className="absolute -left-[7px] top-2 size-3 rounded-full bg-sky" />
            <p className="text-lg font-medium leading-snug">{t.label}</p>
            <p className="text-base">
              {has(t.ref) ? <span className="font-medium">{t.ref}. </span> : null}
              {has(t.due) ? `Due ${dayEn(t.due)}${t.days_left === null ? "" : `, ${t.days_left} days left`}` : "No deadline"}
            </p>
            <p className="text-sm text-navy/70">{sentence(t.state)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
