"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure, approve, confirm, getConfig, stream, testChecks } from "./api";
import type { Choice } from "./cases";
import type { ApiError, Config, FalseClaim, Mode, Run, StreamEvent, TraceItem } from "./engine/types";
import type { Media } from "./media";
import { release } from "./media";
import { CHECK_ORDER } from "./plain";

export type Phase = "pick" | "working" | "error" | "ask" | "confirm" | "staff" | "done" | "failed";

export interface Own {
  audio: Media | null;
  image: Media | null;
}

export interface Problem {
  message: string;
  code: ApiError["code"];
  kind: "start" | "step";
}

export interface Reply {
  question: Run["question"];
  text: string;
}

export interface WaitNote {
  seconds: number;
  at: number;
}

export interface Session {
  config: Config | null;
  configError: string;
  choice: Choice;
  mode: Mode;
  own: Own;
  started: boolean;
  shown: TraceItem[];
  passed: number;
  total: number;
  wait: WaitNote | null;
  run: Run | null;
  token: string | null;
  settled: boolean;
  problem: Problem | null;
  replies: Reply[];
  note: string | null;
  claims: FalseClaim[] | null;
  claimsShown: number;
  busy: boolean;
}

export interface Actions {
  choose: (c: Choice) => void;
  setMode: (m: Mode) => void;
  setOwn: (o: Partial<Own>) => void;
  start: () => void;
  skip: () => void;
  restart: () => void;
  answer: (text: string) => void;
  confirm: (ok: boolean, note?: string) => void;
  review: (ok: boolean) => void;
  fool: () => void;
  useRecorded: () => void;
  dismiss: () => void;
  reload: () => void;
}

export const REVIEWER = "Demo reviewer";
const REPLAY_HOLD: Record<TraceItem["kind"], number> = { listen: 800, fetch: 1000, ask: 1200, answer: 800, submit: 900, reject: 2400, accept: 300, error: 1000 };
const REPLAY_TICK = 420;
const LIVE_GAP = 500;

const BLANK: Session = {
  config: null,
  configError: "",
  choice: "police-call",
  mode: "replay",
  own: { audio: null, image: null },
  started: false,
  shown: [],
  passed: 0,
  total: CHECK_ORDER.length,
  wait: null,
  run: null,
  token: null,
  settled: false,
  problem: null,
  replies: [],
  note: null,
  claims: null,
  claimsShown: 0,
  busy: false,
};

export function phaseOf(s: Session): Phase {
  if (!s.started) return "pick";
  if (s.problem && s.problem.kind === "start" && !s.settled) return "error";
  if (!s.settled || !s.run) return "working";
  if (s.run.status === "waiting_customer") return "ask";
  return s.run.status === "failed" ? "failed" : s.run.status;
}

