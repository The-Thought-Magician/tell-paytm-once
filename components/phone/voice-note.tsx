"use client";

import { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Pause, Play } from "lucide-react";
import { run } from "@/lib/data";

const TRANSCRIPT = run.confirm.findings.transcript;

function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function VoiceNote() {
  const box = useRef<HTMLDivElement>(null);
  const wave = useRef<WaveSurfer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState("0:00");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    const ws = WaveSurfer.create({
      container: box.current,
      url: "/voice.wav",
      height: 40,
      waveColor: "#00b4f0",
      progressColor: "#ffffff",
      barWidth: 3,
      barGap: 2,
      barRadius: 2,
      cursorWidth: 0,
    });
    wave.current = ws;
    ws.on("ready", (d) => setTime(mmss(d)));
    ws.on("timeupdate", (t) => setTime(mmss(t)));
    ws.on("play", () => setPlaying(true));
    ws.on("pause", () => setPlaying(false));
    ws.on("finish", () => setPlaying(false));
    return () => ws.destroy();
  }, []);

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => wave.current?.playPause()}
          aria-label={playing ? "Pause the voice note" : "Play the voice note"}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-white text-navy"
        >
          {playing ? <Pause aria-hidden className="size-5" fill="currentColor" /> : <Play aria-hidden className="size-5" fill="currentColor" />}
        </button>
        <div ref={box} className="min-w-0 flex-1" aria-hidden />
        <span className="w-10 shrink-0 text-right text-sm tabular-nums">{time}</span>
      </div>
      <p lang="hi" className="mt-2 text-sm leading-[1.7] text-white/90">
        {open ? TRANSCRIPT : `${TRANSCRIPT.split(" ").slice(0, 11).join(" ")}…`}
      </p>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-11 cursor-pointer text-sm font-bold text-sky underline underline-offset-4">
        {open ? "कम दिखाएँ / Show less" : "पूरा पढ़ें / Read all"}
      </button>
    </div>
  );
}
