"use client";

import { forwardRef } from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FalseClaims } from "@/components/desk/false-claims";
import { cn } from "@/lib/cn";
import { CHECK_LABELS, REJECT_REASON, rejectCheck, run } from "@/lib/data";
import { CHECK_COUNT, type ReplayState } from "@/lib/replay";

interface CodeChecksProps {
  r: ReplayState;
  onFool: () => void;
}

const CHECKS = run.confirm.checks;

function Passed({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex min-h-10 items-center gap-3 rounded-lg bg-white px-3 py-1 text-navy">
      <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 18 }} className="grid size-7 shrink-0 place-items-center rounded-full bg-ok text-white">
        <Check aria-hidden className="size-4" strokeWidth={3.5} />
      </motion.span>
      <span className="text-base font-bold leading-snug">{children}</span>
    </li>
  );
}

export const CodeChecks = forwardRef<HTMLElement, CodeChecksProps>(function CodeChecks({ r, onFool }, ref) {
  const allPassed = r.passed === CHECK_COUNT;
  return (
    <section ref={ref} aria-labelledby="checks-h" className="on-navy rounded-2xl bg-navy p-5 text-white desk:p-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="checks-h" className="text-3xl font-extrabold leading-tight">
            Code checks
          </h2>
          <p className="text-sm text-white/85">Plain code, not AI, checks every finding.</p>
        </div>
        <p className="fig shrink-0 text-6xl" aria-label={`${r.passed} of ${CHECK_COUNT} passed`}>
          {r.passed}
          <span className="ml-1 text-2xl font-bold">of {CHECK_COUNT}</span>
        </p>
      </div>

      {r.tryOne === "stopped" && rejectCheck ? (
        <motion.div
          initial={{ opacity: 0, x: 0 }}
          animate={{ opacity: 1, x: [0, -10, 10, -7, 7, -3, 0] }}
          transition={{ duration: 0.55 }}
          className="mt-4 rounded-lg bg-alarm p-4 text-white"
        >
          <p className="text-3xl font-extrabold leading-tight">Stopped</p>
          <p className="mt-1 text-xl font-bold leading-snug">{REJECT_REASON}</p>
          <p className="mt-2 text-sm leading-snug">
            First findings from the AI. Failed check, {rejectCheck.label.toLowerCase()}: {rejectCheck.detail}
          </p>
        </motion.div>
      ) : null}
      {r.tryOne === "closed" ? (
        <p className="mt-4 flex min-h-11 items-center rounded-lg bg-alarm px-3 py-1.5 text-sm font-bold leading-snug text-white">
          First findings stopped: the list of facts was incomplete. Sent back to the AI.
        </p>
      ) : null}

      {r.fooling ? (
        <ul className="mt-3 space-y-1.5">
          <Passed>All {CHECK_COUNT} checks passed on the second findings</Passed>
        </ul>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {CHECKS.map((c, i) =>
            i < r.passed ? (
              <Passed key={c.id}>{CHECK_LABELS[c.id]}</Passed>
            ) : (
              <li key={c.id} className={cn("flex min-h-10 items-center gap-3 rounded-lg bg-white/10 px-3 py-1", r.tryOne === "stopped" && "opacity-60")}>
                <span aria-hidden className="size-7 shrink-0 rounded-full border-2 border-white/60" />
                <span className="text-base font-semibold leading-snug">{CHECK_LABELS[c.id]}</span>
              </li>
            ),
          )}
        </ol>
      )}

      {allPassed && !r.fooling ? (
        <div className="mt-4">
          <Button variant="inverse" size="lg" className="w-full" onClick={onFool}>
            Try to fool the checks
          </Button>
          <p className="mt-1.5 text-sm text-white/85">Send three false claims and watch the checks stop them.</p>
        </div>
      ) : null}

      {r.fooling ? <FalseClaims shown={r.fooled} /> : null}
    </section>
  );
});
