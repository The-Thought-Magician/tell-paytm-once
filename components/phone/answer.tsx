import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import type { Findings } from "@/lib/engine/types";
import { inr } from "@/lib/format";

export function Understood({ f }: { f: Findings | null }) {
  return (
    <>
      <p lang="hi" className="text-base font-semibold leading-[1.7]">
        मैंने यह समझा:
      </p>
      {f && typeof f.amount_inr === "number" ? <p className="fig my-1 text-5xl">{inr(f.amount_inr)}</p> : null}
      {f ? <Bi hi={f.summary_hi} en={f.summary_en} hiClass="font-medium" /> : null}
      <Bi className="mt-3 border-t-2 border-navy/15 pt-2" hi="क्या यह सही है?" en="Is this right?" hiClass="font-bold" />
    </>
  );
}

interface ChoicesProps {
  busy: boolean;
  onAnswer: (right: boolean) => void;
}

export function Choices({ busy, onAnswer }: ChoicesProps) {
  return (
    <div className="flex flex-col gap-2 self-stretch">
      <Button size="lg" disabled={busy} className="h-auto flex-col gap-0 py-2" onClick={() => onAnswer(true)}>
        <span lang="hi" className="text-lg leading-[1.6]">हाँ, यही हुआ</span>
        <span lang="en" className="text-sm font-medium leading-snug">Yes, this is right</span>
      </Button>
      <Button variant="outline" size="lg" disabled={busy} className="h-auto flex-col gap-0 bg-white py-2" onClick={() => onAnswer(false)}>
        <span lang="hi" className="text-lg leading-[1.6]">कुछ गलत है</span>
        <span lang="en" className="text-sm font-medium leading-snug">Something is wrong</span>
      </Button>
    </div>
  );
}
