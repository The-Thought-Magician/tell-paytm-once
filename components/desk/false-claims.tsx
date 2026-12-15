"use client";

import { motion } from "motion/react";
import { X } from "lucide-react";
import { CHECK_LABELS, run } from "@/lib/data";

export function FalseClaims({ shown }: { shown: number }) {
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-lg font-extrabold">Three false claims</h3>
      <ol className="space-y-2">
        {run.tests.tests.slice(0, shown).map((t) => (
          <motion.li
            key={t.title}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            className="overflow-hidden rounded-lg bg-white text-navy"
          >
            <p className="flex items-center gap-2 bg-alarm px-3 py-1.5 text-lg font-extrabold text-white">
              <X aria-hidden className="size-5" strokeWidth={3.5} />
              Stopped
            </p>
            <div className="px-3 py-2">
              <p className="text-base font-extrabold leading-snug">{t.title}</p>
              <p className="text-sm leading-snug">{t.changed}</p>
              {t.checks
                .filter((c) => !c.ok)
                .map((c) => (
                  <p key={c.id} className="mt-1 text-sm leading-snug">
                    <span className="font-bold">Failed: {CHECK_LABELS[c.id]}.</span> {c.detail}
                  </p>
                ))}
            </div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
