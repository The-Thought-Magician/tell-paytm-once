"use client";

import { motion } from "motion/react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { checksOf } from "@/lib/desk";
import type { Check as CheckResult, Run, TraceItem } from "@/lib/engine/types";
import { checkLabel, plainFailure } from "@/lib/plain";

interface CodeChecksProps {
  shown: TraceItem[];
  run: Run | null;
  ids: string[];
  passed: number;
  total: number;
  cleared: boolean;
  fooling: boolean;
  busy: boolean;
  onFool: () => void;
}

function Passed({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex min-h-9 items-center gap-3 rounded-lg bg-white px-3 py-0.5 text-navy">
      <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 18 }} className="grid size-6 shrink-0 place-items-center rounded-full bg-ok text-white">
        <Check aria-hidden className="size-4" strokeWidth={3.5} />
      </motion.span>
      <span className="text-base font-bold leading-snug">{children}</span>
    </li>
  );
}

function failedOf(item: TraceItem): CheckResult[] {
  return checksOf(item).filter((c) => !c.ok);
}

function Stopped({ failed }: { failed: CheckResult[] }) {
  return (
    <motion.div role="alert" initial={{ opacity: 0, x: 0 }} animate={{ opacity: 1, x: [0, -10, 10, -7, 7, -3, 0] }} transition={{ duration: 0.55 }} className="mt-3 rounded-lg bg-alarm px-4 py-3 text-white">
      <p className="text-2xl font-extrabold leading-tight">Stopped</p>
      <ul className="mt-1 space-y-1">
        {failed.map((c) => (
          <li key={c.id} className="text-lg font-bold leading-snug">
            {plainFailure(c)}
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

export function CodeChecks({ shown, run, ids, passed, total, cleared, fooling, busy, onFool }: CodeChecksProps) {
  const rejects = shown.filter((t) => t.kind === "reject");
  const latest = shown.at(-1);
  const accepted = shown.some((t) => t.kind === "accept");
  const stoppedNow = !accepted && latest?.kind === "reject" ? failedOf(latest) : [];
  const failIds = new Set(stoppedNow.map((c) => c.id));
  const done = Math.min(passed, total);

  return (
    <section aria-labelledby="checks-h" className="on-navy rounded-2xl bg-navy px-4 pb-4 text-white desk:px-5">
      <div className="sticky top-0 z-10 -mx-4 flex items-end justify-between gap-4 rounded-t-2xl bg-navy px-4 pb-1 pt-4 desk:-mx-5 desk:px-5">
        <div>
          <h2 id="checks-h" className="text-2xl font-extrabold leading-tight desk:text-3xl">
            Code checks
          </h2>
          <p className="text-sm text-white/85">Plain code, not AI, checks every finding.</p>
        </div>
        <p className="fig shrink-0 text-5xl desk:text-6xl" aria-label={`${done} of ${total} passed`}>
          {done}
          <span className="ml-1 text-2xl font-bold">of {total}</span>
        </p>
      </div>

      {stoppedNow.length > 0 ? <Stopped failed={stoppedNow} /> : null}
      {rejects
        .filter((r) => !(r === latest && !accepted))
        .map((r, i) => (
          <p key={r.n} className="mt-3 flex min-h-9 items-center rounded-lg bg-alarm px-3 py-1 text-sm font-bold leading-snug text-white">
            Findings {i + 1} stopped: {failedOf(r).map(plainFailure)[0] ?? r.text}
          </p>
        ))}
      {run?.status === "failed" ? (
        <p role="alert" className="mt-3 rounded-lg bg-alarm px-4 py-3 text-lg font-bold leading-snug text-white">
          The run stopped: {run.error ?? "it did not finish."}
        </p>
      ) : null}

      {fooling ? (
        <ul className="mt-2">
          <Passed>All {total} checks passed on the findings Meena sees</Passed>
        </ul>
      ) : (
        <ol className="mt-2 space-y-1">
          {ids.map((id, i) =>
            i < done ? (
              <Passed key={id}>{checkLabel({ id, ok: true, label: id, detail: "" })}</Passed>
            ) : (
              <li key={id} className={cn("flex min-h-9 items-center gap-3 rounded-lg px-3 py-0.5", failIds.has(id) ? "bg-alarm" : "bg-white/10", stoppedNow.length > 0 && !failIds.has(id) && "opacity-60")}>
                {failIds.has(id) ? (
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-alarm">
                    <X aria-hidden className="size-4" strokeWidth={3.5} />
                  </span>
                ) : (
                  <span aria-hidden className="size-6 shrink-0 rounded-full border-2 border-white/60" />
                )}
                <span className="text-base font-semibold leading-snug">
                  {checkLabel({ id, ok: false, label: id, detail: "" })}
                  {failIds.has(id) ? <span className="sr-only">, failed</span> : null}
                </span>
              </li>
            ),
          )}
        </ol>
      )}

      {cleared && !fooling ? (
        <div className="mt-3">
          <Button variant="inverse" size="lg" disabled={busy} className="w-full" onClick={onFool}>
            Try to fool the checks
          </Button>
          <p className="mt-1 text-sm text-white/85">Send three false claims and watch the checks stop them.</p>
        </div>
      ) : null}
    </section>
  );
}
