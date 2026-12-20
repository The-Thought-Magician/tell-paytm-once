import { Bi } from "@/components/bi";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function Screenshot({ src }: { src: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="flex min-h-11 cursor-pointer items-center gap-3 text-left">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="The screenshot Meena sent. Tap to enlarge." className="h-24 w-[68px] shrink-0 rounded-lg border border-white/40 object-cover object-top" />
          <Bi hi="Screenshot, bada dekhein" en="Screenshot, tap to enlarge" />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-12 text-lg font-semibold">Screenshot Meena sent</DialogTitle>
        <DialogDescription className="sr-only">The screenshot sent with the voice note.</DialogDescription>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="The screenshot Meena sent, enlarged." className="mx-auto max-h-[72dvh] w-auto rounded-lg" />
      </DialogContent>
    </Dialog>
  );
}
