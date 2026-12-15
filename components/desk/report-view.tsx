import { parseReport } from "@/lib/report";

export function ReportView({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed">
      {parseReport(text).map((b, i) => {
        if (b.kind === "banner") return <p key={i} className="rounded-lg bg-tint px-3 py-2 text-sm font-bold">{b.text}</p>;
        if (b.kind === "heading") return <h4 key={i} className="pt-1 text-base font-extrabold">{b.text}</h4>;
        if (b.kind === "para") return <p key={i} lang={/[ऀ-ॿ]/.test(b.text) ? "hi" : "en"}>{b.text}</p>;
        if (b.kind === "list") {
          return (
            <ol key={i} className="list-decimal space-y-1.5 pl-6">
              {b.items.map((it) => <li key={it}>{it}</li>)}
            </ol>
          );
        }
        return (
          <dl key={i} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-4 gap-y-1">
            {b.rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-bold">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        );
      })}
    </div>
  );
}
