// Tell Paytm once: front end. Plain ES module, no libraries.
// Every API value goes in with textContent. Never innerHTML.

const $ = (id) => document.getElementById(id);

const KINDS = {
  listen: "Heard", fetch: "Lookup", ask: "Asked", answer: "Answered",
  submit: "Proposed", reject: "Rejected by code", accept: "Accepted", error: "Error",
};
const SOURCES = { record: "Record", voice: "Voice note", screenshot: "Screenshot" };
const ROUTES = {
  fraud_report: ["Fraud report", ""],
  merchant_refund: ["Refund request to the shop", "This is a refund request to the shop, not a fraud report."],
  staff_review: ["Staff review", "A person will read this case."],
};
const STEP_OF = { investigating: 1, waiting_customer: 1, confirm: 2, staff: 3, done: 4, failed: 1 };
const ACTIVE = new Set(["investigating", "waiting_customer", "confirm", "staff"]);

const state = {
  config: null, caseId: null, runId: null, run: null, gen: 0, timer: null,
  shown: new Map(),        // trace n -> li
  askKey: null, built: new Set(), lastScreen: null, busy: false,
  own: { audioB64: null, audioUrl: null, imageB64: null, imageMime: null, imageUrl: null },
  rec: null, released: false,
};

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kids) if (k != null) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
const str = (v) => (v == null ? "" : typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v));

// ---------- errors and API ----------
function showError(msg) { $("error-text").textContent = msg; $("error").hidden = false; }
function clearError() { $("error").hidden = true; }
$("btn-error-close").addEventListener("click", clearError);

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach the server. Check that it is running, then try again.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* not json */ }
  if (!res.ok) {
    const why = data && (data.error || data.message || data.detail);
    throw new Error(why ? `The server said: ${str(why)}` : `The server returned an error (${res.status}). Try again.`);
  }
  return data;
}

