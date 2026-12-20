"use client";

import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Pause, Play } from "lucide-react";
import { mmss } from "@/lib/format";

interface VoiceNoteProps {
  src: string;
  transcript?: string;
}

export function VoiceNote({ src, transcript }: VoiceNoteProps) {
  const box = useRef<HTMLDivElement>(null);
  const wave = useRef<WaveSurfer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState("0:00");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    const ws = WaveSurfer.create({
      container: box.current,
      url: src,
      height: 40,
      waveColor: "#00b4f0",
      progressColor: "#ffffff",
      barWidth: 3,
      barGap: 2,
      barRadius: 2,
      cursorWidth: 0,
    });
    wave.current = ws;
    setPlaying(false);
    ws.on("ready", (d) => setTime(mmss(d)));
    ws.on("timeupdate", (t) => setTime(mmss(t)));
    ws.on("play", () => setPlaying(true));
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));
    ws.on("error", () => undefined);
    return () => ws.destroy();
  }, [src]);

  const words = transcript ? transcript.split(" ") : [];
  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void wave.current?.playPause()}
          aria-label={playing ? "Pause the voice note" : "Play the voice note"}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-white text-navy"
        >
          {playing ? <Pause aria-hidden className="size-5" fill="currentColor" /> : <Play aria-hidden className="size-5" fill="currentColor" />}
        </button>
        <div ref={box} className="min-w-0 flex-1" aria-hidden />
        <span className="w-10 shrink-0 text-right text-sm tabular-nums">{time}</span>
      </div>
      {transcript ? (
        <>
          <p lang="hi-Latn" className="mt-2 text-sm leading-[1.7] text-white/90">
            {open || words.length <= 11 ? transcript : `${words.slice(0, 11).join(" ")}…`}
          </p>
          {words.length > 11 ? (
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-11 cursor-pointer text-sm font-bold text-sky underline underline-offset-4">
              {open ? "Kam dikhayein / Show less" : "Poora padhein / Read all"}
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
