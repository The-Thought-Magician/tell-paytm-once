"use client";

import { createContext, useContext } from "react";
import { cn } from "@/lib/cn";

export const EnglishContext = createContext(false);

interface BiProps {
  hi: string;
  en: string;
  className?: string;
  hiClass?: string;
  enClass?: string;
  always?: boolean;
}

export function Bi({ hi, en, className, hiClass, enClass, always }: BiProps) {
  const show = useContext(EnglishContext) || always;
  return (
    <div className={className}>
      <p lang="hi-Latn" className={cn("text-base leading-relaxed", hiClass)}>
        {hi}
      </p>
      {show ? (
        <p lang="en" className={cn("mt-0.5 text-sm leading-snug opacity-70", enClass)}>
          {en}
        </p>
      ) : null}
    </div>
  );
}

export function Dual({ hi, en, hiClass }: { hi: string; en: string; hiClass?: string }) {
  const show = useContext(EnglishContext);
  return (
    <span className="flex flex-col items-center">
      <span lang="hi-Latn" className={hiClass}>
        {hi}
      </span>
      {show ? (
        <span lang="en" className="text-sm font-normal leading-snug opacity-80">
          {en}
        </span>
      ) : null}
    </span>
  );
}

export function Pair({ hi, en }: { hi: string; en: string }) {
  const show = useContext(EnglishContext);
  return (
    <>
      <span lang="hi-Latn">{hi}</span>
      {show ? (
        <span lang="en" className="font-normal opacity-70">
          {" / "}
          {en}
        </span>
      ) : null}
    </>
  );
}

export function EnglishLine({ children }: { children: React.ReactNode }) {
  const show = useContext(EnglishContext);
  return show ? (
    <p lang="en" className="text-sm leading-snug opacity-70">
      {children}
    </p>
  ) : null;
}
