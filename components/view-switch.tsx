import { cn } from "@/lib/cn";

export type Side = "phone" | "desk";

interface ViewSwitchProps {
  view: Side;
  dot: Record<Side, boolean>;
  onPick: (side: Side) => void;
}

const OPTIONS: { side: Side; label: string }[] = [
  { side: "phone", label: "Meena's phone" },
  { side: "desk", label: "Staff desk" },
];

export function ViewSwitch({ view, dot, onPick }: ViewSwitchProps) {
  return (
    <nav aria-label="Choose a side" className="area-switch on-navy grid grid-cols-2 gap-2 bg-navy p-2 desk:hidden">
      {OPTIONS.map(({ side, label }) => (
        <button
          key={side}
          type="button"
          aria-pressed={view === side}
          onClick={() => onPick(side)}
          className={cn(
            "relative min-h-12 cursor-pointer rounded-lg text-base font-medium",
            view === side ? "bg-sky text-navy" : "text-white",
          )}
        >
          {label}
          {dot[side] ? (
            <>
              <span aria-hidden className="absolute right-3 top-2.5 size-3 rounded-full bg-sky ring-2 ring-navy" />
              <span className="sr-only">, something new</span>
            </>
          ) : null}
        </button>
      ))}
    </nav>
  );
}
