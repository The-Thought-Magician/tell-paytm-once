import { Bi } from "@/components/bi";
import type { Run, TrackerRow } from "@/lib/engine/types";
import { dayEn, dayHi, has } from "@/lib/format";

function hiLabel(label: string): string {
  if (/1930/.test(label)) return "1930 ko report";
  if (/^Report to/.test(label)) return "Bank ko report";
  if (/^Bank answer/.test(label)) return "Bank ka jawab";
  if (/^Refund/.test(label)) return "Shop se refund ka request";
  return "";
}

function Row({ t }: { t: TrackerRow }) {
  const hi = hiLabel(t.label);
  return (
    <li>
      {hi ? (
        <p className="flex flex-wrap justify-between gap-x-3 text-base font-bold leading-[1.7]" lang="hi-Latn">
          <span>{hi}</span>
          {has(t.due) ? <span className="text-right">{dayHi(t.due)} tak</span> : null}
        </p>
      ) : null}
      <p className="text-sm leading-snug opacity-85">
        {t.label}
        {has(t.ref) ? `, ${t.ref}` : ""}
        {has(t.due) ? `, due ${dayEn(t.due)}` : ""}
      </p>
    </li>
  );
}

const WORDS: Record<string, { hi: string; en: string }> = {
  fraud_report: { hi: "Staff ne dono reports approve kar di hain.", en: "Staff approved both reports." },
  merchant_refund: { hi: "Staff ne refund request approve kar diya.", en: "Staff approved the refund request." },
  staff_review: { hi: "Staff ne aapka case padhkar close kar diya.", en: "Staff read your case and closed it." },
};

export function FinalMessage({ run }: { run: Run }) {
  const w = WORDS[run.route?.route ?? "staff_review"];
  return (
    <>
      <Bi hi={`${w.hi} Yeh simulation hai, kuch bheja nahi gaya.`} en={`${w.en} Simulated, nothing was sent.`} />
      {run.tracker.length > 0 ? (
        <ul className="mt-3 space-y-3 border-t-2 border-navy/15 pt-3">
          {run.tracker.map((t) => (
            <Row key={t.label} t={t} />
          ))}
        </ul>
      ) : null}
    </>
  );
}
