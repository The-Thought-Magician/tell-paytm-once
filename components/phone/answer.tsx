import { Bi, Dual } from "@/components/bi";
import { Button } from "@/components/ui/button";
import type { Findings } from "@/lib/engine/types";
import { inr } from "@/lib/format";

export function Understood({ f }: { f: Findings | null }) {
  return (
    <>
      <Bi hi="Maine yeh samjha:" en="This is what I understood:" hiClass="text-navy/70" />
      {f && typeof f.amount_inr === "number" ? <p className="fig my-2 text-5xl leading-none">{inr(f.amount_inr)}</p> : null}
      {f ? <Bi hi={f.summary_hi} en={f.summary_en} hiClass="leading-[1.7]" enClass="leading-relaxed" /> : null}
      <Bi className="mt-3" hi="Kya yeh sahi hai?" en="Is this right?" hiClass="font-medium" />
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
        <Dual hi="Haan, yahi hua" en="Yes, this is right" />
      </Button>
      <Button variant="outline" size="lg" disabled={busy} className="h-auto flex-col gap-0 bg-white py-2" onClick={() => onAnswer(false)}>
        <Dual hi="Kuch galat hai" en="Something is wrong" />
      </Button>
    </div>
  );
}
