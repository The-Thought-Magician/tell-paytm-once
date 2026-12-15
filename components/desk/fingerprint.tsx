"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Fingerprint({ hash }: { hash: string }) {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    void navigator.clipboard.writeText(hash).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t-2 border-navy/15 pt-2 text-sm">
      <p className="min-w-0 flex-1 basis-60 leading-snug">
        <span className="font-bold">Case fingerprint:</span> changes if anything is edited.
        <code className="mt-0.5 block break-all font-mono text-xs text-navy/80">{hash}</code>
      </p>
      <Button variant="outline" onClick={copy} aria-label="Copy the case fingerprint" className="px-3 text-sm">
        {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
