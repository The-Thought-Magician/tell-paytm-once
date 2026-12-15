import type { Check, Run, TraceItem } from "./engine/types";
import { CHECK_ORDER } from "./plain";

export function checksOf(item: TraceItem): Check[] {
  const list = item.detail?.checks;
  if (!Array.isArray(list)) return [];
  return list.flatMap((c) => {
    if (c && typeof c === "object" && !Array.isArray(c) && typeof c.id === "string" && typeof c.ok === "boolean") {
      return [{ id: c.id, ok: c.ok, label: typeof c.label === "string" ? c.label : c.id, detail: typeof c.detail === "string" ? c.detail : "" }];
    }
    return [];
  });
}

export function rowIds(shown: TraceItem[], run: Run | null): string[] {
  const accept = shown.find((t) => t.kind === "accept");
  const ids = accept ? checksOf(accept).map((c) => c.id) : [];
  if (ids.length > 0) return ids;
  return run && run.checks.length > 0 ? run.checks.map((c) => c.id) : CHECK_ORDER;
}

export function cleared(run: Run | null, settled: boolean, passed: number, total: number): boolean {
  return settled && run !== null && run.status !== "failed" && run.checks.length > 0 && run.checks.every((c) => c.ok) && passed >= total;
}

const START = /^(You made a payment of [^ ]+ to|You paid [^ ]+ to)/;

export function belief(summary: string): string {
  const first = summary.split(". ")[0].replace(/\.$/, "");
  const swapped = START.test(first) ? first.replace(START, "Meena Devi paid") : first.replace(/^You /, "Meena Devi ");
  const third = swapped
    .replace(/\byour\b/g, "her")
    .replace(/\byou were\b/g, "she was")
    .replace(/\b(to|for|from|with|at|by|told|asked|threatened|called|scared|forced|tricked|convinced|owed|gave|sent) you\b/g, "$1 her")
    .replace(/\byou\b/g, "she");
  return `${third}.`;
}
