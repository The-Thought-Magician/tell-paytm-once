"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_SECONDS, toWav16k, type Media } from "./media";

export type RecState = "idle" | "recording" | "converting";

export interface Recorder {
  state: RecState;
  seconds: number;
  error: string;
  start: () => Promise<void>;
  stop: () => void;
}

const DENIED = "The microphone could not be used. Allow it in the browser, or choose an audio file instead.";

export function useRecorder(onDone: (m: Media) => void): Recorder {
  const [state, setState] = useState<RecState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef(0);
  const done = useRef(onDone);

  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  const stop = useCallback((): void => {
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
  }, []);

  const start = useCallback(async (): Promise<void> => {
    setError("");
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      setError("This browser cannot record. Choose an audio file instead.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(DENIED);
      return;
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => {
      window.clearInterval(timer.current);
      stream.getTracks().forEach((t) => t.stop());
      setState("converting");
      new Blob(chunks, { type: r.mimeType }).arrayBuffer().then(toWav16k).then(
        (m) => {
          done.current(m);
          setState("idle");
        },
        () => {
          setError("That recording could not be used. Try again or choose a file.");
          setState("idle");
        },
      );
    };
    rec.current = r;
    r.start();
    setSeconds(0);
    setState("recording");
    const began = Date.now();
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(Math.min(s, MAX_SECONDS));
      if (s >= MAX_SECONDS) r.stop();
    }, 250);
  }, []);

  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    },
    [],
  );

  return { state, seconds, error, start, stop };
}
