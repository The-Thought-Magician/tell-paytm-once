import { cn } from "@/lib/cn";

interface BiProps {
  hi: string;
  en: string;
  className?: string;
  hiClass?: string;
  enClass?: string;
}

export function Bi({ hi, en, className, hiClass, enClass }: BiProps) {
  return (
    <div className={className}>
      <p lang="hi-Latn" className={cn("text-base font-semibold leading-[1.7]", hiClass)}>
        {hi}
      </p>
      <p lang="en" className={cn("text-sm leading-snug opacity-85", enClass)}>
        {en}
      </p>
    </div>
  );
}
