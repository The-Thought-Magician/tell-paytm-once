export type Block =
  | { kind: "banner"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "para"; text: string }
  | { kind: "pairs"; rows: [string, string][] }
  | { kind: "list"; items: string[] };

const PAIR = /^([^:]{2,28}): (.+)$/;
const ITEM = /^\d+\.\s+(.+)$/;

export function parseReport(text: string): Block[] {
  const out: Block[] = [];
  const push = (b: Block): void => {
    const last = out[out.length - 1];
    if (b.kind === "pairs" && last?.kind === "pairs") last.rows.push(...b.rows);
    else if (b.kind === "list" && last?.kind === "list") last.items.push(...b.items);
    else out.push(b);
  };
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  lines.forEach((line, i) => {
    const item = ITEM.exec(line);
    const pair = PAIR.exec(line);
    if (i === 0) push({ kind: "banner", text: line.replace("SIMULATED, NOT SENT", "Simulated, not sent") });
    else if (line.endsWith(":")) push({ kind: "heading", text: line.slice(0, -1) });
    else if (item) push({ kind: "list", items: [item[1]] });
    else if (pair) push({ kind: "pairs", rows: [[pair[1], pair[2]]] });
    else push({ kind: "para", text: line });
  });
  return out;
}
