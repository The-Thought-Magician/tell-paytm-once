"use client";

import { useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import { RotateCcw, SkipForward } from "lucide-react";
import { About } from "@/components/about";
import { Button } from "@/components/ui/button";
import { Desk } from "@/components/desk/desk";
import { Phone } from "@/components/phone/phone";
import { ViewSwitch, type Side } from "@/components/view-switch";
import { checksOf } from "@/lib/desk";
import { dayEn } from "@/lib/format";
import { plainFailure } from "@/lib/plain";
import { phaseOf, useSession, type Phase, type Session } from "@/lib/session";

const SAYS: Partial<Record<Phase, string>> = {
  ask: "The AI has a question for Meena.",
  confirm: "All checks passed. Meena is asked to confirm.",
  staff: "Meena answered. The case is ready for staff review.",
  failed: "The run stopped before it finished.",
  error: "Something went wrong. Try again.",
};

function announce(s: Session, phase: Phase): string {
  if (s.run?.status === "done") {
    return s.run.approvals.at(-1)?.ok === false ? "The reviewer rejected it. Nothing was sent." : "Approved. References and deadlines are shown. Simulated, not sent.";
  }
  const said = SAYS[phase];
  if (said) return said;
  if (s.wait) return `Gemini is busy. Trying again in ${s.wait.seconds} seconds.`;
  if (s.claimsShown > 0 && s.claims) return `A false claim was stopped: ${s.claims[s.claimsShown - 1].title}.`;
  const last = s.shown.at(-1);
  if (!last) return "";
  if (last.kind === "reject") return `${s.shown.filter((x) => x.kind === "reject").length > 1 ? "Another" : "First"} answer rejected: ${checksOf(last).filter((c) => !c.ok).map(plainFailure).join(" ")}`;
  if (last.kind === "accept") return `${s.passed} of ${s.total} checks passed.`;
  return last.kind === "fetch" ? `Record opened: ${last.text}.` : "";
}

export function App() {
  const [s, act] = useSession();
  const [view, setView] = useState<Side>("phone");
  const [dot, setDot] = useState<Record<Side, boolean>>({ phone: false, desk: false });
  const viewRef = useRef<Side>("phone");
  const phase = phaseOf(s);

  const deskSig = `${s.shown.length}|${s.passed}|${s.claimsShown}|${s.run?.status ?? ""}`;
  useEffect(() => {
    if (phase !== "pick" && viewRef.current !== "desk") setDot((d) => ({ ...d, desk: true }));
  }, [deskSig, phase]);

  useEffect(() => {
    const news = phase === "ask" || phase === "confirm" || phase === "done" || phase === "failed" || phase === "error";
    if (news && viewRef.current !== "phone") setDot((d) => ({ ...d, phone: true }));
    if (phase === "pick") setDot({ phone: false, desk: false });
  }, [phase]);

  const pick = (side: Side): void => {
    viewRef.current = side;
    setView(side);
    setDot((d) => ({ ...d, [side]: false }));
  };

  const date = s.config ? dayEn(s.config.now) : "";
  const live = s.run ? s.run.mode === "live" : s.choice === "own" || s.mode === "live";
  const modeText = live ? "Live Gemini run" : "Replay of a recorded Gemini run";
  const skipOff = !(phase === "pick" ? s.config !== null && s.choice !== "own" : phase === "working");
  const small = "size-11 px-0 min-[430px]:w-auto min-[430px]:px-3 desk:px-2.5 desk:text-sm whitespace-nowrap";

  return (
    <MotionConfig reducedMotion="user">
      <div className="shell">
        <header className="area-brand flex h-12 items-center justify-between gap-2 bg-sky px-4 desk:h-14 desk:px-5">
          <p className="whitespace-nowrap text-lg font-extrabold">Tell Paytm once</p>
          <div className="flex gap-1.5">
            <About date={date} mode={modeText} />
            <Button variant="outline" onClick={act.restart} disabled={phase === "pick"} aria-label="Restart" className={small}>
              <RotateCcw aria-hidden className="size-5" />
              <span className="max-[429px]:sr-only">Restart</span>
            </Button>
            <Button variant="outline" onClick={act.skip} disabled={skipOff} aria-label="Skip to result" className={small}>
              <SkipForward aria-hidden className="size-5" />
              <span className="max-[429px]:sr-only">Skip to result</span>
            </Button>
          </div>
        </header>

        <div className="area-notice flex flex-col justify-center bg-tint px-4 py-1.5 text-[13px] leading-snug desk:min-h-14 desk:px-8 desk:py-1.5 desk:text-sm">
          <p className="whitespace-nowrap font-bold">
            Hackathon prototype, not a Paytm product<span className="max-desk:hidden">. Made-up data, nothing is sent.</span>
          </p>
          <p className="flex flex-wrap gap-x-6 text-navy/80 max-desk:hidden">
            {date ? <span>Simulated date {date}</span> : null}
            <span>{modeText}</span>
          </p>
        </div>

        <section aria-label="Meena's phone" className={view === "phone" ? "area-phone min-h-0" : "area-phone min-h-0 max-desk:hidden"}>
          <Phone s={s} act={act} visible={view === "phone"} />
        </section>

        <section aria-label="Staff desk" className={view === "desk" ? "area-desk min-h-0" : "area-desk min-h-0 max-desk:hidden"}>
          <Desk s={s} act={act} visible={view === "desk"} />
        </section>

        <ViewSwitch view={view} dot={dot} onPick={pick} />
        <p role="status" aria-live="polite" className="sr-only">
          {announce(s, phase)}
        </p>
      </div>
    </MotionConfig>
  );
}
