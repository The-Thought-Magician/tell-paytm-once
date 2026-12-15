"use client";

import { useEffect, useRef } from "react";
import { CaseHeading } from "@/components/desk/case-heading";
import { CodeChecks } from "@/components/desk/code-checks";
import { Records } from "@/components/desk/records";
import { StaffPanel } from "@/components/desk/staff-panel";
import type { ReplayState } from "@/lib/replay";

interface DeskProps {
  r: ReplayState;
  onFool: () => void;
  onReview: (approve: boolean) => void;
  visible: boolean;
}

export function Desk({ r, onFool, onReview, visible }: DeskProps) {
  const checks = useRef<HTMLElement>(null);
  const staff = useRef<HTMLElement>(null);
  const timeline = useRef<HTMLElement>(null);
  const showStaff = r.stage === "staff" || r.stage === "done" || r.stage === "rejected";

  useEffect(() => {
    if (r.tryOne === "stopped") checks.current?.scrollIntoView({ block: "nearest" });
  }, [r.tryOne, visible]);

  useEffect(() => {
    if (r.fooled > 0) checks.current?.scrollIntoView({ block: "end" });
  }, [r.fooled]);

  useEffect(() => {
    if (r.stage === "staff") staff.current?.scrollIntoView({ block: "start" });
    if (r.stage === "done") timeline.current?.scrollIntoView({ block: "end" });
  }, [r.stage, visible]);

  return (
    <div className="smooth h-full overflow-y-auto px-4 py-5 desk:px-8 desk:py-6">
      <div className="mx-auto flex max-w-[1000px] flex-col gap-6">
        <CaseHeading r={r} />
        <div className="grid gap-6 wide:grid-cols-[250px_minmax(0,1fr)] wide:items-start wide:gap-8">
          <Records count={r.slips} />
          <CodeChecks ref={checks} r={r} onFool={onFool} />
        </div>
        {showStaff ? <StaffPanel ref={staff} stage={r.stage} onReview={onReview} timelineRef={timeline} /> : null}
      </div>
    </div>
  );
}
