"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Stage = "idle" | "running" | "confirm" | "wrong" | "staff" | "done" | "rejected";
export type TryOne = "none" | "stopped" | "closed";

export interface ReplayState {
  stage: Stage;
  slips: number;
  tryOne: TryOne;
  passed: number;
  fooled: number;
  fooling: boolean;
}

export interface ReplayActions {
  start: () => void;
  restart: () => void;
  skip: () => void;
  answer: (right: boolean) => void;
  review: (approve: boolean) => void;
  fool: () => void;
}

export const CHECK_COUNT = 7;
export const CLAIM_COUNT = 3;

const INITIAL: ReplayState = { stage: "idle", slips: 0, tryOne: "none", passed: 0, fooled: 0, fooling: false };

function plan(): [number, Partial<ReplayState>][] {
  const steps: [number, Partial<ReplayState>][] = [
    [0, { stage: "running" }],
    [1200, { slips: 1 }],
    [2300, { slips: 2 }],
    [3400, { slips: 3 }],
    [4500, { slips: 4 }],
    [5600, { tryOne: "stopped" }],
    [7900, { tryOne: "closed" }],
  ];
  for (let i = 1; i <= CHECK_COUNT; i += 1) steps.push([8300 + i * 520, { passed: i }]);
  steps.push([12600, { stage: "confirm" }]);
  return steps;
}

export function useReplay(): [ReplayState, ReplayActions] {
  const [state, setState] = useState<ReplayState>(INITIAL);
  const timers = useRef<number[]>([]);

  const clear = useCallback((): void => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  const later = useCallback((ms: number, patch: Partial<ReplayState>): void => {
    timers.current.push(window.setTimeout(() => setState((s) => ({ ...s, ...patch })), ms));
  }, []);

  useEffect(() => clear, [clear]);

  const actions: ReplayActions = {
    start: () => {
      clear();
      plan().forEach(([ms, patch]) => later(ms, patch));
    },
    restart: () => {
      clear();
      setState(INITIAL);
    },
    skip: () => {
      clear();
      setState({ stage: "done", slips: 4, tryOne: "closed", passed: CHECK_COUNT, fooled: 0, fooling: false });
    },
    answer: (right) => setState((s) => ({ ...s, stage: right ? "staff" : "wrong" })),
    review: (approve) => setState((s) => ({ ...s, stage: approve ? "done" : "rejected" })),
    fool: () => {
      setState((s) => ({ ...s, fooling: true }));
      for (let i = 1; i <= CLAIM_COUNT; i += 1) later(i * 1000 - 600, { fooled: i });
    },
  };

  return [state, actions];
}
