"use client";

import { useEffect, useRef, useState } from "react";
import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import { Choices, Understood } from "@/components/phone/answer";
import { Bubble } from "@/components/phone/bubble";
import { FinalMessage } from "@/components/phone/final-message";
import { Waiting, Trouble } from "@/components/phone/notices";
import { OwnVoice } from "@/components/phone/own-voice";
import { Pick } from "@/components/phone/pick";
import { AskForm, WrongForm } from "@/components/phone/reply-forms";
import { Screenshot } from "@/components/phone/screenshot";
import { VoiceNote } from "@/components/phone/voice-note";
import { phaseOf, type Actions, type Session } from "@/lib/session";

interface PhoneProps {
  s: Session;
  act: Actions;
  visible: boolean;
}

function sources(s: Session): { voice: string; shot: string } | null {
  if (s.choice === "own") return s.own.audio && s.own.image ? { voice: s.own.audio.url, shot: s.own.image.url } : null;
  return { voice: `/cases/${s.choice}/voice.wav`, shot: `/cases/${s.choice}/screenshot.png` };
}

export function Phone({ s, act, visible }: PhoneProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [wrong, setWrong] = useState(false);
  const phase = phaseOf(s);
  const media = sources(s);
  const run = s.run;
  const rejected = run?.approvals.at(-1)?.ok === false;
  const wrongNote = s.note !== null;
  const sent = phase !== "pick";
  const canSend = s.config !== null && (s.choice !== "own" || (s.own.audio !== null && s.own.image !== null));
  const checking = s.shown.some((t) => t.kind === "submit" || t.kind === "reject");
  const spoke = s.replies.length;

  useEffect(() => {
    scroller.current?.scrollTo({ top: phase === "pick" ? 0 : scroller.current.scrollHeight });
  }, [phase, s.shown.length, s.wait, s.problem, wrong, spoke, wrongNote, visible]);

  useEffect(() => {
    if (phase !== "confirm") setWrong(false);
  }, [phase]);

  return (
    <div className="flex h-full items-center justify-center bg-tint desk:bg-sky desk:p-3">
      <div className="flex h-full w-full flex-col overflow-hidden bg-tint desk:bg-navy desk:h-[min(640px,100%)] desk:w-auto desk:aspect-[31/64] desk:rounded-[44px] desk:border-[9px] desk:border-navy">
        <div className="hidden items-baseline gap-2 bg-navy px-4 py-2 text-white desk:flex">
          <p lang="hi-Latn" className="text-lg font-bold leading-[1.6]">Payment madad</p>
          <p lang="en" className="text-sm">Payment help</p>
        </div>

        <div ref={scroller} className="smooth flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-tint p-3">
          <Bubble from="bot">
            <Bi hi="Namaste Meena ji. Awaaz mein bataiye kya hua, aur screenshot bhejiye." en="Hello Meena. Tell us what happened by voice and send a screenshot." />
          </Bubble>

          {s.config === null ? (
            <Bubble from="bot">
              <p role={s.configError ? "alert" : "status"} className="text-sm font-bold">
                {s.configError || "Loading the demo."}
              </p>
              {s.configError ? (
                <Button variant="outline" onClick={act.reload} className="mt-2 w-full">
                  Try again
                </Button>
              ) : null}
            </Bubble>
          ) : null}

          {s.config !== null && phase === "pick" ? (
            <Bubble from="bot" className="w-[96%]">
              <Pick config={s.config} choice={s.choice} mode={s.mode} onChoose={act.choose} onMode={act.setMode} onRecorded={act.useRecorded} />
            </Bubble>
          ) : null}

          {phase === "pick" && s.config !== null ? (
            s.choice === "own" ? (
              <Bubble from="bot" className="w-[96%]">
                <OwnVoice own={s.own} onChange={act.setOwn} />
              </Bubble>
            ) : media ? (
              <>
                <Bubble from="meena" className="w-[92%]">
                  <p className="mb-1 text-sm font-semibold text-sky">
                    <span lang="hi-Latn">Bhejne ke liye ready</span> / <span lang="en">Ready to send</span>
                  </p>
                  <VoiceNote src={media.voice} />
                </Bubble>
                <Bubble from="meena">
                  <Screenshot src={media.shot} />
                </Bubble>
              </>
            ) : null
          ) : null}

          {sent && media ? (
            <>
              <Bubble from="meena" className="w-[92%]">
                <VoiceNote src={media.voice} transcript={run?.findings?.transcript} />
              </Bubble>
              <Bubble from="meena">
                <Screenshot src={media.shot} />
              </Bubble>
            </>
          ) : null}

          {s.replies.map((r, i) => (
            <div key={`${r.text}-${i}`} className="flex flex-col gap-3">
              {r.question ? (
                <Bubble from="bot">
                  <Bi hi={r.question.question_hi} en={r.question.question_en} />
                </Bubble>
              ) : null}
              <Bubble from="meena">
                <p className="text-base leading-snug">{r.text}</p>
              </Bubble>
            </div>
          ))}

          {phase === "working" ? (
            <Bubble from="bot">
              {s.wait ? (
                <Waiting wait={s.wait} own={s.choice === "own"} onRecorded={act.useRecorded} />
              ) : checking ? (
                <Bi hi="Jo mila, uski jaanch ho rahi hai." en="Checking what was found." />
              ) : (
                <Bi hi="Aapke payment records dekh rahe hain." en="Opening your payment records." />
              )}
            </Bubble>
          ) : null}

          {phase === "error" && s.problem ? (
            <Bubble from="bot">
              <Trouble problem={s.problem} onRetry={act.start} onRecorded={act.useRecorded} />
            </Bubble>
          ) : null}

          {phase === "failed" ? (
            <Bubble from="bot">
              <Trouble problem={{ message: run?.error ?? "The run stopped before it finished.", code: "failed", kind: "start" }} onRetry={act.start} onRecorded={act.useRecorded} />
            </Bubble>
          ) : null}

          {phase === "ask" && run?.question ? (
            <Bubble from="bot" className="w-[96%]">
              <Bi hi={run.question.question_hi} en={run.question.question_en} />
              <div className="mt-2 border-t-2 border-navy/15 pt-2">
                <AskForm key={`${run.id}-${spoke}`} suggested={run.mode === "replay" ? (run.question.suggested_answer ?? "") : ""} busy={s.busy} onSend={act.answer} />
              </div>
            </Bubble>
          ) : null}

          {phase === "confirm" || phase === "staff" || phase === "done" ? (
            <Bubble from="bot">
              <Understood f={run?.findings ?? null} />
            </Bubble>
          ) : null}
          {phase === "confirm" && !wrong ? <Choices busy={s.busy} onAnswer={(right) => (right ? act.confirm(true) : setWrong(true))} /> : null}
          {phase === "confirm" && wrong ? (
            <>
              <Bubble from="meena">
                <Bi hi="Kuch galat hai" en="Something is wrong" />
              </Bubble>
              <Bubble from="bot" className="w-[96%]">
                <WrongForm busy={s.busy} onSend={(note) => act.confirm(false, note)} onBack={() => setWrong(false)} />
              </Bubble>
            </>
          ) : null}

          {(phase === "staff" || phase === "done") && !wrongNote ? (
            <Bubble from="meena">
              <Bi hi="Haan, yahi hua" en="Yes, this is right" />
            </Bubble>
          ) : null}
          {(phase === "staff" || phase === "done") && wrongNote ? (
            <>
              <Bubble from="meena">
                <Bi hi="Kuch galat hai" en="Something is wrong" />
              </Bubble>
              <Bubble from="meena">
                <p className="text-base leading-snug">{s.note}</p>
              </Bubble>
            </>
          ) : null}

          {phase === "staff" ? (
            <Bubble from="bot">
              {wrongNote ? (
                <Bi hi="Dhanyavaad. Staff member aapki baat padhega. Kuch bheja nahi gaya." en="Thank you. A staff member will read your note. Nothing was sent." />
              ) : (
                <Bi hi="Dhanyavaad. Staff member aapki report dekhega." en="Thank you. A staff member will review your report." />
              )}
            </Bubble>
          ) : null}
          {phase === "done" && run ? (
            <Bubble from="bot">
              {rejected ? (
                <Bi hi="Reports approve nahi hui. Kuch bheja nahi gaya." en="The reports were not approved. Nothing was sent." />
              ) : (
                <FinalMessage run={run} />
              )}
            </Bubble>
          ) : null}

          {s.problem && s.problem.kind === "step" ? (
            <Bubble from="bot">
              <Trouble problem={s.problem} onRetry={act.dismiss} onRecorded={act.useRecorded} />
            </Bubble>
          ) : null}
        </div>

        {phase === "pick" ? (
          <div className="border-t-2 border-navy/10 bg-white p-3">
            <Button size="lg" disabled={!canSend} className="h-auto w-full flex-col gap-0 py-2" onClick={act.start}>
              <span lang="hi-Latn" className="text-lg leading-[1.6]">Report bhejein</span>
              <span lang="en" className="text-sm font-medium leading-snug">Send report</span>
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
