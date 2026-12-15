import Image from "next/image";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function Screenshot() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="flex cursor-pointer items-center gap-3 text-left">
          <Image
            src="/screenshot.png"
            alt="Screenshot of a chat with an unknown number. Tap to enlarge."
            width={500}
            height={720}
            unoptimized
            className="h-24 w-[68px] shrink-0 rounded-lg border-2 border-white/50 object-cover object-top"
          />
          <span>
            <span lang="hi" className="block text-base font-semibold leading-[1.7]">
              स्क्रीनशॉट, बड़ा देखें
            </span>
            <span className="block text-sm leading-snug opacity-85">Screenshot, tap to enlarge</span>
          </span>
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-12 text-lg font-extrabold">Screenshot Meena sent</DialogTitle>
        <DialogDescription className="sr-only">A sample chat with an unknown number, made up for a demo.</DialogDescription>
        <Image src="/screenshot.png" alt="Sample chat with an unknown number, made up for a demo." width={500} height={720} unoptimized className="mx-auto max-h-[72dvh] w-auto rounded-lg" />
      </DialogContent>
    </Dialog>
  );
}
