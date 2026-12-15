"use client";

import { useEffect, useRef } from "react";
import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import { Choices, Understood } from "@/components/phone/answer";
import { Bubble } from "@/components/phone/bubble";
import { FinalMessage } from "@/components/phone/final-message";
import { Screenshot } from "@/components/phone/screenshot";
import { VoiceNote } from "@/components/phone/voice-note";
import type { ReplayState } from "@/lib/replay";

interface PhoneProps {
  r: ReplayState;
  onStart: () => void;
  onAnswer: (right: boolean) => void;
  visible: boolean;
}

export function Phone({ r, onStart, onAnswer, visible }: PhoneProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const idle = r.stage === "idle";
  const waiting = r.stage === "running";
  const asked = r.stage !== "idle" && r.stage !== "running";
  const answered = r.stage !== "idle" && r.stage !== "running" && r.stage !== "confirm";

  useEffect(() => {
    scroller.current?.scrollTo({ top: idle ? 0 : scroller.current.scrollHeight });
  }, [r.stage, r.tryOne, idle, visible]);

  return (
    <div className="flex h-full items-center justify-center bg-tint desk:bg-sky desk:p-3">
      <div className="flex h-full w-full flex-col overflow-hidden bg-tint desk:bg-navy desk:h-[min(640px,100%)] desk:w-auto desk:aspect-[31/64] desk:rounded-[44px] desk:border-[9px] desk:border-navy">
        <div className="hidden items-baseline gap-2 bg-navy px-4 py-2 text-white desk:flex">
          <p lang="hi" className="text-lg font-bold leading-[1.6]">भुगतान सहायता</p>
          <p lang="en" className="text-sm">Payment help</p>
        </div>

        <div ref={scroller} className="smooth flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-tint p-3">
          <Bubble from="bot">
            <Bi hi="नमस्ते मीना जी। आवाज़ में बताइए क्या हुआ, और स्क्रीनशॉट भेजिए।" en="Hello Meena. Tell us what happened by voice and send a screenshot." />
          </Bubble>
          <Bubble from="meena" className="w-[92%]">
            {idle ? (
              <p className="mb-1 text-sm font-semibold text-sky">
                <span lang="hi">भेजने के लिए तैयार</span> / <span lang="en">Ready to send</span>
              </p>
            ) : null}
            <VoiceNote />
          </Bubble>
          <Bubble from="meena">
            <Screenshot />
          </Bubble>

          {waiting ? (
            <Bubble from="bot">
              {r.tryOne === "none" ? (
                <Bi hi="आपके भुगतान के रिकॉर्ड देख रहे हैं।" en="Opening your payment records." />
              ) : (
                <Bi hi="जो मिला, उसकी जाँच हो रही है।" en="Checking what was found." />
              )}
            </Bubble>
          ) : null}

          {asked ? (
            <Bubble from="bot">
              <Understood />
            </Bubble>
          ) : null}
          {r.stage === "confirm" ? <Choices onAnswer={onAnswer} /> : null}

          {answered ? (
            <Bubble from="meena">
              <Bi hi={r.stage === "wrong" ? "कुछ गलत है" : "हाँ, यही हुआ"} en={r.stage === "wrong" ? "Something is wrong" : "Yes, this is right"} />
            </Bubble>
          ) : null}
          {r.stage === "wrong" ? (
            <Bubble from="bot">
              <Bi hi="ठीक है। बताइए क्या गलत है।" en="Tell us what is wrong. This recording stops here." />
            </Bubble>
          ) : null}
          {r.stage === "staff" ? (
            <Bubble from="bot">
              <Bi hi="धन्यवाद। एक स्टाफ सदस्य आपकी दोनों रिपोर्ट देखेगा।" en="Thank you. A staff member will review your two reports." />
            </Bubble>
          ) : null}
          {r.stage === "rejected" ? (
            <Bubble from="bot">
              <Bi hi="रिपोर्ट मंज़ूर नहीं हुईं। कुछ नहीं भेजा गया।" en="The reports were not approved. Nothing was sent." />
            </Bubble>
          ) : null}
          {r.stage === "done" ? (
            <Bubble from="bot">
              <FinalMessage />
            </Bubble>
          ) : null}
        </div>

        {idle ? (
          <div className="border-t-2 border-navy/10 bg-white p-3">
            <Button size="lg" className="h-auto w-full flex-col gap-0 py-2" onClick={onStart}>
              <span lang="hi" className="text-lg leading-[1.6]">Paytm को भेजें</span>
              <span lang="en" className="text-sm font-medium leading-snug">Send to Paytm</span>
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
