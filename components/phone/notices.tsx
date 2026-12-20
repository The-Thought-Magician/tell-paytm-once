"use client";

import { useEffect, useState } from "react";
import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import type { Problem, WaitNote } from "@/lib/session";

export function Waiting({ wait, own, onRecorded }: { wait: WaitNote; own: boolean; onRecorded: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil(wait.seconds - (now - wait.at) / 1000));
  return (
    <div className="space-y-2">
      <Bi hi={`Gemini abhi busy hai. ${left} second mein phir try hoga.`} en={`Gemini is busy, trying again in ${left} seconds.`} />
      <Button variant="outline" onClick={onRecorded} className="h-auto w-full py-2">
        {own ? "Use a recorded sample instead" : "Switch to the recorded run"}
      </Button>
    </div>
  );
}

interface TroubleProps {
  problem: Problem | { message: string; code: "failed"; kind: "start" };
  onRetry: () => void;
  onRecorded: () => void;
}

export function Trouble({ problem, onRetry, onRecorded }: TroubleProps) {
  const noLive = problem.code === "live_limit" || problem.code === "live_off";
  return (
    <div role="alert" className="space-y-2">
      <Bi hi="Kuch gadbad ho gayi." en="Something went wrong." hiClass="font-medium" />
      <p className="text-base font-semibold leading-snug">{problem.message}</p>
      <div className="flex flex-col gap-1.5">
        {noLive ? (
          <Button onClick={onRecorded} className="w-full">
            Use the recorded run
          </Button>
        ) : null}
        <Button variant={noLive ? "outline" : "solid"} onClick={onRetry} className={noLive ? "w-full bg-white" : "w-full"}>
          Try again
        </Button>
      </div>
    </div>
  );
}
