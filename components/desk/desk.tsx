"use client";

import { useEffect, useRef } from "react";
import { CaseHeading } from "@/components/desk/case-heading";
import { CodeChecks } from "@/components/desk/code-checks";
import { FalseClaims } from "@/components/desk/false-claims";
import { Fingerprint } from "@/components/desk/fingerprint";
import { Records } from "@/components/desk/records";
import { StaffPanel } from "@/components/desk/staff-panel";
import { cleared, rowIds } from "@/lib/desk";
import { phaseOf, type Actions, type Session } from "@/lib/session";
import { has } from "@/lib/format";
import { slipsOf } from "@/lib/slips";

interface DeskProps {
  s: Session;
  act: Actions;
  visible: boolean;
}

export function Desk({ s, act, visible }: DeskProps) {
  const phase = phaseOf(s);
  const scroller = useRef<HTMLDivElement>(null);
  const staff = useRef<HTMLDivElement>(null);
  const status = s.run?.status;
  const scrolled = useRef<string>("");
  const claimed = s.claims !== null;
  const run = s.run;
  const ok = cleared(run, s.settled, s.passed, s.total);
  const fooling = s.claims !== null;
  const slips = slipsOf(s.shown);
  const showStaff = s.settled && run !== null && (run.status === "staff" || run.status === "done");
  const checks = (
    <CodeChecks shown={s.shown} run={run} ids={rowIds(s.shown, run)} passed={s.passed} total={s.total} cleared={ok} fooling={fooling} busy={s.busy} onFool={act.fool} />
  );
  const records = <Records slips={slips} looking={phase === "working" && !s.shown.some((t) => t.kind === "submit" || t.kind === "reject")} />;

  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    if (claimed) box.scrollTo({ top: 0 });
  }, [claimed]);

  useEffect(() => {
    const box = scroller.current;
    const el = staff.current;
    if (status !== "staff" && status !== "done") scrolled.current = "";
    if (!box || !el || !visible || (status !== "staff" && status !== "done") || scrolled.current === status) return;
    scrolled.current = status;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12;
    box.scrollTo({ top });
  }, [status, visible]);

  return (
    <div className="flex h-full flex-col">
      <CaseHeading run={s.settled ? run : null} cleared={ok} started={s.started} />
      <div ref={scroller} className="smooth min-h-0 flex-1 overflow-y-auto px-4 pb-6 desk:px-10">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-8 pt-5">
          {fooling ? (
            <>
              {checks}
              <FalseClaims claims={s.claims ?? []} shown={s.claimsShown} />
              {records}
            </>
          ) : (
            <div className="grid gap-8 wide:grid-cols-[minmax(240px,300px)_minmax(0,1fr)] wide:items-start wide:gap-16">
              {records}
              {checks}
            </div>
          )}
          {showStaff && run ? (
            <div ref={staff}>
              <StaffPanel run={run} note={s.note} busy={s.busy} onReview={act.review} />
            </div>
          ) : null}
          {s.settled && run && has(run.case_hash) ? <Fingerprint hash={run.case_hash} /> : null}
        </div>
      </div>
    </div>
  );
}