export function useSession(): [Session, Actions] {
  const [state, setState] = useState<Session>(BLANK);
  const ref = useRef<Session>(BLANK);
  const gen = useRef(0);
  const queue = useRef<StreamEvent[]>([]);
  const ended = useRef(false);
  const waker = useRef<(() => void) | null>(null);
  const sleepers = useRef(new Set<() => void>());
  const fast = useRef(false);

  const patch = useCallback((p: Partial<Session>): void => {
    ref.current = { ...ref.current, ...p };
    setState(ref.current);
  }, []);

  const wake = (): void => {
    waker.current?.();
    waker.current = null;
  };

  const sleep = (ms: number): Promise<void> =>
    new Promise((res) => {
      if (fast.current || ms <= 0) return res();
      const done = (): void => {
        window.clearTimeout(t);
        sleepers.current.delete(done);
        res();
      };
      const t = window.setTimeout(done, ms);
      sleepers.current.add(done);
    });

  const fail = useCallback(
    (e: unknown, kind: Problem["kind"]): void => {
      const f = e instanceof ApiFailure ? e : new ApiFailure("Something went wrong. Try again.", "failed");
      if (f.code === "signed_out") {
        window.location.assign("/login");
        return;
      }
      patch({ problem: { message: f.message, code: f.code, kind }, busy: false });
    },
    [patch],
  );

  const pump = useCallback(
    async (my: number, live: boolean): Promise<void> => {
      let readyAt = 0;
      let got = false;
      const wait = async (): Promise<boolean> => {
        await sleep(readyAt - Date.now());
        return my === gen.current;
      };
      for (;;) {
        while (queue.current.length === 0 && !ended.current) await new Promise<void>((r) => (waker.current = r));
        if (my !== gen.current) return;
        const ev = queue.current.shift();
        if (!ev) break;
        if (ev.type === "wait") {
          patch({ wait: { seconds: ev.seconds, at: Date.now() } });
          readyAt = Math.max(readyAt, Date.now() + 1200);
          continue;
        }
        if (!(await wait())) return;
        if (ev.type === "trace") {
          if (ref.current.shown.some((t) => t.n === ev.item.n)) continue;
          patch({ shown: [...ref.current.shown, ev.item], wait: null });
          readyAt = Date.now() + (live ? (ev.item.kind === "reject" ? 1500 : LIVE_GAP) : REPLAY_HOLD[ev.item.kind]);
          if (ev.item.kind === "accept") {
            const count = ev.item.detail && Array.isArray(ev.item.detail.checks) ? ev.item.detail.checks.length : CHECK_ORDER.length;
            patch({ total: count });
            for (let i = 1; i <= count; i += 1) {
              await sleep(live ? LIVE_GAP : REPLAY_TICK);
              if (my !== gen.current) return;
              patch({ passed: i });
            }
          }
          continue;
        }
        got = true;
        const ok = ev.run.checks.filter((c) => c.ok).length;
        fast.current = false;
        patch({
          run: ev.run,
          token: ev.token,
          settled: true,
          wait: null,
          passed: ev.run.checks.length > 0 && ok === ev.run.checks.length ? ev.run.checks.length : ref.current.passed,
          total: ev.run.checks.length || ref.current.total,
          busy: false,
        });
        break;
      }
      if (!got && my === gen.current && !ref.current.problem) {
        patch({ problem: { message: "The connection ended before the run finished.", code: "failed", kind: "start" } });
      }
    },
    [patch],
  );

  const open = useCallback(
    async (path: string, body: unknown, live: boolean, kind: Problem["kind"]): Promise<void> => {
      const my = ++gen.current;
      queue.current = [];
      ended.current = false;
      patch({ problem: null, settled: false, busy: true, wait: null });
      const pumping = pump(my, live);
      try {
        await stream(path, body, (e) => {
          if (my !== gen.current) return;
          queue.current.push(e);
          wake();
        });
      } catch (e) {
        if (my === gen.current) fail(e, kind);
      } finally {
        ended.current = true;
        wake();
      }
      await pumping;
    },
    [fail, patch, pump],
  );

  const media = (o: Own): Record<string, string> =>
    o.audio && o.image ? { audio_b64: o.audio.b64, audio_mime: o.audio.mime, image_b64: o.image.b64, image_mime: o.image.mime } : {};

  const begin = useCallback(
    (choice: Choice, mode: Mode): void => {
      const own = ref.current.own;
      const live = choice === "own" || mode === "live";
      const body = choice === "own" ? { mode: "live", ...media(own) } : { mode, case: choice };
      patch({ choice, mode: live ? "live" : "replay", started: true, shown: [], passed: 0, total: CHECK_ORDER.length, run: null, token: null, replies: [], note: null, claims: null, claimsShown: 0, problem: null });
      void open("/api/runs", body, live, "start");
    },
    [open, patch],
  );

  useEffect(() => {
    getConfig().then(
      (config) => patch({ config }),
      (e: unknown) => {
        if (e instanceof ApiFailure && e.code === "signed_out") window.location.assign("/login");
        else patch({ configError: e instanceof Error ? e.message : "The demo could not load." });
      },
    );
  }, [patch]);

  const actions: Actions = {
    choose: (choice) => patch({ choice }),
    setMode: (mode) => patch({ mode }),
    setOwn: (o) => {
      const old = ref.current.own;
      if (o.audio !== undefined && old.audio !== o.audio) release(old.audio);
      if (o.image !== undefined && old.image !== o.image) release(old.image);
      patch({ own: { ...old, ...o } });
    },
    start: () => begin(ref.current.choice, ref.current.mode),
    skip: () => {
      fast.current = true;
      if (!ref.current.started) begin(ref.current.choice, "replay");
      sleepers.current.forEach((f) => f());
    },
    restart: () => {
      gen.current += 1;
      fast.current = false;
      wake();
      patch({ ...BLANK, config: ref.current.config, choice: ref.current.choice, mode: ref.current.mode, own: ref.current.own });
    },
    answer: (text) => {
      const s = ref.current;
      if (!s.token) return;
      patch({ replies: [...s.replies, { question: s.run?.question ?? null, text }] });
      void open("/api/runs/answer", { token: s.token, text, ...media(s.own) }, s.mode === "live", "step");
    },
    confirm: (ok, note) => {
      const s = ref.current;
      if (!s.token || s.busy) return;
      patch({ busy: true, problem: null });
      confirm(s.token, ok, note).then(
        (r) => patch({ run: r.run, token: r.token, note: ok ? null : (note ?? ""), busy: false }),
        (e: unknown) => fail(e, "step"),
      );
    },
    review: (ok) => {
      const s = ref.current;
      if (!s.token || s.busy) return;
      patch({ busy: true, problem: null });
      approve(s.token, REVIEWER, ok).then(
        (r) => patch({ run: r.run, token: r.token, busy: false }),
        (e: unknown) => fail(e, "step"),
      );
    },
    fool: () => {
      const s = ref.current;
      if (!s.token || s.busy || s.claims) return;
      patch({ busy: true, problem: null });
      testChecks(s.token).then(
        async (claims) => {
          patch({ claims, claimsShown: 0, busy: false });
          for (let i = 1; i <= claims.length; i += 1) {
            await sleep(900);
            patch({ claimsShown: i });
          }
        },
        (e: unknown) => fail(e, "step"),
      );
    },
    useRecorded: () => {
      gen.current += 1;
      wake();
      const choice = ref.current.choice === "own" ? "police-call" : ref.current.choice;
      patch({ ...BLANK, config: ref.current.config, choice, mode: "replay", own: ref.current.own });
    },
    dismiss: () => patch({ problem: null }),
    reload: () => window.location.reload(),
  };

  return [state, actions];
}
