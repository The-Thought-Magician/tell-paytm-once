"use client";

import { forwardRef } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReportView } from "@/components/desk/report-view";
import { Timeline } from "@/components/desk/timeline";
import { run } from "@/lib/data";
import { clock, dayEn } from "@/lib/format";
import type { Stage } from "@/lib/replay";

interface StaffPanelProps {
  stage: Stage;
  onReview: (approve: boolean) => void;
  timelineRef: React.Ref<HTMLElement>;
}

const REVIEW = run.done.approvals[0];
const { route, compensation, reports } = run.staff;
const PANE = "max-h-[260px] overflow-y-auto border-2 border-t-0 border-navy p-4";

export const StaffPanel = forwardRef<HTMLElement, StaffPanelProps>(function StaffPanel({ stage, onReview, timelineRef }, ref) {
  return (
    <section ref={ref} aria-labelledby="staff-h" className="border-t-4 border-navy pt-6">
      <h2 id="staff-h" className="text-2xl font-extrabold leading-snug">
        {route.label}
      </h2>
      <p className="mt-1 text-base">{route.wording}</p>
      <p className="mt-3 rounded-lg bg-tint p-4 text-2xl font-extrabold leading-snug">{compensation.wording}</p>

      <Tabs defaultValue="bank" className="mt-5">
        <TabsList>
          <TabsTrigger value="bank">Report to the bank</TabsTrigger>
          <TabsTrigger value="cyber">Report to 1930</TabsTrigger>
        </TabsList>
        <TabsContent value="bank" className={PANE}>
          <ReportView text={reports.bank} />
        </TabsContent>
        <TabsContent value="cyber" className={PANE}>
          <ReportView text={reports.cyber} />
        </TabsContent>
      </Tabs>

      {stage === "staff" ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="mr-auto text-base">
            Reviewer: <span className="font-bold">{REVIEW.reviewer}</span>
          </p>
          <Button onClick={() => onReview(true)}>Approve</Button>
          <Button variant="outline" onClick={() => onReview(false)}>
            Reject
          </Button>
        </div>
      ) : null}
      {stage === "done" ? (
        <>
          <p className="mt-4 flex items-center gap-2 text-lg font-extrabold">
            <Check aria-hidden className="size-6" strokeWidth={3.5} />
            Approved by {REVIEW.reviewer}, {dayEn(REVIEW.at)}, {clock(REVIEW.at)} IST
          </p>
          <Timeline ref={timelineRef} />
        </>
      ) : null}
      {stage === "rejected" ? <p className="mt-4 text-lg font-extrabold">Rejected by {REVIEW.reviewer}. Nothing is sent.</p> : null}
    </section>
  );
});
