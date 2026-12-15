import { Bi } from "@/components/bi";
import type { Run, TrackerRow } from "@/lib/engine/types";
import { dayEn, dayHi, has } from "@/lib/format";

function hiLabel(label: string): string {
  if (/1930/.test(label)) return "1930 को रिपोर्ट";
  if (/^Report to/.test(label)) return "बैंक को रिपोर्ट";
  if (/^Bank answer/.test(label)) return "बैंक का जवाब";
  if (/^Refund/.test(label)) return "दुकान से रिफ़ंड का अनुरोध";
  return "";
}

function Row({ t }: { t: TrackerRow }) {
  const hi = hiLabel(t.label);
  return (
    <li>
      {hi ? (
        <p className="flex flex-wrap justify-between gap-x-3 text-base font-bold leading-[1.7]" lang="hi">
          <span>{hi}</span>
          {has(t.due) ? <span className="text-right">{dayHi(t.due)} तक</span> : null}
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
  fraud_report: { hi: "स्टाफ ने दोनों रिपोर्ट मंज़ूर कर दीं।", en: "Staff approved both reports." },
  merchant_refund: { hi: "स्टाफ ने रिफ़ंड का अनुरोध मंज़ूर कर दिया।", en: "Staff approved the refund request." },
  staff_review: { hi: "स्टाफ ने आपका मामला पढ़कर बंद कर दिया।", en: "Staff read your case and closed it." },
};

export function FinalMessage({ run }: { run: Run }) {
  const w = WORDS[run.route?.route ?? "staff_review"];
  return (
    <>
      <Bi hi={`${w.hi} यह नकली है, कुछ भेजा नहीं गया।`} en={`${w.en} Simulated, nothing was sent.`} />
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
