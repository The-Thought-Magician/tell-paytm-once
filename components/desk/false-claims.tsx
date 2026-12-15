"use client";

import { motion } from "motion/react";
import { X } from "lucide-react";
import type { FalseClaim } from "@/lib/engine/types";
import { plainFailure } from "@/lib/plain";

export function FalseClaims({ claims, shown }: { claims: FalseClaim[]; shown: number }) {
  return (
    <section aria-labelledby="claims-h">
      <h2 id="claims-h" className="mb-2 text-lg font-extrabold">
        {claims.length} false claims
      </h2>
      <ol className="grid gap-2 min-[700px]:grid-cols-3">
        {claims.slice(0, shown).map((t) => (
          <motion.li
            key={t.title}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            className="overflow-hidden rounded-lg border-2 border-alarm bg-white text-navy"
          >
            <p className="flex items-center gap-2 bg-alarm px-3 py-1 text-base font-extrabold text-white">
              <X aria-hidden className="size-5" strokeWidth={3.5} />
              Stopped
            </p>
            <div className="px-3 py-2">
              <p className="text-base font-extrabold leading-snug">{t.title}</p>
              <p className="text-sm leading-snug text-navy/80">{t.changed}</p>
              <ul className="mt-1.5 space-y-1">
                {t.checks
                  .filter((c) => !c.ok)
                  .map((c) => (
                    <li key={c.id} className="text-sm font-bold leading-snug">
                      {plainFailure(c)}
                    </li>
                  ))}
              </ul>
            </div>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}
