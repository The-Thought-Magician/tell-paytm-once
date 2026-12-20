"use client";

import { useRef, useState } from "react";
import { Circle, ImagePlus, Mic, Square, Upload } from "lucide-react";
import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import { VoiceNote } from "@/components/phone/voice-note";
import { mmss } from "@/lib/format";
import { MAX_SECONDS, shrinkImage, toWav16k, type Media } from "@/lib/media";
import { useRecorder } from "@/lib/recorder";
import type { Own } from "@/lib/session";

interface OwnVoiceProps {
  own: Own;
  onChange: (o: Partial<Own>) => void;
}

export function OwnVoice({ own, onChange }: OwnVoiceProps) {
  const [fileNote, setFileNote] = useState("");
  const audioFile = useRef<HTMLInputElement>(null);
  const imageFile = useRef<HTMLInputElement>(null);
  const rec = useRecorder((audio: Media) => {
    setFileNote("");
    onChange({ audio });
  });
  const busy = rec.state !== "idle";

  const pickAudio = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    setFileNote("Reading the file.");
    try {
      onChange({ audio: await toWav16k(await f.arrayBuffer()) });
      setFileNote(`Only the first ${MAX_SECONDS} seconds are used.`);
    } catch {
      setFileNote("That audio file could not be read. Try a WAV or MP3 file.");
    }
  };

  const pickImage = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    try {
      onChange({ image: await shrinkImage(f) });
    } catch {
      setFileNote("That picture could not be read. Try a PNG or JPEG file.");
    }
  };

  return (
    <div className="space-y-3">
      <Bi hi="Yeh app sirf Meena ke made-up payments jaanta hai." en="This app only knows Meena's made-up payments. Speak about those." />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (rec.state === "recording" ? rec.stop() : void rec.start())}
          disabled={rec.state === "converting"}
          aria-label={rec.state === "recording" ? "Stop recording" : own.audio ? "Record again" : "Start recording"}
          className={`grid size-16 shrink-0 cursor-pointer place-items-center rounded-full text-white disabled:opacity-50 ${rec.state === "recording" ? "bg-alarm" : "bg-navy"}`}
        >
          {rec.state === "recording" ? <Square aria-hidden className="size-7" fill="currentColor" /> : <Mic aria-hidden className="size-8" />}
        </button>
        <div>
          <p className="fig text-3xl tabular-nums" aria-live="off">
            {mmss(rec.seconds)}
            <span className="ml-1 text-base font-semibold"> of {mmss(MAX_SECONDS)}</span>
          </p>
          <p className="text-sm leading-snug" role="status">
            {rec.state === "recording" ? (
              <span className="flex items-center gap-1 font-semibold text-alarm">
                <Circle aria-hidden className="size-3" fill="currentColor" /> Recording. Press stop when done.
              </span>
            ) : rec.state === "converting" ? (
              "Getting it ready."
            ) : own.audio ? (
              "Recording ready. Play it back below."
            ) : (
              "Press the round button and speak."
            )}
          </p>
        </div>
      </div>
      {rec.error ? <p role="alert" className="rounded-lg bg-alarm p-2.5 text-sm font-semibold leading-snug text-white">{rec.error}</p> : null}

      <input ref={audioFile} type="file" accept="audio/*" hidden aria-label="Choose an audio file" onChange={(e) => void pickAudio(e.target.files?.[0])} />
      <Button variant="outline" disabled={busy} onClick={() => audioFile.current?.click()} className="w-full bg-white">
        <Upload aria-hidden className="size-5" /> Choose an audio file
      </Button>
      {fileNote ? <p role="status" className="text-sm leading-snug">{fileNote}</p> : null}
      {own.audio ? (
        <div className="rounded-xl bg-navy p-2.5 text-white">
          <VoiceNote src={own.audio.url} />
        </div>
      ) : null}

      <input ref={imageFile} type="file" accept="image/*" hidden aria-label="Choose a screenshot" onChange={(e) => void pickImage(e.target.files?.[0])} />
      <Button variant="outline" onClick={() => imageFile.current?.click()} className="w-full bg-white">
        <ImagePlus aria-hidden className="size-5" /> <span lang="hi-Latn">Screenshot chuniye</span> / Choose a screenshot
      </Button>
      {own.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={own.image.url} alt="The screenshot you chose" className="max-h-40 rounded-lg border-2 border-navy/30" />
      ) : null}
    </div>
  );
}
