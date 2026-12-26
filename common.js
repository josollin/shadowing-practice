/* 학생 사이트와 검토실이 함께 쓰는 코드 */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DEMO = !CONFIG.SCRIPT_URL;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const mmss = t => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
const uid = () => Math.random().toString(36).slice(2, 9);
function toast(m) { document.querySelectorAll(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = m; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); }

async function callServer(body) {
  if (DEMO) return demoServer(body);
  let r, late = false; const stop = new AbortController(), timer = setTimeout(() => { late = true; stop.abort(); }, 240000); // 4분이 지나면 그만 기다려요
  try { r = await fetch(CONFIG.SCRIPT_URL, { signal: stop.signal, method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) }); }
  catch (e) { clearTimeout(timer); if (late) throw new Error("서버가 4분 넘게 답하지 않아요."); throw new Error("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요."); }
  let j; try { j = await r.json(); } catch (e) { if (late) throw new Error("서버가 4분 넘게 답하지 않아요."); throw new Error("서버 응답을 읽지 못했어요. 잠시 후 다시 해 주세요."); }
  finally { clearTimeout(timer); }
  if (!j.ok) throw new Error(j.error || "오류가 났어요.");
  return j;
}

/* ── 녹음 보관 (새로고침해도 남도록 브라우저 안에 저장) ── */
const mem = {};
const DB = {
  open() { return this.p ||= new Promise((ok, no) => { const q = indexedDB.open("ws-shadowing", 1); q.onupgradeneeded = () => q.result.createObjectStore("a"); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); },
  async run(mode, f) { const db = await this.open(); return new Promise((ok, no) => { const q = f(db.transaction("a", mode).objectStore("a")); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); },
  async set(k, b) { mem[k] = b; try { await this.run("readwrite", s => s.put(b, k)); } catch (e) { } },
  async get(k) { if (mem[k]) return mem[k]; try { return await this.run("readonly", s => s.get(k)); } catch (e) { return null; } }
};
const toB64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(blob); });
const fromB64 = (b, type) => new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type });

