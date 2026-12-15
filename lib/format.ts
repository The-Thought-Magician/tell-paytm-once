const EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const HI = ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];

function parts(iso: string): { y: string; m: number; d: number } {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return { y, m: Number(m) - 1, d: Number(d) };
}

export function inr(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

export function dayEn(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${d} ${EN[m]} ${y}`;
}

export function dayHi(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${d} ${HI[m]} ${y}`;
}

export function dayShortEn(iso: string): string {
  const { m, d } = parts(iso);
  return `${d} ${EN[m].slice(0, 3)}`;
}

export function clock(iso: string): string {
  const h = Number(iso.slice(11, 13));
  const min = iso.slice(14, 16);
  return `${h % 12 || 12}:${min} ${h < 12 ? "am" : "pm"}`;
}

export function sentence(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function stamp(iso: string): string {
  return `${dayEn(iso)}, ${clock(iso)}`;
}

export function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function has(s: string | null | undefined): s is string {
  return typeof s === "string" && s.trim() !== "";
}