// ---------- screens ----------
const SCREENS = ["tell", "investigate", "confirm", "approve", "track"];
function showScreen(name, stepIndex) {
  for (const s of SCREENS) $("screen-" + s).hidden = s !== name;
  document.querySelectorAll("#steps li").forEach((li, i) => {
    li.classList.toggle("current", i === stepIndex);
    li.classList.toggle("done", i < stepIndex);
    if (i === stepIndex) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
  if (state.lastScreen !== name) {
    state.lastScreen = name;
    $("h-" + { tell: "tell", investigate: "inv", confirm: "conf", approve: "app", track: "track" }[name]).focus({ preventScroll: false });
  }
}

// ---------- config and tell screen ----------
async function init() {
  showScreen("tell", 0);
  try {
    state.config = await api("/api/config");
  } catch (e) {
    showError(e.message);
    return;
  }
  const c = state.config;
  $("sim-date").textContent = c.now ? formatNow(c.now) : "unknown";
  if (c.disclaimer) $("disclaimer").textContent = c.disclaimer;
  const box = $("cases");
  for (const cs of c.cases || []) {
    const b = h("button", { type: "button", id: "case-" + cs.id, "aria-pressed": "false" }, str(cs.title));
    b.addEventListener("click", () => pickCase(cs.id));
    box.append(b);
  }
  if (!c.live) {
    $("mode-live").disabled = true;
    $("btn-record").disabled = true;
    $("own-audio-file").disabled = true;
    $("own-image-file").disabled = true;
    const r = $("live-reason");
    r.textContent = "Live is off because no Gemini key is set on the server.";
    r.hidden = false;
  }
  if (c.cases && c.cases.length) pickCase(c.cases[0].id);
}

function formatNow(iso) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  return m ? `${m[1]} ${m[2]} IST` : iso;
}

function pickCase(id) {
  state.caseId = id;
  document.querySelectorAll("#cases button").forEach((b) => b.setAttribute("aria-pressed", String(b.id === "case-" + id)));
  const a = $("tell-audio");
  a.src = `/api/cases/${encodeURIComponent(id)}/voice.wav`;
  $("tell-shot").src = `/api/cases/${encodeURIComponent(id)}/screenshot.png`;
}

function mode() { return $("mode-live").checked ? "live" : "replay"; }

document.querySelectorAll("input[name=mode]").forEach((r) => r.addEventListener("change", () => {
  if (mode() === "replay") $("own").open = false;
}));

$("btn-start").addEventListener("click", startRun);

async function startRun() {
  clearError();
  const m = mode();
  let body;
  const useOwn = m === "live" && state.own.audioB64 && state.own.imageB64;
  if (useOwn) {
    body = { mode: "live", audio_b64: state.own.audioB64, audio_mime: "audio/wav", image_b64: state.own.imageB64, image_mime: state.own.imageMime };
  } else {
    if (!state.caseId) { showError("Pick a sample case first."); return; }
    if (m === "live" && (state.own.audioB64 || state.own.imageB64)) {
      showError("To use your own files, add both a voice note and a screenshot. Or clear them to run the sample case.");
      return;
    }
    body = { case: state.caseId, mode: m };
  }
  const btn = $("btn-start");
  btn.disabled = true;
  try {
    const r = await api("/api/runs", body);
    beginRun(r.run_id, useOwn);
  } catch (e) {
    showError(e.message + " You can press Start to try again.");
  } finally {
    btn.disabled = false;
  }
}

function beginRun(runId, useOwn) {
  stopPolling();
  state.gen++;
  state.released = false;
  state.runId = runId; state.run = null; state.shown.clear(); state.askKey = null; state.built.clear();
  $("trace").replaceChildren();
  $("ask-box").hidden = true; $("failed-box").hidden = true; $("wrong-box").hidden = true;
  $("answer-text").value = "";
  $("inv-status").textContent = "Starting.";
  if (useOwn) { $("inv-audio").src = state.own.audioUrl; $("inv-shot").src = state.own.imageUrl; }
  else {
    $("inv-audio").src = `/api/cases/${encodeURIComponent(state.caseId)}/voice.wav`;
    $("inv-shot").src = `/api/cases/${encodeURIComponent(state.caseId)}/screenshot.png`;
  }
  $("replay-note").hidden = mode() !== "replay";
  showScreen("investigate", 1);
  poll(state.gen);
}

// ---------- polling ----------
function stopPolling() { if (state.timer) { clearTimeout(state.timer); state.timer = null; } }

async function poll(gen) {
  if (gen !== state.gen) return;
  let ok = true;
  try {
    const run = await api(`/api/runs/${encodeURIComponent(state.runId)}`);
    if (gen !== state.gen) return;
    clearPollError();
    render(run);
    if (!ACTIVE.has(run.status)) return;
  } catch (e) {
    if (gen !== state.gen) return;
    ok = false;
    showError(e.message + " Still trying every second.");
    state.pollErr = true;
  }
  state.timer = setTimeout(() => poll(gen), 1000);
  return ok;
}
function clearPollError() { if (state.pollErr) { state.pollErr = false; clearError(); } }

async function refreshNow() {
  stopPolling();
  await poll(state.gen);
}

// ---------- render ----------
function render(run) {
  state.run = run;
  if (run.mode) $("replay-note").hidden = run.mode !== "replay";
  const st = run.status;
  const step = STEP_OF[st] ?? 1;
  const finished = st === "confirm" || st === "staff" || st === "done";
  if (finished && state.lastScreen === "investigate" && !state.released) {
    showScreen("investigate", 1); renderInvestigate(run); return;
  }
  if (st === "confirm") { showScreen("confirm", step); buildConfirm(run); }
  else if (st === "staff") { showScreen("approve", step); buildApprove(run); }
  else if (st === "done") { showScreen("track", step); buildTrack(run); }
  else { showScreen("investigate", step); renderInvestigate(run); }
}

const STATUS_TEXT = {
  investigating: "The AI is reading your voice note and the records.",
  waiting_customer: "Waiting for your answer.",
  failed: "The run stopped.",
};

function checkLines(checks) {
  const ul = h("ul", { class: "check-lines" });
  for (const c of checks) ul.append(h("li", {}, (c.ok ? "✓ " : "✗ ") + str(c.label) + ": " + str(c.detail)));
  return ul;
}

function recordLines(record) {
  const box = h("div", { class: "record-lines" });
  for (const [k, v] of Object.entries(record)) box.append(h("div", {}, `${k}: ${v === null ? "none" : str(v)}`));
  return h("details", { class: "record" }, h("summary", {}, "Record"), box);
}

function traceItem(it) {
  const li = h("li", { class: "k-" + it.kind });
  const d = it.detail && typeof it.detail === "object" ? it.detail : null;
  li.append(h("span", { class: "kind" }, KINDS[it.kind] || "Note"));
  const text = str(it.text);
  if (d && d.lang) {
    const cut = text.indexOf(": ");
    li.append(h("span", { class: "text" }, text.slice(0, cut + 2)), h("span", { class: "text", lang: d.lang }, text.slice(cut + 2)));
  } else {
    li.append(h("span", { class: "text" }, text));
  }
  if (it.kind === "ask" && d && d.question_hi) li.append(h("span", { class: "detail", lang: "hi" }, str(d.question_hi)));
  if (d && Array.isArray(d.checks)) li.append(checkLines(d.checks));
  else if (it.kind === "fetch" && d) li.append(recordLines(d));
  return li;
}

function renderInvestigate(run) {
  const finished = ["confirm", "staff", "done"].includes(run.status);
  $("finished-box").hidden = !finished;
  $("h-inv").textContent = finished ? "Investigation done" : "Investigating";
  $("inv-status").textContent = finished ? "" : STATUS_TEXT[run.status] || "";
  const list = $("trace");
  for (const it of run.trace || []) {
    if (state.shown.has(it.n)) continue;
    const li = traceItem(it);
    list.append(li);
    state.shown.set(it.n, li);
    list.scrollTop = list.scrollHeight;
  }
  // question
  const box = $("ask-box");
  if (run.status === "waiting_customer") {
    const q = run.question;
    const hi = q && typeof q === "object" ? (q.question_hi || q.hi || "") : "";
    const en = q && typeof q === "object" ? (q.question_en || q.en || "") : str(q);
    const sug = (q && typeof q === "object" && q.suggested_answer) || run.suggested_answer || "";
    const key = hi + "|" + en;
    if (state.askKey !== key) {
      state.askKey = key;
      $("ask-hi").textContent = hi; $("ask-hi").hidden = !hi;
      $("ask-en").textContent = en;
      $("answer-text").value = sug;
      $("btn-answer").disabled = false;
    }
    box.hidden = false;
  } else {
    box.hidden = true; state.askKey = null;
  }
  const fb = $("failed-box");
  if (run.status === "failed") {
    const last = (run.trace || []).filter((t) => t.kind === "error").pop();
    $("failed-text").textContent = "This run failed" + (last ? ": " + str(last.text) : ".") + " You can start another case.";
    if (!state.built.has("failed")) {
      state.built.add("failed");
      const again = h("button", { type: "button", class: "primary", id: "btn-again-failed" }, "Start another case");
      again.addEventListener("click", resetToTell);
      fb.append(again);
    }
    fb.hidden = false;
  } else fb.hidden = true;
}

$("btn-see-findings").addEventListener("click", () => {
  state.released = true;
  if (state.run) render(state.run);
});

function fillTrace(id, run) {
  $(id).replaceChildren(...(run.trace || []).map(traceItem));
}

$("ask-box").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("answer-text").value.trim();
  if (!text) { showError("Type an answer first."); $("answer-text").focus(); return; }
  clearError();
  $("btn-answer").disabled = true;
  try {
    await api(`/api/runs/${encodeURIComponent(state.runId)}/answer`, { text });
    $("ask-box").hidden = true; state.askKey = null;
    await refreshNow();
  } catch (err) {
    showError(err.message + " Press Send answer to try again.");
    $("btn-answer").disabled = false;
  }
});

