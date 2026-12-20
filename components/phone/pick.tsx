import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { OWN, ORDER, SAMPLES, type Choice } from "@/lib/cases";
import type { Config, Mode } from "@/lib/engine/types";

interface PickProps {
  config: Config;
  choice: Choice;
  mode: Mode;
  onChoose: (c: Choice) => void;
  onMode: (m: Mode) => void;
  onRecorded: () => void;
}

function Option({ on, hi, en, onPick }: { on: boolean; hi: string; en: string; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={cn(
        "flex min-h-14 w-full cursor-pointer flex-col justify-center rounded-lg border border-navy/40 px-3 py-1 text-left",
        on ? "border-navy bg-navy text-white" : "bg-white text-navy hover:bg-tint",
      )}
    >
      <span lang="hi-Latn" className="text-base font-medium leading-[1.6]">{hi}</span>
      <span lang="en" className="text-sm leading-snug opacity-90">{en}</span>
    </button>
  );
}

function liveNote(c: Config): string {
  if (!c.live) return "Live Gemini is off in this demo.";
  if (c.live_left <= 0) return "No live runs are left.";
  return "";
}

export function Pick({ config, choice, mode, onChoose, onMode, onRecorded }: PickProps) {
  const liveOk = config.live && config.live_left > 0;
  const live = choice === "own" || mode === "live";
  const note = liveNote(config);
  const seg = (on: boolean): string =>
    cn("min-h-11 flex-1 cursor-pointer rounded-md px-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50", on ? "bg-navy text-white" : "text-navy hover:bg-tint");
  return (
    <div className="space-y-3">
      <Bi always hi="Kaun sa case bhejna hai?" en="Which case should Meena send?" hiClass="font-medium" />
      <div role="radiogroup" aria-label="Which case should Meena send?" className="space-y-1.5">
        {ORDER.map((id) => {
          const label = SAMPLES[id];
          const title = config.cases.find((c) => c.id === id)?.title;
          return <Option key={id} on={choice === id} hi={label.hi} en={title && !label.en ? title : label.en} onPick={() => onChoose(id)} />;
        })}
        <Option on={choice === "own"} hi={`${OWN.hi}`} en={OWN.en} onPick={() => onChoose("own")} />
      </div>

      <div role="radiogroup" aria-label="How to run" className="flex gap-1 rounded-lg border border-navy/40 p-0.5">
        <button type="button" role="radio" aria-checked={!live} disabled={choice === "own"} onClick={() => onMode("replay")} className={seg(!live)}>
          Recorded run
        </button>
        <button type="button" role="radio" aria-checked={live} disabled={!liveOk} onClick={() => onMode("live")} className={seg(live)}>
          Live Gemini{liveOk ? ` (${config.live_left} left)` : ""}
        </button>
      </div>
      {choice === "own" ? <p className="text-sm leading-snug">Your own voice always uses Live Gemini.</p> : null}
      {note && live ? (
        <div role="status" className="space-y-1.5 rounded-lg bg-tint p-2.5 text-sm leading-snug">
          <p className="font-semibold">{note} A recorded run works without it.</p>
          <Button variant="outline" onClick={onRecorded} className="w-full">Use a recorded sample instead</Button>
        </div>
      ) : null}
      {note && !live ? <p className="text-sm leading-snug">{note}</p> : null}
    </div>
  );
}
