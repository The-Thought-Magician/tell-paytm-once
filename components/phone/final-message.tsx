import { Bi } from "@/components/bi";
import { run } from "@/lib/data";
import { dayEn, dayHi } from "@/lib/format";

const HI_LABELS = ["बैंक को रिपोर्ट", "1930 को रिपोर्ट", "बैंक का जवाब"];

export function FinalMessage() {
  return (
    <>
      <Bi
        hi="स्टाफ ने दोनों रिपोर्ट मंज़ूर कर दीं। यह नकली है, कुछ भेजा नहीं गया।"
        en="Staff approved both reports. Simulated, nothing was sent."
      />
      <ul className="mt-3 space-y-3 border-t-2 border-navy/15 pt-3">
        {run.done.tracker.map((t, i) => (
          <li key={t.label}>
            <p className="flex flex-wrap justify-between gap-x-3 whitespace-nowrap text-base font-bold leading-[1.7]" lang="hi">
              <span>{HI_LABELS[i]}</span>
              <span className="text-right">{dayHi(t.due)} तक</span>
            </p>
            <p className="text-sm leading-snug opacity-85">
              {t.label}
              {t.ref ? `, ${t.ref}` : ""}, due {dayEn(t.due)}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