// ---------- confirm ----------
function buildCategory(plain, evidence) {
  $("category-box").hidden = !plain || typeof plain !== "object";
  if ($("category-box").hidden) return;
  const ev = evidence && typeof evidence === "object" ? evidence : null;
  $("cat-hi").textContent = str(plain.hi);
  $("cat-en").textContent = str(plain.en);
  $("why-hi").textContent = str(ev && ev.why_hi);
  $("why-en").textContent = str(ev && ev.why_en);
  $("why-quote").textContent = ev ? str(ev.quote) : "";
  $("why-basis").textContent = ev ? "(" + (SOURCES[ev.source] || str(ev.source)).toLowerCase() + ")" : "";
}

function buildConfirm(run) {
  const key = run.id + ":confirm";
  if (state.built.has(key)) return;
  state.built.add(key);
  fillTrace("how-conf", run);
  const f = run.findings || {};
  $("sum-hi").textContent = str(f.summary_hi);
  $("sum-en").textContent = str(f.summary_en);
  buildCategory(run.category_plain, f.category_evidence);
  const facts = $("facts"); facts.replaceChildren();
  for (const x of Array.isArray(f.facts) ? f.facts : []) {
    if (!x || typeof x !== "object") continue;
    const li = h("li");
    li.append(h("span", {}, str(x.text_en || x.text)));
    if (x.text_hi) li.append(h("span", { class: "hi", lang: "hi" }, str(x.text_hi)));
    const src = (SOURCES[x.source] || str(x.source)) + (x.ref ? ", " + str(x.ref) : "") + (x.quote ? ": " + str(x.quote) : "");
    li.append(h("span", { class: "src" }, "Source: " + src));
    facts.append(li);
  }
  const checks = $("checks"); checks.replaceChildren();
  for (const c of run.checks || []) {
    const li = h("li", { class: c.ok ? "pass" : "fail" });
    li.append(h("span", { class: "res" }, c.ok ? "✓ Passed" : "✗ Failed"), h("span", {}, str(c.label || c.id)));
    if (c.detail) li.append(h("span", { class: "detail" }, str(c.detail)));
    checks.append(li);
  }
  $("test-results").replaceChildren();
  $("wrong-box").hidden = true; $("wrong-note").value = "";
  $("btn-confirm").disabled = false; $("btn-wrong").disabled = false;
}

