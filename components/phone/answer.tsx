import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import { run } from "@/lib/data";
import { inr } from "@/lib/format";

export function Understood() {
  const f = run.confirm.findings;
  return (
    <>
      <p lang="hi" className="text-base font-semibold leading-[1.7]">
        मैंने यह समझा:
      </p>
      <p className="fig my-1 text-5xl">{inr(f.amount_inr)}</p>
      <Bi hi={f.summary_hi} en={f.summary_en} hiClass="font-medium" />
      <Bi className="mt-3 border-t-2 border-navy/15 pt-2" hi="क्या यह सही है?" en="Is this right?" hiClass="font-bold" />
    </>
  );
}

interface ChoicesProps {
  onAnswer: (right: boolean) => void;
}

export function Choices({ onAnswer }: ChoicesProps) {
  return (
    <div className="flex flex-col gap-2 self-stretch">
      <Button size="lg" className="h-auto flex-col gap-0 py-2" onClick={() => onAnswer(true)}>
        <span lang="hi" className="text-lg leading-[1.6]">हाँ, यही हुआ</span>
        <span lang="en" className="text-sm font-medium leading-snug">Yes, this is right</span>
      </Button>
      <Button variant="outline" size="lg" className="h-auto flex-col gap-0 bg-white py-2" onClick={() => onAnswer(false)}>
        <span lang="hi" className="text-lg leading-[1.6]">कुछ गलत है</span>
        <span lang="en" className="text-sm font-medium leading-snug">Something is wrong</span>
      </Button>
    </div>
  );
}
