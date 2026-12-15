"use client";

import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { RotateCcw, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Desk } from "@/components/desk/desk";
import { Phone } from "@/components/phone/phone";
import { ViewSwitch, type Side } from "@/components/view-switch";
import { buildSlips, CHECK_LABELS, run } from "@/lib/data";
import { dayEn } from "@/lib/format";
import { useReplay, type ReplayState } from "@/lib/replay";

const SLIPS = buildSlips();
const CHECK_IDS = run.confirm.checks.map((c) => c.id);
const SIM_DATE = dayEn(run.done.approvals[0].at);

function announce(r: ReplayState): string {
  if (r.fooled > 0) return `A false claim was stopped: ${run.tests.tests[r.fooled - 1].title}.`;
  if (r.stage === "done") return "Approved. References and deadlines are shown. Simulated, not sent.";
  if (r.stage === "rejected") return "The reviewer rejected the reports. Nothing is sent.";
  if (r.stage === "staff") return "Meena confirmed. Two reports are ready for staff review.";
  if (r.stage === "confirm") return "All seven checks passed. Meena is asked to confirm.";
  if (r.passed > 0) return `Check passed: ${CHECK_LABELS[CHECK_IDS[r.passed - 1]]}.`;
  if (r.tryOne === "stopped") return "The first findings were stopped. The list of facts was incomplete. Sent back to the AI.";
  if (r.slips > 0) return `Record opened: ${SLIPS[r.slips - 1].title}.`;
  return "";
}

export function App() {
  const [r, act] = useReplay();
  const [view, setView] = useState<Side>("phone");
  const [dot, setDot] = useState<Record<Side, boolean>>({ phone: false, desk: false });
  const viewRef = useRef<Side>("phone");

  const deskSig = `${r.slips}|${r.tryOne}|${r.passed}|${r.fooled}|${r.stage === "staff" || r.stage === "done"}`;

  useEffect(() => {
    if (r.stage !== "idle" && viewRef.current !== "desk") setDot((d) => ({ ...d, desk: true }));
  }, [deskSig, r.stage]);

  useEffect(() => {
    const phoneNews = r.stage === "confirm" || r.stage === "done" || r.stage === "rejected";
    if (phoneNews && viewRef.current !== "phone") setDot((d) => ({ ...d, phone: true }));
  }, [r.stage]);

  useEffect(() => {
    if (r.stage === "idle") setDot({ phone: false, desk: false });
  }, [r.stage]);

  const pick = (side: Side): void => {
    viewRef.current = side;
    setView(side);
    setDot((d) => ({ ...d, [side]: false }));
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <header className="area-brand flex h-14 items-center justify-between gap-2 bg-sky px-4 desk:px-5">
          <p className="whitespace-nowrap text-lg font-extrabold">Tell Paytm once</p>
          <div className="flex gap-1.5">
            <Button variant="outline" onClick={act.restart} disabled={r.stage === "idle"} aria-label="Restart" className="size-11 px-0 min-[430px]:w-auto min-[430px]:px-3 desk:px-2.5 desk:text-sm whitespace-nowrap">
              <RotateCcw aria-hidden className="size-5" />
              <span className="max-[429px]:sr-only">Restart</span>
            </Button>
            <Button variant="outline" onClick={act.skip} disabled={r.stage === "done"} aria-label="Skip to result" className="size-11 px-0 min-[430px]:w-auto min-[430px]:px-3 desk:px-2.5 desk:text-sm whitespace-nowrap">
              <SkipForward aria-hidden className="size-5" />
              <span className="max-[429px]:sr-only">Skip to result</span>
            </Button>
          </div>
        </header>

        <div className="area-notice flex min-h-14 flex-col justify-center bg-tint px-4 py-1.5 text-sm leading-snug desk:px-8">
          <p className="font-bold">Hackathon prototype, not a Paytm product. Made-up data, nothing is sent.</p>
          <p className="flex flex-wrap gap-x-6 text-navy/80">
            <span>Simulated date {SIM_DATE}</span>
            <span>Replay of a recorded Gemini run</span>
          </p>
        </div>

        <section aria-label="Meena's phone" className={view === "phone" ? "area-phone min-h-0" : "area-phone min-h-0 max-desk:hidden"}>
          <Phone r={r} onStart={act.start} onAnswer={act.answer} visible={view === "phone"} />
        </section>

        <section aria-label="Staff desk" className={view === "desk" ? "area-desk min-h-0" : "area-desk min-h-0 max-desk:hidden"}>
          <Desk r={r} onFool={act.fool} onReview={act.review} visible={view === "desk"} />
        </section>

        <ViewSwitch view={view} dot={dot} onPick={pick} />
        <p role="status" aria-live="polite" className="sr-only">
          {announce(r)}
        </p>
      </div>
    </MotionConfig>
  );
}
