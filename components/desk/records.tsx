"use client";

import { motion } from "motion/react";
import { buildSlips } from "@/lib/data";

const SLIPS = buildSlips();

export function Records({ count }: { count: number }) {
  return (
    <section aria-labelledby="records-h" className="max-wide:order-2">
      <h2 id="records-h" className="mb-3 text-xl font-extrabold">
        Records the AI opened
      </h2>
      <ol className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2 wide:grid-cols-1">
        {SLIPS.map((s, i) => (
          <li key={s.id}>
            {i < count ? (
              <motion.div
                initial={{ opacity: 0, y: -16, rotate: -2 }}
                animate={{ opacity: 1, y: 0, rotate: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 20 }}
                className="rounded-lg border-t-4 border-navy bg-tint px-3 pb-3 pt-2"
              >
                <p className="text-sm font-bold">{s.title}</p>
                <p className="my-0.5 text-xl font-extrabold leading-tight">{s.fact}</p>
                <p className="text-sm leading-snug text-navy/80">{s.more}</p>
              </motion.div>
            ) : (
              <div className="grid min-h-[92px] place-items-center rounded-lg border-2 border-dashed border-navy/25 text-sm text-navy/70">Not opened yet</div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
