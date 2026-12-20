"use client";

import { motion } from "motion/react";
import type { Slip } from "@/lib/slips";

interface RecordsProps {
  slips: Slip[];
  looking: boolean;
}

export function Records({ slips, looking }: RecordsProps) {
  return (
    <section aria-labelledby="records-h" className="max-wide:order-2">
      <h2 id="records-h" className="mb-3 text-xl font-semibold">
        Records the AI opened
      </h2>
      <ol className="grid grid-cols-1 gap-x-8 gap-y-5 min-[560px]:grid-cols-2 wide:grid-cols-1">
        {slips.map((s, i) => (
          <li key={`${s.key}-${i}`}>
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              <p className="text-sm text-navy/70">{s.title}</p>
              <p className="text-lg font-medium leading-snug">{s.fact}</p>
              {s.more ? <p className="text-base leading-snug text-navy/70">{s.more}</p> : null}
            </motion.div>
          </li>
        ))}
        {slips.length === 0 || looking ? <li className="text-base text-navy/60">{slips.length === 0 ? "Nothing opened yet" : "Opening the next record"}</li> : null}
      </ol>
    </section>
  );
}