$("btn-confirm").addEventListener("click", () => act("confirm", { ok: true }, ["btn-confirm", "btn-wrong", "btn-wrong-send"]));
$("btn-wrong").addEventListener("click", () => { $("wrong-box").hidden = false; $("wrong-note").focus(); });
$("btn-wrong-send").addEventListener("click", () => {
  const note = $("wrong-note").value.trim();
  if (!note) { showError("Write a short note about what is wrong."); $("wrong-note").focus(); return; }
  act("confirm", { ok: false, note }, ["btn-confirm", "btn-wrong", "btn-wrong-send"]);
});

$("btn-test-checks").addEventListener("click", async () => {
  clearError();
  const btn = $("btn-test-checks");
  btn.disabled = true;
  try {
    const data = await api(`/api/runs/${encodeURIComponent(state.runId)}/test-checks`, {});
    const out = $("test-results"); out.replaceChildren();
    for (const t of data.tests || []) {
      const failed = (t.checks || []).filter((c) => !c.ok);
      const li = h("li", { class: failed.length ? "rejected" : "not-rejected" },
        h("strong", {}, str(t.title)),
        h("span", { class: "claim" }, "False claim: " + str(t.changed)),
        h("span", { class: "verdict" }, failed.length ? "Rejected by code" : "Not rejected"));
      if (failed.length) li.append(checkLines(failed));
      out.append(li);
    }
  } catch (e) {
    showError(e.message + " You can press the button again.");
  } finally {
    btn.disabled = false;
  }
});

