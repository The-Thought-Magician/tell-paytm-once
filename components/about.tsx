import { Info } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

interface AboutProps {
  date: string;
  mode: string;
}

export function AboutFacts({ date, mode }: AboutProps) {
  return (
    <ul className="space-y-1 text-base leading-snug">
      <li>Hackathon prototype, not a Paytm product.</li>
      <li>All data is made up. Nothing is sent to a bank, 1930 or Paytm.</li>
      <li>Simulated date {date}.</li>
      <li>{mode}.</li>
    </ul>
  );
}

export function About({ date, mode }: AboutProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="About this demo"
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border-2 border-navy text-navy hover:bg-navy/10 desk:hidden"
        >
          <Info aria-hidden className="size-5" />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-12 text-lg font-extrabold">About this demo</DialogTitle>
        <DialogDescription className="sr-only">What is real and what is made up in this prototype.</DialogDescription>
        <AboutFacts date={date} mode={mode} />
      </DialogContent>
    </Dialog>
  );
}
