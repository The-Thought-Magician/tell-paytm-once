"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Check, ChevronDown, X } from "lucide-react";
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

const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth"];

function Tick() {
  return (
    <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-ok text-white">
      <Check className="size-3.5" strokeWidth={3.5} />
    </span>
  );
}

function failedOf(item: TraceItem): CheckResult[] {
  return checksOf(item).filter((c) => !c.ok);
}

function Rejected({ n, reasons, fresh }: { n: number; reasons: string[]; fresh: boolean }) {
  return (
    <motion.div
      role={fresh ? "alert" : undefined}
      initial={fresh ? { opacity: 0 } : false}
      animate={fresh ? { opacity: 1, x: [0, -10, 10, -7, 7, -3, 0] } : undefined}
      transition={{ duration: 0.55 }}
      className="rounded-xl bg-alarm px-5 py-4 text-white"
    >
      <p className="text-xl font-semibold leading-snug">
        {ORDINAL[n] ?? `Answer ${n + 1}`} answer rejected: {reasons[0]}
      </p>
      {reasons.slice(1).map((r) => (
        <p key={r} className="mt-1 text-base leading-snug text-white/90">
          {r}
        </p>
      ))}
    </motion.div>
  );
}

export function CodeChecks({ shown, run, ids, passed, total, cleared, fooling, busy, onFool }: CodeChecksProps) {
  const [open, setOpen] = useState(false);
  const rejects = shown.filter((t) => t.kind === "reject");
  const latest = shown.at(-1);
  const accepted = shown.some((t) => t.kind === "accept");
  const stoppedNow = !accepted && latest?.kind === "reject" ? failedOf(latest) : [];
  const failIds = new Set(stoppedNow.map((c) => c.id));
  const done = Math.min(passed, total);
  const folded = cleared && !fooling;

  const rows = (
    <ol id="check-rows" className="space-y-2">
      {ids.map((id, i) => {
        const ok = i < done;
        const bad = failIds.has(id);
        return (
          <li key={id} className={cn("flex items-center gap-3 text-base leading-snug", !ok && !bad && stoppedNow.length > 0 && "opacity-50")}>
            {ok ? (
              <Tick />
            ) : bad ? (
              <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-alarm text-white">
                <X className="size-3.5" strokeWidth={3.5} />
              </span>
            ) : (
              <span aria-hidden className="size-5 shrink-0 rounded-full border-2 border-navy/30" />
            )}
            <span className={bad ? "font-medium text-alarm" : ""}>
              {checkLabel({ id, ok, label: id, detail: "" })}
              {bad ? <span className="sr-only">, failed</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );

  return (
    <section aria-labelledby="checks-h" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="checks-h" className="text-xl font-semibold leading-tight">
            Code checks
          </h2>
          <p className="mt-1 text-sm text-navy/70">Plain code, not AI, checks every finding.</p>
        </div>
        <p className="fig shrink-0 text-5xl" aria-label={`${done} of ${total} passed`}>
          {done}
          <span className="ml-1.5 text-xl font-semibold">of {total}</span>
        </p>
      </div>

      {rejects.map((r, i) => (
        <Rejected key={r.n} n={i} reasons={failedOf(r).map(plainFailure).length > 0 ? failedOf(r).map(plainFailure) : [r.text]} fresh={r === latest && !accepted} />
      ))}
      {run?.status === "failed" ? (
        <p role="alert" className="rounded-xl bg-alarm px-5 py-4 text-lg font-medium leading-snug text-white">
          The run stopped: {run.error ?? "it did not finish."}
        </p>
      ) : null}

      {fooling ? (
        <p className="flex items-center gap-3 text-base font-medium text-ok">
          <Tick />
          All {total} checks passed on the findings Meena sees
        </p>
      ) : folded ? (
        <div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="check-rows"
            onClick={() => setOpen((o) => !o)}
            className="flex min-h-11 cursor-pointer items-center gap-3 text-left text-lg font-medium text-ok"
          >
            <Tick />
            All {total} checks passed
            <ChevronDown aria-hidden className={cn("size-5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </button>
          {open ? <div className="mt-2">{rows}</div> : null}
        </div>
      ) : (
        rows
      )}

      {cleared && !fooling ? (
        <div className="pt-1">
          <Button variant="outline" disabled={busy} onClick={onFool}>
            Try to fool the checks
          </Button>
          <p className="mt-2 text-sm text-navy/70">Send three false claims and watch the checks stop them.</p>
        </div>
      ) : null}
    </section>
  );
}