/* ── 문장 비교 ── */
const NUM = {}; "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").forEach((w, i) => NUM[w] = String(i));
"thirty forty fifty sixty seventy eighty ninety".split(" ").forEach((w, i) => NUM[w] = String((i + 3) * 10));
const FIX = { "can't": "can not", cannot: "can not", "won't": "will not", "shan't": "shall not", gonna: "going to", wanna: "want to", gotta: "got to", "let's": "let us", ok: "okay", colour: "color", favourite: "favorite", centre: "center", realise: "realize", travelling: "traveling", programme: "program", "o'clock": "oclock", "%": "percent", mr: "mister", dr: "doctor" };
/* 아포스트로피를 빼고 쓴 경우 (its, were, well처럼 다른 단어가 되는 것은 제외) */
"do does did is are was were have has had would could should".split(" ").forEach(v => FIX[v + "nt"] = v + " not");
Object.assign(FIX, { cant: "can not", im: "i am", ive: "i have", youre: "you are", theyre: "they are", youve: "you have", theyve: "they have", thats: "that 's", whats: "what 's", theres: "there 's" });
function norms(w) {
  w = w.toLowerCase().replace(/[‘’`´]/g, "'").replace(/%/g, " percent").replace(/(\d),(?=\d)/g, "$1").replace(/[^a-z0-9'. ]/g, "").replace(/^['.]+|['.]+$/g, "").replace(/([a-z])\./g, "$1");
  if (!w) return [];
  if (FIX[w]) return FIX[w].split(" ");
  w = w.replace(/n't$/, " not").replace(/'m$/, " am").replace(/'re$/, " are").replace(/'ve$/, " have").replace(/'ll$/, " will").replace(/'(s|d)$/, " '$1");
  return w.split(" ").filter(Boolean).map(x => NUM[x] || x);
}
const words = s => String(s || "").replace(/[—–-]/g, " ").split(/\s+/).map(w => ({ w, n: norms(w) })).filter(x => x.n.length);
const LOOSE = { "'s": ["is", "has"], "'d": ["would", "had"] };
const same = (a, b) => a === b || (LOOSE[a] || []).includes(b) || (LOOSE[b] || []).includes(a);
/* 원문(a)과 학생 문장(b)을 단어 순서대로 맞춰 보기 */
function align(a, b) {
  const A = a.flatMap((x, i) => x.n.map(n => ({ n, i }))), B = b.flatMap((x, i) => x.n.map(n => ({ n, i })));
  const N = A.length, M = B.length, T = Array.from({ length: N + 1 }, () => new Uint16Array(M + 1));
  for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) T[i][j] = same(A[i].n, B[j].n) ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  const pairs = []; let i = 0, j = 0;
  while (i < N && j < M) { if (same(A[i].n, B[j].n) && T[i][j] === T[i + 1][j + 1] + 1) { pairs.push([i++, j++]); } else if (T[i + 1][j] >= T[i][j + 1]) i++; else j++; }
  return { A, B, pairs };
}
function compare(target, said) {
  const a = words(target), b = words(said), { A, B, pairs } = align(a, b);
  const okA = new Set(pairs.map(p => p[0])), okB = new Set(pairs.map(p => p[1]));
  a.forEach((x, i) => x.ok = A.every((t, k) => t.i !== i || okA.has(k)));
  b.forEach((x, i) => x.ok = B.every((t, k) => t.i !== i || okB.has(k)));
  const max = Math.max(A.length, B.length);
  return { a, b, score: max ? Math.round(100 * pairs.length / max) : 0, extra: b.filter(x => !x.ok) };
}
/* mode: full = 원문 공개, blank = 틀린 단어를 빈칸으로, hint = 첫 글자만 */
function diffHtml(c, mode = "full") {
  return `<div class="df" lang="en">` + c.a.map(x => x.ok ? `<span class="y">${esc(x.w)}</span>` : mode === "full" ? `<span class="n">${esc(x.w)}</span>` : `<span class="q">${mode === "hint" ? esc((x.w.match(/[a-z0-9]/i) || [""])[0]) + "…" : "&nbsp;"}</span>`).join("") + `</div>` +
    (c.extra.length ? `<div class="small muted">원문과 다른 단어: <span class="df" style="font-size:inherit">${c.extra.map(x => `<span class="x">${esc(x.w)}</span>`).join("")}</span></div>` : "");
}

/* ── 핵심 표현 ── cut은 문장 속에 실제로 나온 모양, en은 외울 때의 기본형 */
const plain = s => String(s || "").replace(/[‘’]/g, "'");
function findCut(sen, cut) {
  const c = plain(cut).trim(); if (!c) return null;
  const m = plain(sen).match(new RegExp("(^|[^A-Za-z0-9'])(" + c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+") + ")(?![A-Za-z0-9])", "i"));
  return m ? [m.index + m[1].length, m.index + m[0].length] : null;
}
/* 표현이 나온 문장 찾기. 문장을 나누거나 합쳤어도 다시 찾아요 */
function placeOf(x, sents) { const a = sents.find(s => s.id === x.sid); if (a && findCut(a.en, x.cut)) return a; return sents.find(s => findCut(s.en, x.cut)) || null; }
const aroundCut = (s, x, f) => { const [a, b] = findCut(s.en, x.cut); return esc(s.en.slice(0, a)) + f(s.en.slice(a, b)) + esc(s.en.slice(b)); };
const exprOk = (q, t) => compare(q.en, t).score === 100 || compare(q.cut || q.en, t).score === 100;

/* ── 영상 재생기: 유튜브 또는 체험용 읽어 주기 ── */
function ytId(u) { u = String(u || "").trim(); const m = u.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/); return m ? m[1] : /^[\w-]{11}$/.test(u) ? u : ""; }
let ytReady;
function loadYT() {
  return ytReady ||= new Promise((ok, no) => {
    if (window.YT && YT.Player) return ok();
    window.onYouTubeIframeAPIReady = ok;
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = () => { ytReady = null; no(new Error("유튜브를 불러오지 못했어요.")); }; document.head.appendChild(s);
  });
}
class Player {
  constructor(box) { this.box = box; this.run = 0; this.rate = 1; }
  async load(vid) {
    this.vid = vid;
    if (!vid) { this.box.innerHTML = `<div class="tts"><div class="wave">${"<i></i>".repeat(9)}</div><div>체험용 레슨은 영상 대신 음성으로 들려 드려요</div></div>`; return; }
    this.box.innerHTML = "<div></div>"; await loadYT();
    await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error("영상을 불러오는 데 시간이 너무 오래 걸려요.")), 20000);
      this.yt = new YT.Player(this.box.firstChild, { videoId: vid, width: "100%", height: "100%", playerVars: { playsinline: 1, rel: 0, cc_load_policy: 0, origin: location.origin },
        events: { onReady: () => { clearTimeout(t); ok(); }, onError: e => { clearTimeout(t); no(new Error([101, 150].includes(e.data) ? "이 영상은 다른 사이트에서 재생할 수 없게 막혀 있어요. 다른 영상을 골라 주세요." : "영상을 재생할 수 없어요. 링크를 확인해 주세요.")); } } });
    });
  }
  get duration() { return this.yt?.getDuration?.() || 0; }
  /* 유튜브는 재생을 시작해야 길이를 알려 줄 때가 있어서, 소리를 끄고 잠깐 틀었다가 멈춰요 */
  async length() {
    if (!this.yt || this.duration) return this.duration;
    const me = this.run, yt = this.yt; yt.mute?.(); yt.playVideo();
    for (let k = 0; k < 40 && !this.duration && me === this.run; k++) await wait(200);
    if (me === this.run) { yt.pauseVideo(); yt.seekTo(0, true); } yt.unMute?.();
    return this.duration;
  }
  get now() { return this.yt?.getCurrentTime?.() || 0; }
  stop() { this.run++; if (this.yt) this.yt.pauseVideo?.(); else { try { speechSynthesis.cancel(); } catch (e) { } this.box.firstChild?.classList.remove("on"); } }
  /* 문장 하나를 재생하고, 끝까지 재생되면 true */
  async seg(s) {
    this.stop(); const me = this.run;
    if (!this.vid) {
      if (!window.speechSynthesis) { toast("이 브라우저에서는 음성을 들려 드릴 수 없어요."); return false; }
      const el = this.box.firstChild; el.classList.add("on");
      await new Promise(ok => { const u = new SpeechSynthesisUtterance(s.en); u.lang = "en-US"; u.rate = this.rate; const v = speechSynthesis.getVoices().find(v => v.lang === "en-US"); if (v) u.voice = v; u.onend = u.onerror = ok; this.u = u; speechSynthesis.speak(u); setTimeout(ok, 3000 + s.en.length * 130 / this.rate); });
      if (me === this.run) el.classList.remove("on");
      return me === this.run;
    }
    this.yt.setPlaybackRate(this.rate); this.yt.seekTo(Math.max(0, s.s), true); this.yt.playVideo();
    const t0 = Date.now(); let began = false;
    while (me === this.run) {
      await wait(40); const t = this.now, st = this.yt.getPlayerState();
      if (st === 1 && t >= s.s - .6 && t < s.e) began = true;
      if (began && (t >= s.e || st === 0)) { this.yt.pauseVideo(); return true; }
      if (began && st === 2) return false;                         // 학생이 직접 멈춤
      if (!began && Date.now() - t0 > 60000) return false;
    }
    return false;
  }
  playFrom(t) { this.stop(); if (this.yt) { this.yt.setPlaybackRate(this.rate); this.yt.seekTo(t, true); this.yt.playVideo(); } }
}

/* ── 녹음기: 소리 저장 + 받아쓰기 ── */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const Rec = {
  on: false,
  async start(onLevel) {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("이 브라우저에서는 녹음이 안 돼요. 크롬이나 사파리 최신 버전으로 열어 주세요.");
    try { this.st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { throw new Error("마이크를 쓸 수 없어요. 주소창 옆에서 마이크를 허용해 주세요."); }
    const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find(m => MediaRecorder.isTypeSupported(m));
    this.chunks = []; this.text = ""; this.on = true;
    this.mr = new MediaRecorder(this.st, mime ? { mimeType: mime } : undefined);
    this.mr.ondataavailable = e => e.data.size && this.chunks.push(e.data); this.mr.start();
    this.sr = null;
    if (SR) try {
      const r = new SR(); r.lang = "en-US"; r.continuous = true; r.interimResults = true;
      r.onresult = e => { this.text = [...e.results].map(x => x[0].transcript).join(" "); };
      this.srEnd = new Promise(ok => { r.onend = ok; r.onerror = ok; }); r.start(); this.sr = r;
    } catch (e) { }
    const ac = this.ac = new (window.AudioContext || window.webkitAudioContext)(); const an = ac.createAnalyser(); an.fftSize = 512; ac.createMediaStreamSource(this.st).connect(an);
    const buf = new Float32Array(512), tick = () => { if (!this.on) return; an.getFloatTimeDomainData(buf); onLevel(Math.min(1, Math.hypot(...buf) / Math.sqrt(512) * 8)); requestAnimationFrame(tick); }; tick();
  },
  async stop() {
    if (!this.on) return null; this.on = false;
    const done = new Promise(ok => this.mr.onstop = ok); this.mr.stop(); await done;
    if (this.sr) { try { this.sr.stop(); } catch (e) { } await Promise.race([this.srEnd, wait(1800)]); }
    this.st.getTracks().forEach(t => t.stop());
    try {
      const raw = await this.ac.decodeAudioData(await new Blob(this.chunks, { type: this.mr.mimeType }).arrayBuffer());
      const off = new OfflineAudioContext(1, Math.ceil(raw.duration * 16000), 16000), src = off.createBufferSource(); src.buffer = raw; src.connect(off.destination); src.start();
      const pcm = (await off.startRendering()).getChannelData(0);
      return { blob: wav(pcm), voiced: voiced(pcm), text: this.text.trim() };
    } finally { this.ac.close(); }
  }
};
function wav(p) {
  const b = new DataView(new ArrayBuffer(44 + p.length * 2)), str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); b.setUint32(4, 36 + p.length * 2, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, "data"); b.setUint32(40, p.length * 2, true);
  for (let i = 0; i < p.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, p[i])) * 32767, true);
  return new Blob([b.buffer], { type: "audio/wav" });
}
/* 첫소리부터 끝소리까지의 길이(초). 소리가 없으면 0 */
function voiced(p) {
  const f = 320, L = []; for (let i = 0; i + f <= p.length; i += f) { let s = 0; for (let k = 0; k < f; k++) s += p[i + k] ** 2; L.push(Math.sqrt(s / f)); }
  if (!L.length) return 0;
  const sorted = [...L].sort((a, b) => a - b), th = Math.max(.008, Math.min(sorted[Math.floor(L.length * .15)] * 3, sorted[L.length - 1] * .25));
  const a = L.findIndex(x => x > th), z = L.findLastIndex ? L.findLastIndex(x => x > th) : L.length - 1 - [...L].reverse().findIndex(x => x > th);
  return a < 0 ? 0 : (z - a + 1) * .02;
}

/* ── 인쇄 / PDF ── 양식 하나 = 새 페이지에서 시작하는 묶음 하나 */
const SHEETS = [
  ["en", "영어 스크립트", "영어 문장만"], ["both", "영어 + 한글", "문장마다 번역 함께"], ["xl", "핵심 표현 정리", "표현, 뜻, 설명, 예문"],
  ["dic", "받아쓰기 용지", "번호와 빈 줄"], ["wr", "영작 용지", "한글 문장과 빈 줄"], ["xt", "표현 시험지", "뜻 보고 쓰기, 빈칸 채우기"]
];
let picked = ["both"];
function printDialog(L) {
  const list = SHEETS.filter(([k]) => k[0] !== "x" || L.exprs?.length), d = document.createElement("dialog");
  d.innerHTML = `<h2>PDF로 저장하거나 인쇄하기</h2><p class="muted">필요한 것만 고르거나, 전부 합쳐서 한 번에 뽑을 수 있어요.</p>
  <div class="opt">${list.map(([k, n, t]) => `<label><input type="checkbox" value="${k}" ${picked.includes(k) ? "checked" : ""}><span><b>${n}</b><span class="small muted">${t}</span></span></label>`).join("")}</div>
  <div class="row"><button class="btn" data-p="pick"></button><button class="btn o" data-p="all">전부 합쳐서 인쇄 (${list.length}개)</button><button class="btn g" data-p="">닫기</button></div>
  <p class="small muted" style="margin:12px 0 0">PDF 파일이 필요하면 인쇄 창의 프린터 자리에서 ‘PDF로 저장’을 고르세요. 양식마다 새 페이지에서 시작해요.</p>`;
  const now = () => [...d.querySelectorAll("input:checked")].map(x => x.value), go = $("[data-p=pick]", d);
  const upd = () => { go.textContent = `고른 것만 인쇄 (${now().length}개)`; go.disabled = !now().length; }; upd(); d.onchange = upd;
  d.onclose = () => d.remove();
  d.onclick = e => { const b = e.target.closest("[data-p]"); if (!b && e.target !== d) return; const p = b?.dataset.p; if (p === "pick") picked = now(); d.close(); if (p) printSheets(L, p === "all" ? list.map(x => x[0]) : now()); };
  document.body.appendChild(d); d.showModal();
}
function sheetBody(L, k) {
  const line = s => `<div class="ln"></div>`.repeat(Math.max(1, Math.ceil(s.en.length / 62)));
  const li = f => `<ol>${L.sents.map(s => `<li>${f(s)}</li>`).join("")}</ol>`;
  if (k === "en") return li(s => `<div lang="en">${esc(s.en)}</div>`);
  if (k === "both") return li(s => `<div lang="en">${esc(s.en)}</div><div class="pk">${esc(s.ko)}</div>`);
  if (k === "dic") return li(line);
  if (k === "wr") return li(s => `<div>${esc(s.ko)}</div>${line(s)}`);
  if (k === "xl") return `<ol>${L.exprs.map(x => { const s = placeOf(x, L.sents); return `<li><b lang="en">${esc(x.en)}</b>${x.must ? " (필수)" : ""} · ${esc(x.ko)}${x.note ? `<div class="pk">${esc(x.note)}</div>` : ""}${s ? `<div lang="en">${aroundCut(s, x, w => `<b>${esc(w)}</b>`)}</div>` : ""}</li>`; }).join("")}</ol>`;
  const gap = L.exprs.map(x => [x, placeOf(x, L.sents)]).filter(a => a[1]);
  return `<h2>1. 뜻을 보고 영어로 쓰세요</h2><ol>${L.exprs.map(x => `<li>${esc(x.ko)}<div class="ln"></div></li>`).join("")}</ol>${gap.length ? `<h2>2. 빈칸을 채우세요</h2><ol>${gap.map(([x, s]) => `<li><div lang="en">${aroundCut(s, x, () => "_".repeat(20))}</div><div class="pk">${esc(s.ko)}</div></li>`).join("")}</ol>` : ""}`;
}
function printSheets(L, keys) {
  let p = $("#print"); if (!p) { p = document.createElement("div"); p.id = "print"; document.body.appendChild(p); }
  const use = SHEETS.filter(([k]) => keys.includes(k));
  p.innerHTML = use.map(([k, n]) => `<section><h1>${esc(L.title)}</h1><div class="meta"><span>WonderSpeak 쉐도잉 · ${n}</span><span>${["dic", "wr", "xt"].includes(k) ? "이름 ____________  날짜 ____________" : L.vid ? "youtu.be/" + esc(L.vid) : ""}</span></div>${sheetBody(L, k)}</section>`).join("");
  const t = document.title; document.title = `${L.title} ${use.length === 1 ? use[0][1] : "학습 자료"}`; window.addEventListener("afterprint", () => document.title = t, { once: true });
  setTimeout(() => window.print(), 60);
}