async function act(path, body, ids) {
  clearError();
  ids.forEach((i) => ($(i).disabled = true));
  try {
    await api(`/api/runs/${encodeURIComponent(state.runId)}/${path}`, body);
    await refreshNow();
  } catch (e) {
    showError(e.message + " You can press the button again.");
  } finally {
    ids.forEach((i) => ($(i).disabled = false));
  }
}

// ---------- approve ----------
function findComp(run) {
  const r = run.route;
  const cand = [run.compensation, r && typeof r === "object" ? r.compensation : null, run.reports && run.reports.compensation];
  for (const c of cand) if (c) return typeof c === "string" ? c : c.wording || c.text || str(c);
  return "";
}

function buildApprove(run) {
  const key = run.id + ":approve";
  if (state.built.has(key)) return;
  state.built.add(key);
  fillTrace("how-app", run);
  const r = run.route;
  const code = r && typeof r === "object" ? r.route || r.id : r;
  const known = ROUTES[code];
  $("route-name").textContent = (r && typeof r === "object" && r.label) || (known ? known[0] : str(code));
  let words = (r && typeof r === "object" && (r.wording || r.text)) || (known ? known[1] : "");
  if (!words && code === "fraud_report") {
    const cat = run.findings && run.findings.category;
    words = cat === "deception"
      ? "RBI's definition does not clearly cover this. Report it now; the bank decides."
      : "Fits RBI's definition of a fraudulent transaction. The bank decides.";
  }
  $("route-text").textContent = words;
  const comp = findComp(run);
  $("comp-text").textContent = comp; $("comp-box").hidden = !comp;
  const box = $("reports"); box.replaceChildren();
  const titles = { bank: "Report to the bank", cyber: "Report to 1930", merchant: "Refund request to the shop" };
  for (const [k, v] of Object.entries(run.reports || {})) {
    if (k === "compensation" || typeof v !== "string") continue;
    const pre = h("pre", { tabindex: 0 }, v);
    const wrap = h("div", {}, h("h4", {}, titles[k] || k), pre);
    box.append(wrap);
  }
  if (!box.children.length) box.append(h("p", { class: "hint" }, "No report is prepared for this route."));
  $("btn-approve").disabled = false; $("btn-reject").disabled = false;
}

function reviewer() { return $("reviewer").value.trim() || "Demo reviewer"; }
$("btn-approve").addEventListener("click", () => act("approve", { reviewer: reviewer(), ok: true }, ["btn-approve", "btn-reject"]));
$("btn-reject").addEventListener("click", () => act("approve", { reviewer: reviewer(), ok: false }, ["btn-approve", "btn-reject"]));

// ---------- track ----------
function buildTrack(run) {
  const key = run.id + ":track";
  if (state.built.has(key)) return;
  state.built.add(key);
  fillTrace("how-track", run);
  const tbl = $("tracker");
  tbl.setAttribute("role", "table");
  tbl.tHead.setAttribute("role", "rowgroup");
  for (const tr of tbl.tHead.rows) { tr.setAttribute("role", "row"); for (const th of tr.cells) th.setAttribute("role", "columnheader"); }
  const body = tbl.tBodies[0]; body.setAttribute("role", "rowgroup"); body.replaceChildren();
  for (const t of run.tracker || []) {
    const due = str(t.due).slice(0, 10);
    const cell = (label, text) => h("td", { role: "cell", "data-label": label }, text);
    body.append(h("tr", { role: "row" },
      cell("Item", str(t.label)), cell("Reference", str(t.ref)), cell("Due", due),
      cell("Days left", t.days_left == null ? "" : str(t.days_left)), cell("State", str(t.state))));
  }
  const full = str(run.case_hash);
  const hash = $("hash");
  hash.textContent = full.length > 20 ? full.slice(0, 10) + "…" + full.slice(-8) : full;
  hash.title = full;
  hash.setAttribute("aria-label", "Case hash " + full);
  $("copy-note").textContent = "";
}

