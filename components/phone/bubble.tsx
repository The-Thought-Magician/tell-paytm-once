"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/cn";

interface BubbleProps {
  from: "bot" | "meena";
  children: React.ReactNode;
  className?: string;
}

export function Bubble({ from, children, className }: BubbleProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "max-w-[86%] rounded-2xl px-3.5 py-2 shadow-[0_1px_1px_rgb(0_36_107/0.12)]",
        from === "bot" ? "self-start rounded-tl-sm bg-white" : "self-end rounded-tr-sm bg-navy text-white",
        className,
      )}
    >
      {children}
    </motion.div>
  );
}
