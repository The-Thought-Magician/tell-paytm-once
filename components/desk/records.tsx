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
      <h2 id="records-h" className="mb-2 text-xl font-extrabold">
        Records the AI opened
      </h2>
      <ol className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2 wide:grid-cols-1">
        {slips.map((s, i) => (
          <li key={`${s.key}-${i}`}>
            <motion.div
              initial={{ opacity: 0, y: -16, rotate: -2 }}
              animate={{ opacity: 1, y: 0, rotate: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              className="rounded-lg border-t-4 border-navy bg-tint px-3 pb-2 pt-1.5"
            >
              <p className="text-sm font-bold">{s.title}</p>
              <p className="my-0.5 text-lg font-extrabold leading-tight">{s.fact}</p>
              {s.more ? <p className="text-sm leading-snug text-navy/80">{s.more}</p> : null}
            </motion.div>
          </li>
        ))}
        {slips.length === 0 || looking ? (
          <li className="grid min-h-[64px] place-items-center rounded-lg border-2 border-dashed border-navy/25 text-sm text-navy/70">
            {slips.length === 0 ? "Nothing opened yet" : "Opening the next record"}
          </li>
        ) : null}
      </ol>
    </section>
  );
}