$("btn-copy").addEventListener("click", async () => {
  const full = (state.run && state.run.case_hash) || "";
  try {
    await navigator.clipboard.writeText(full);
    $("copy-note").textContent = "Copied the full hash.";
  } catch {
    const range = document.createRange(); range.selectNodeContents($("hash"));
    $("copy-note").textContent = "Could not copy. Hover the hash to read it in full: " + full;
  }
});

$("btn-again").addEventListener("click", resetToTell);
function resetToTell() {
  stopPolling(); state.gen++; state.runId = null; state.run = null;
  clearError(); $("replay-note").hidden = true;
  showScreen("tell", 0);
}

// ---------- own files ----------
function b64(buf) {
  let s = ""; const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}

async function toWav16k(arrayBuf) {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  let decoded;
  try { decoded = await ctx.decodeAudioData(arrayBuf); } finally { ctx.close(); }
  const n = Math.max(1, Math.ceil(decoded.duration * 16000));
  const off = new OfflineAudioContext(1, n, 16000);
  const src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const out = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + out.length * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + out.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, out.length * 2, true);
  for (let i = 0; i < out.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 0x7fff, true);
  return buf;
}

async function setOwnAudio(arrayBuf) {
  const wav = await toWav16k(arrayBuf);
  state.own.audioB64 = b64(wav);
  if (state.own.audioUrl) URL.revokeObjectURL(state.own.audioUrl);
  state.own.audioUrl = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
  const a = $("own-audio"); a.src = state.own.audioUrl; a.hidden = false;
}

$("own-audio-file").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  $("record-status").textContent = "Reading the file.";
  try { await setOwnAudio(await f.arrayBuffer()); $("record-status").textContent = "Audio ready (16 kHz mono WAV)."; }
  catch { state.own.audioB64 = null; $("record-status").textContent = ""; showError("This browser could not read that audio file. Try a WAV or MP3 file."); }
});

$("own-image-file").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  state.own.imageB64 = b64(await f.arrayBuffer());
  state.own.imageMime = f.type || "image/png";
  if (state.own.imageUrl) URL.revokeObjectURL(state.own.imageUrl);
  state.own.imageUrl = URL.createObjectURL(f);
  const im = $("own-shot"); im.src = state.own.imageUrl; im.hidden = false;
});

$("btn-record").addEventListener("click", async () => {
  clearError();
  if (!navigator.mediaDevices || !window.MediaRecorder) { showError("This browser cannot record. Choose an audio file instead."); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (ev) => chunks.push(ev.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      $("record-status").textContent = "Converting.";
      try { await setOwnAudio(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer()); $("record-status").textContent = "Recording ready (16 kHz mono WAV)."; }
      catch { $("record-status").textContent = ""; showError("Could not use that recording. Try again or choose a file."); }
    };
    rec.start(); state.rec = rec;
    $("btn-record").disabled = true; $("btn-record-stop").disabled = false;
    $("record-status").textContent = "Recording. Press Stop when done.";
  } catch {
    showError("Could not use the microphone. Allow it in the browser, or choose an audio file instead.");
  }
});
$("btn-record-stop").addEventListener("click", () => {
  if (state.rec && state.rec.state !== "inactive") state.rec.stop();
  $("btn-record").disabled = !(state.config && state.config.live); $("btn-record-stop").disabled = true;
});
$("btn-clear-own").addEventListener("click", () => {
  for (const u of [state.own.audioUrl, state.own.imageUrl]) if (u) URL.revokeObjectURL(u);
  state.own = { audioB64: null, audioUrl: null, imageB64: null, imageMime: null, imageUrl: null };
  $("own-audio").hidden = true; $("own-shot").hidden = true; $("own-audio").removeAttribute("src"); $("own-shot").removeAttribute("src");
  $("own-audio-file").value = ""; $("own-image-file").value = ""; $("record-status").textContent = "";
});

init();
