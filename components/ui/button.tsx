import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const button = cva(
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-base font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
  {
    variants: {
      variant: {
        solid: "bg-navy text-white hover:bg-navy/90",
        outline: "border border-navy/50 bg-transparent text-navy hover:bg-navy/10",
        inverse: "bg-white text-navy hover:bg-tint",
        ghost: "text-navy hover:bg-navy/10",
      },
      size: {
        md: "",
        lg: "min-h-14 px-6 text-lg",
        icon: "size-11 px-0",
      },
    },
    defaultVariants: { variant: "solid", size: "md" },
  },
);

type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof button>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(button({ variant, size }), className)} {...props} />;
}
