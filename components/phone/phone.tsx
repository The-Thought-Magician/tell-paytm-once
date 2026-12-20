"use client";

import { useEffect, useRef, useState } from "react";
import { Bi, Dual, EnglishContext } from "@/components/bi";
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
  const [english, setEnglish] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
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
    const box = scroller.current;
    if (!box) return;
    let top = phase === "pick" ? 0 : box.scrollHeight;
    if (phase === "confirm" && !wrong && anchor.current) {
      const start = anchor.current.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12;
      top = Math.min(top, Math.max(0, start));
    }
    box.scrollTo({ top });
  }, [phase, s.shown.length, s.wait, s.problem, wrong, spoke, wrongNote, visible, english]);

  useEffect(() => {
    if (phase !== "confirm") setWrong(false);
  }, [phase]);

  return (
    <EnglishContext.Provider value={english}>
    <div className="flex h-full items-center justify-center bg-tint desk:bg-sky desk:p-6">
      <div className="flex h-full w-full flex-col overflow-hidden bg-tint desk:h-[min(820px,100%)] desk:w-auto desk:aspect-[31/64] desk:rounded-[40px] desk:border-8 desk:border-navy desk:bg-navy">
        <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 bg-navy px-3 text-white desk:px-4">
          <p lang="hi-Latn" className="whitespace-nowrap text-lg font-semibold">Payment madad</p>
          <button
            type="button"
            role="switch"
            aria-checked={english}
            onClick={() => setEnglish((e) => !e)}
            className="flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap text-sm"
          >
            Show English
            <span aria-hidden className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${english ? "bg-sky" : "bg-white/30"}`}>
              <span className={`size-4 rounded-full bg-white transition-transform motion-reduce:transition-none ${english ? "translate-x-4" : ""}`} />
            </span>
          </button>
        </div>

        <div ref={scroller} className="smooth flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-tint p-3">
          <Bubble from="bot">
            <Bi hi="Namaste Meena ji. Awaaz mein bataiye kya hua, aur screenshot bhejiye." en="Hello Meena. Tell us what happened by voice and send a screenshot." />
          </Bubble>

          {s.config === null ? (
            <Bubble from="bot">
              <p role={s.configError ? "alert" : "status"} className="text-base">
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
                  <Bi hi="Bhejne ke liye ready" en="Ready to send" className="mb-1" hiClass="text-sm text-white/80" />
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
            <div key={`${r.text}-${i}`} className="flex flex-col gap-2">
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
              <div className="mt-3">
                <AskForm key={`${run.id}-${spoke}`} suggested={run.mode === "replay" ? (run.question.suggested_answer ?? "") : ""} busy={s.busy} onSend={act.answer} />
              </div>
            </Bubble>
          ) : null}

          {phase === "confirm" || phase === "staff" || phase === "done" ? (
            <div ref={anchor} className="flex flex-col">
              <Bubble from="bot">
                <Understood f={run?.findings ?? null} />
              </Bubble>
            </div>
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
          <div className="bg-white p-3">
            <Button size="lg" disabled={!canSend} className="h-auto w-full flex-col gap-0 py-2" onClick={act.start}>
              <Dual hi="Report bhejein" en="Send report" />
            </Button>
          </div>
        ) : null}
      </div>
    </div>
    </EnglishContext.Provider>
  );
}
