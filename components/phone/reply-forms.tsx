"use client";

import { useState } from "react";
import { Bi } from "@/components/bi";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const FIELD = "w-full rounded-lg border-2 border-navy bg-white p-2.5 text-base leading-snug text-navy";

interface AskProps {
  suggested: string;
  busy: boolean;
  onSend: (text: string) => void;
}

export function AskForm({ suggested, busy, onSend }: AskProps) {
  const [text, setText] = useState(suggested);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSend(text.trim());
      }}
    >
      <label htmlFor="reply" className="block text-sm font-bold">
        <span lang="hi-Latn">Aapka jawab</span> / Your reply
      </label>
      <textarea id="reply" rows={3} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
      <Button type="submit" disabled={busy || !text.trim()} className="w-full">
        <span lang="hi-Latn">Jawab bhejein</span> / Send reply
      </Button>
    </form>
  );
}

const CHIPS = [
  { hi: "Amount galat hai", en: "The amount is wrong" },
  { hi: "Payment galat hai", en: "It is the wrong payment" },
  { hi: "Baat galat samjhi", en: "The story is wrong" },
];

interface WrongProps {
  busy: boolean;
  onSend: (note: string) => void;
  onBack: () => void;
}

export function WrongForm({ busy, onSend, onBack }: WrongProps) {
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const note = [...picked, text.trim()].filter((s) => s !== "").join(". ");
  const toggle = (en: string): void => setPicked((p) => (p.includes(en) ? p.filter((x) => x !== en) : [...p, en]));
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (note) onSend(note);
      }}
    >
      <Bi hi="Theek hai. Bataiye kya galat hai." en="Pick what is wrong, or write it." />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="What is wrong">
        {CHIPS.map((c) => (
          <button
            key={c.en}
            type="button"
            aria-pressed={picked.includes(c.en)}
            onClick={() => toggle(c.en)}
            className={cn("min-h-11 cursor-pointer rounded-lg border-2 border-navy px-2.5 text-left text-sm font-bold leading-tight", picked.includes(c.en) ? "bg-navy text-white" : "bg-white text-navy")}
          >
            <span lang="hi-Latn">{c.hi}</span> / {c.en}
          </button>
        ))}
      </div>
      <label htmlFor="wrong-note" className="block text-sm font-bold">
        <span lang="hi-Latn">Apne shabdon mein likhiye</span> / Write it in your words
      </label>
      <textarea id="wrong-note" rows={3} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack} className="bg-white">
          Back
        </Button>
        <Button type="submit" disabled={busy || !note} className="flex-1">
          <span lang="hi-Latn">Bhejein</span> / Send
        </Button>
      </div>
    </form>
  );
}
