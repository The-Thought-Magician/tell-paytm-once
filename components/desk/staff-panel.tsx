"use client";

import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReportView } from "@/components/desk/report-view";
import { Timeline } from "@/components/desk/timeline";
import type { Run } from "@/lib/engine/types";
import { stamp } from "@/lib/format";
import { REVIEWER } from "@/lib/session";

interface StaffPanelProps {
  run: Run;
  note: string | null;
  busy: boolean;
  onReview: (ok: boolean) => void;
}

const PANE = "max-h-[220px] overflow-y-auto border-2 border-t-0 border-navy p-4";
const TABS: { key: "bank" | "cyber" | "merchant"; label: string }[] = [
  { key: "bank", label: "Report to the bank" },
  { key: "cyber", label: "Report to 1930" },
  { key: "merchant", label: "Refund request to the shop" },
];

export function StaffPanel({ run, note, busy, onReview }: StaffPanelProps) {
  const last = run.approvals.at(-1);
  const route = run.route;
  const tabs = TABS.filter((t) => run.reports[t.key]);
  const review = route?.route === "staff_review";
  return (
    <section aria-labelledby="staff-h" className="border-t-4 border-navy pt-4">
      <h2 id="staff-h" className="text-2xl font-extrabold leading-snug">
        {route?.label ?? "Staff review"}
      </h2>
      {route ? <p className="mt-1 text-base">{route.wording}</p> : null}
      {run.compensation ? <p className="mt-3 rounded-lg bg-tint p-3 text-xl font-extrabold leading-snug">{run.compensation.wording}</p> : null}

      {note !== null ? (
        <div className="mt-3 rounded-lg border-2 border-navy p-3">
          <p className="text-sm font-bold">Meena said something is wrong</p>
          <p className="mt-0.5 text-lg font-bold leading-snug">{note}</p>
        </div>
      ) : null}

      {run.status === "done" && last ? (
        last.ok ? (
          <p role="status" className="mt-3 flex items-center gap-2 text-lg font-extrabold">
            <Check aria-hidden className="size-6 shrink-0" strokeWidth={3.5} />
            {review ? "Closed" : "Approved"} by {last.reviewer}, {stamp(last.at)} IST. Nothing was sent.
          </p>
        ) : (
          <p role="status" className="mt-4 flex items-start gap-2 rounded-lg border-4 border-navy p-3 text-xl font-extrabold leading-snug">
            <X aria-hidden className="mt-0.5 size-6 shrink-0" strokeWidth={3.5} />
            Rejected by {last.reviewer}, {stamp(last.at)} IST. Nothing was sent.
          </p>
        )
      ) : null}
      {tabs.length > 0 ? (
        <Tabs defaultValue={tabs[0].key} className="mt-4">
          <TabsList>
            {tabs.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map((t) => (
            <TabsContent key={t.key} value={t.key} className={PANE}>
              <ReportView text={run.reports[t.key] ?? ""} />
            </TabsContent>
          ))}
        </Tabs>
      ) : null}

      {run.status === "staff" ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="mr-auto text-base">
            Reviewer: <span className="font-bold">{REVIEWER}</span>
          </p>
          <Button disabled={busy} onClick={() => onReview(true)}>
            {review ? "Close the case" : "Approve"}
          </Button>
          {review ? null : (
            <Button variant="outline" disabled={busy} onClick={() => onReview(false)}>
              Reject
            </Button>
          )}
        </div>
      ) : null}

      {run.status === "done" && last?.ok && run.tracker.length > 0 ? <Timeline run={run} /> : null}
    </section>
  );
}
