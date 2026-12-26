/* 서버 주소가 없을 때 쓰는 체험 모드. 모든 내용은 이 브라우저에만 저장돼요 */
const SAMPLE = { id: "sample", title: "체험 레슨: The Ten-Minute Walk", level: "기본", vid: "", open: true, sents: [
  ["I used to check my phone as soon as I woke up.", "예전에는 일어나자마자 휴대폰을 확인하곤 했어요."],
  ["Now I leave it in the kitchen and go for a walk.", "지금은 휴대폰을 부엌에 두고 산책을 나가요."],
  ["It only takes ten minutes, but it changes my whole day.", "10분밖에 안 걸리지만 하루 전체가 달라져요."],
  ["I've been doing this for about three months.", "이렇게 한 지 세 달쯤 됐어요."],
  ["At first, I didn't notice any difference.", "처음에는 아무 차이도 못 느꼈어요."],
  ["But one morning, I realized I wasn't in a hurry anymore.", "그런데 어느 날 아침, 더 이상 서두르고 있지 않다는 걸 깨달았어요."],
  ["If you're thinking about trying it, start small.", "한번 해 볼까 생각 중이라면 작게 시작하세요."],
  ["You don't have to change everything at once.", "모든 걸 한꺼번에 바꿀 필요는 없어요."]
].map(([en, ko], i) => ({ id: "s" + i, en, ko, s: i * 4, e: i * 4 + 3.4 })), exprs: [
  ["used to", "예전에는 ~하곤 했다", "지금은 더 이상 그렇지 않다는 느낌까지 담고 있어요.", "used to", 0, 1],
  ["as soon as", "~하자마자", "두 일이 거의 동시에 이어질 때 써요. 뒤에는 주어와 동사가 와요.", "as soon as", 0, 1],
  ["go for a walk", "산책하러 가다", "for가 ‘산책을 목적으로’라는 느낌을 줘요.", "go for a walk", 1, 0],
  ["be in a hurry", "서두르다, 급하다", "서두르는 상태 ‘안에’ 있다고 보기 때문에 in을 써요.", "in a hurry", 5, 1],
  ["at once", "한꺼번에", "한 번(once)의 지점(at)에 모두 모이는 그림이에요.", "at once", 7, 0]
].map(([en, ko, note, cut, s, must], i) => ({ id: "x" + i, en, ko, note, cut, sid: "s" + s, must: !!must })) };
const SAMPLE_SUB = { id: "ex1", name: "예시 학생", lid: "sample", title: SAMPLE.title, ts: "예시", status: "확인 전", audio: [], teacher: null, sents: SAMPLE.sents, exprs: SAMPLE.exprs, res: {
  x: { s: 90, c: 9, n: 10, tries: 1, first: 90, items: SAMPLE.exprs.flatMap(x => [{ id: x.id, k: "ko", t: x.id === "x3" ? "in hurry" : x.en, ok: x.id !== "x3", re: x.id === "x3" ? true : undefined }, { id: x.id, k: "gap", t: x.cut, ok: true }]) },
  d: { s0: { t: "I used to check my phone as soon as I woke up.", s: 100, n: 1 }, s1: { t: "Now I live it in the kitchen and go for a walk", s: 91, n: 2 }, s3: { t: "I been doing this for about three months", s: 89, n: 3, shown: true } },
  r: { s0: { t: "I used to check my phone as soon as I wake up", s: 91, dur: 4.6, n: 2 }, s4: { t: "at first I didn't notice any difference", s: 100, dur: 2.9, n: 1 } },
  w: { s3: { t: "I have done this for about three months.", s: 70, n: 1, ai: { v: "ok", fix: "I've been doing this for about three months.", why: "뜻은 통해요. 지금도 계속하고 있다는 느낌을 살리려면 현재완료진행이 더 자연스러워요." } } } } };
async function demoServer(b) {
  await wait(150);
  const K = "sh_demo2", D = LS.get(K, null) || { lessons: [SAMPLE], subs: [SAMPLE_SUB] }; D.students ||= [{ sk: "demo1", name: "예시 학생", memo: "기본과정" }, { sk: "demo2", name: "예시 학생 2", memo: "conversation" }];
  const save = () => { if (!LS.set(K, D)) throw new Error("브라우저 저장 공간을 쓸 수 없어요."); };
  const cut = l => ({ id: l.id, title: l.title, level: l.level, vid: l.vid, open: l.open, n: l.sents.length, to: l.to || null });
  const me = b.sk && D.students.find(s => s.sk === b.sk), see = l => l.open && (!l.to || (me && l.to.includes(me.sk))); if (b.sk && b.action[1] !== "_" && !me) throw new Error("개인 링크의 코드가 맞지 않아요. 선생님께 새 링크를 받아 주세요.");
  const les = D.lessons.find(l => l.id === b.id), sub = D.subs.find(s => s.id === b.id), ok = o => ({ ok: true, ...o });
  switch (b.action) {
    case "lessons": return ok({ lessons: D.lessons.filter(see).map(l => ({ ...cut(l), to: undefined, mine: !!l.to })), me: me?.name });
    case "lesson": case "t_lesson": if (!les || (b.action === "lesson" && !see(les))) throw new Error("레슨을 찾을 수 없어요."); return ok({ lesson: les });
    case "submit": { const id = uid(), l = D.lessons.find(x => x.id === b.lid); D.subs.unshift({ id, sk: me?.sk || "", name: me?.name || b.name, lid: b.lid, title: l.title, sents: l.sents, exprs: l.exprs || [], ts: new Date().toLocaleString("ko-KR"), status: "확인 전", res: b.res, audio: [], teacher: null }); save(); return ok({ id }); }
    case "audio": await DB.set("demo_" + b.id + "_" + b.sid, fromB64(b.data, "audio/wav")); sub.audio.push(b.sid); save(); return ok();
    case "t_login": return ok();
    case "t_list": return ok({ rows: D.subs.map(({ id, name, title, ts, status, sk }) => ({ id, name, title, ts, status, sk: sk || "" })) });
    case "t_get": return ok({ row: sub });
    case "t_audio": { const a = await DB.get("demo_" + b.id + "_" + b.sid); if (!a) throw new Error("녹음을 찾을 수 없어요."); return ok({ data: await toB64(a) }); }
    case "t_save": Object.assign(sub, { teacher: b.teacher, status: b.status }); save(); return ok();
    case "t_delete": D.subs = D.subs.filter(s => s.id !== b.id); save(); return ok();
    case "t_lessons": return ok({ lessons: D.lessons.map(cut) });
    case "t_lsave": { const l = b.lesson; l.id ||= uid(); const i = D.lessons.findIndex(x => x.id === l.id); i < 0 ? D.lessons.unshift(l) : D.lessons[i] = l; save(); return ok({ id: l.id }); }
    case "t_students": return ok({ students: D.students });
    case "t_ssave": { let s = D.students.find(x => x.sk === b.sk); if (!s) D.students.push(s = { sk: uid() }); s.name = b.name; s.memo = b.memo; save(); return ok({ sk: s.sk }); }
    case "t_sdelete": D.students = D.students.filter(s => s.sk !== b.sk); save(); return ok();
    case "t_ldelete": D.lessons = D.lessons.filter(l => l.id !== b.id); save(); return ok();
  }
  throw new Error("이 기능은 서버를 연결하면 쓸 수 있어요.");
}
