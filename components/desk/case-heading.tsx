"use client";

import { inr } from "@/lib/format";
import { belief } from "@/lib/desk";
import type { Run } from "@/lib/engine/types";

interface CaseHeadingProps {
  run: Run | null;
  cleared: boolean;
  started: boolean;
}

export function CaseHeading({ run, cleared, started }: CaseHeadingProps) {
  const f = run?.findings;
  return (
    <div className="shrink-0 px-4 pb-1 pt-4 desk:px-10 desk:pt-6">
      <div className="mx-auto flex min-h-[56px] max-w-[1180px] items-center gap-x-5">
        {cleared && f ? (
          <>
            {typeof f.amount_inr === "number" ? <p className="fig shrink-0 text-[40px] desk:text-5xl">{inr(f.amount_inr)}</p> : null}
            <div className="min-w-0">
              <h1 className="text-lg font-semibold leading-snug desk:text-xl">{belief(f.summary_en)}</h1>
              {run.category_plain.en ? <p className="text-base leading-snug text-navy/70 max-[430px]:hidden">{run.category_plain.en}</p> : null}
            </div>
          </>
        ) : (
          <h1 className="text-lg font-medium leading-snug text-navy/80 desk:text-xl">
            {started ? "The AI is working. What it believes appears here once the checks pass." : "Waiting for Meena to send her voice note and screenshot."}
          </h1>
        )}
      </div>
    </div>
  );
}
