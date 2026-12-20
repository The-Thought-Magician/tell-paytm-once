"use client";

import { motion } from "motion/react";
import { X } from "lucide-react";
import type { FalseClaim } from "@/lib/engine/types";
import { plainFailure } from "@/lib/plain";

export function FalseClaims({ claims, shown }: { claims: FalseClaim[]; shown: number }) {
  return (
    <section aria-labelledby="claims-h">
      <h2 id="claims-h" className="mb-3 text-xl font-semibold">
        {claims.length} false claims
      </h2>
      <ol className="grid gap-6 min-[700px]:grid-cols-3">
        {claims.slice(0, shown).map((t) => (
          <motion.li
            key={t.title}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            className="text-navy"
          >
            <p className="flex items-center gap-2 text-base font-semibold text-alarm">
              <X aria-hidden className="size-5" strokeWidth={3.5} />
              Stopped
            </p>
            <div className="mt-1 border-l-2 border-alarm pl-3">
              <p className="text-base font-medium leading-snug">{t.title}</p>
              <p className="text-sm leading-snug text-navy/70">{t.changed}</p>
              <ul className="mt-2 space-y-1">
                {t.checks
                  .filter((c) => !c.ok)
                  .map((c) => (
                    <li key={c.id} className="text-sm font-medium leading-snug text-alarm">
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
