"use client";

import { motion } from "motion/react";
import { run } from "@/lib/data";
import { inr } from "@/lib/format";
import { CHECK_COUNT, type ReplayState } from "@/lib/replay";

const f = run.confirm.findings;
const BELIEF = f.summary_en
  .split(". ")[0]
  .replace(/^You made a payment of [^ ]+ to/, "Meena Devi paid")
  .concat(".");

export function CaseHeading({ r }: { r: ReplayState }) {
  if (r.passed < CHECK_COUNT) {
    return (
      <h1 className="flex min-h-[88px] items-center text-xl font-extrabold leading-snug">
        {r.stage === "idle"
          ? "Waiting for Meena to send her voice note and screenshot."
          : "The AI is working. What it believes appears here once the checks pass."}
      </h1>
    );
  }
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="flex min-h-[88px] flex-wrap items-center gap-x-6 gap-y-2">
      <p className="fig text-[76px] desk:text-[88px]">{inr(f.amount_inr)}</p>
      <div className="min-w-[240px] flex-1">
        <h1 className="max-w-[34ch] text-xl font-extrabold leading-snug">{BELIEF}</h1>
        <p className="mt-1 text-sm text-navy/80">{run.confirm.category_plain.en}</p>
      </div>
    </motion.div>
  );
}
