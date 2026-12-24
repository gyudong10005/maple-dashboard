// 사냥 기록 대시보드 - 데이터는 Supabase Edge Function "dashboard" 에서 읽음 (읽기 전용)
"use strict";

const KST = 9 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
const SLOTS = 8;
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";

const state = {
  sessions: [],      // 받아온 세션 (active + done)
  chars: [],         // {id, nickname, slot}
  // 숨긴 캐릭터 id. top = 맨 위 일괄 버튼(요약 숫자·캐릭터별에 적용, 누르면 아래 세 구역도 같이 바뀜)
  hide: { top: new Set(), daily: new Set(), money: new Set(), cal: new Set(), table: new Set() },
  money: null,      // {balances, collections, adjustments}
  limit: null,      // 세션 번호 → [{stage, coupon, count}] 한계수련 사용 (못 읽었으면 null)
  period: "week",
  month: null,       // 달력에서 보는 달 {y, m}
  fetchedAt: null,
};

// ── 시간 (한국 시간 기준) ────────────────────────
const ms = (iso) => Date.parse(iso);
const kstParts = (t) => {
  const d = new Date(t + KST);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay() };
};
const kstKey = (t) => new Date(t + KST).toISOString().slice(0, 10);
const kstMidnight = (y, m, d) => Date.UTC(y, m - 1, d) - KST;
const todayKst = () => { const p = kstParts(Date.now()); return kstMidnight(p.y, p.m, p.d); };

function weekStart(now) { // 가장 최근 목요일 0시 (KST)
  const p = kstParts(now);
  const back = (p.wd - 4 + 7) % 7; // 목요일 = 4
  return kstMidnight(p.y, p.m, p.d) - back * DAY;
}

const PERIODS = [
  ["week", "이번 주"],
  ["lastweek", "지난 주"],
  ["month", "이번 달"],
  ["lastmonth", "지난 달"],
  ["30d", "최근 30일"],
  ["all", "전체"],
];

function periodRange(key) {
  const now = Date.now();
  const p = kstParts(now);
  const tomorrow = todayKst() + DAY;
  switch (key) {
    case "week": return [weekStart(now), tomorrow];
    case "lastweek": { const w = weekStart(now); return [w - 7 * DAY, w]; }
    case "month": return [kstMidnight(p.y, p.m, 1), tomorrow];
    case "lastmonth": {
      const y = p.m === 1 ? p.y - 1 : p.y, m = p.m === 1 ? 12 : p.m - 1;
      return [kstMidnight(y, m, 1), kstMidnight(p.y, p.m, 1)];
    }
    case "30d": return [tomorrow - 30 * DAY, tomorrow];
    default: {
      const first = state.sessions.find((s) => s.end_at);
      const start = first ? (() => { const q = kstParts(ms(first.end_at)); return kstMidnight(q.y, q.m, q.d); })() : todayKst();
      return [start, tomorrow];
    }
  }
}

// ── 숫자 모양 ──────────────────────────────────
function eok(m, signed = false) {
  const sign = m < 0 ? "−" : signed && m > 0 ? "+" : "";
  const a = Math.abs(m);
  if (a >= 1e8) return `${sign}${(a / 1e8).toLocaleString("ko-KR", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}억`;
  if (a >= 1e4) return `${sign}${Math.round(a / 1e4).toLocaleString("ko-KR")}만`;
  return `${sign}${a.toLocaleString("ko-KR")}`;
}
const full = (m) => `${m < 0 ? "−" : ""}${Math.abs(m).toLocaleString("ko-KR")}`;
const int = (n, signed = false) => `${signed && n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("ko-KR")}`;
const pct = (n, d = 2) => `${n.toLocaleString("ko-KR", { maximumFractionDigits: d, minimumFractionDigits: d })}%`;
function dur(h) {
  const mins = Math.round(h * 60);
  const hh = Math.floor(mins / 60), mm = mins % 60;
  return hh ? `${hh}시간 ${mm}분` : `${mm}분`;
}
const hm = (t) => { const d = new Date(t + KST); return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
const md = (t) => { const p = kstParts(t); return `${p.m}/${p.d}`; };
const WD = "일월화수목금토";

// ── 세션 계산 ──────────────────────────────────
function expGain(s) { // 봇과 같은 계산: 레벨업하면 (100 - 출근%) + 퇴근% (+중간 레벨 100%)
  const vals = [s.start_level, s.start_exp, s.end_level, s.end_exp];
  if (vals.some((v) => v === null || v === undefined)) return null;
  const ups = s.end_level - s.start_level;
  if (ups < 0) return null;
  const p = ups === 0 ? s.end_exp - s.start_exp : (100 - s.start_exp) + s.end_exp + 100 * (ups - 1);
  return { pct: p, ups };
}

function enrich(s) {
  const start = ms(s.start_at);
  const end = s.end_at ? ms(s.end_at) : null;
  return {
    ...s,
    start_exp: s.start_exp === null ? null : Number(s.start_exp),
    end_exp: s.end_exp === null ? null : Number(s.end_exp),
    t0: start,
    t1: end,
    hours: end ? (end - start) / 3600000 : (Date.now() - start) / 3600000,
    meso: end ? s.end_meso - s.start_meso : 0,
    shards: end ? s.end_shards - s.start_shards : 0,
  };
}

const visible = (s, sec) => !sec || !state.hide[sec].has(s.character_id);
const shownChars = (sec) => state.chars.filter((c) => !state.hide[sec].has(c.id));
const color = (charId) => {
  const c = state.chars.find((x) => x.id === charId);
  return `var(--series-${(c ? c.slot : 0) % SLOTS + 1})`;
};

function doneIn([a, b], sec) {
  return state.sessions.filter((s) => s.status === "done" && s.t1 >= a && s.t1 < b && visible(s, sec));
}

function stats(list) {
  const r = { meso: 0, shards: 0, hours: 0, n: list.length, exp: 0, expHours: 0, ups: 0 };
  for (const s of list) {
    r.meso += s.meso; r.shards += s.shards; r.hours += s.hours;
    s.e = s.e === undefined ? expGain(s) : s.e;
    if (s.e) { r.exp += s.e.pct; r.expHours += s.hours; r.ups += s.e.ups; }
  }
  r.perHour = r.hours ? r.meso / r.hours : 0;
  r.expPerHour = r.expHours ? r.exp / r.expHours : 0;
  return r;
}

// ── 한계수련 사용 (퇴근 때 봇에서 고른 개수) ─────
function limitUse(list) { // 세션 목록에서 쓴 총 개수와 (단계, 경쿠)별 개수
  const by = new Map();
  let total = 0;
  for (const s of list) for (const u of state.limit?.get(s.id) || []) {
    const k = `${u.stage}단계·경쿠 ${u.coupon}배`;
    by.set(k, (by.get(k) || 0) + u.count);
    total += u.count;
  }
  return { total, detail: [...by].sort((p, q) => q[1] - p[1]).map(([k, n]) => `${k} ${n}개`) };
}

// ── 툴팁 ──────────────────────────────────────
const tip = $("tip");
function showTip(evt, html) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let x = evt.clientX + 14, y = evt.clientY + 14;
  if (x + r.width > innerWidth - 8) x = evt.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = evt.clientY - r.height - 14;
  tip.style.left = `${Math.max(8, x)}px`;
  tip.style.top = `${Math.max(8, y)}px`;
}
const hideTip = () => { tip.hidden = true; };
const tipRow = (sw, label, value) =>
  `<div class="row">${sw ? `<span class="swatch" style="background:${sw}"></span>` : ""}<span>${label}</span><span class="v">${value}</span></div>`;

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ── 필터 ──────────────────────────────────────
function renderFilters() {
  const seg = $("periods");
  seg.innerHTML = "";
  for (const [key, label] of PERIODS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(state.period === key));
    b.onclick = () => { state.period = key; save(); render(); };
    seg.appendChild(b);
  }
}

// 구역(날짜별·달력·사냥 기록)마다 캐릭터 고르는 버튼
function renderChips(sec, boxId, redraw) {
  const box = $(boxId);
  if (!box) return; // 예전 페이지가 캐시에 남아 있으면 버튼 칸이 없음
  box.innerHTML = "";
  const all = document.createElement("button");
  all.type = "button";
  all.className = "chip";
  all.textContent = "전체";
  all.setAttribute("aria-pressed", String(state.hide[sec].size === 0));
  all.onclick = () => { state.hide[sec].clear(); save(); renderChips(sec, boxId, redraw); redraw(); };
  box.appendChild(all);
  for (const c of state.chars) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.setAttribute("aria-pressed", String(!state.hide[sec].has(c.id)));
    b.innerHTML = `<span class="swatch" style="background:${color(c.id)}"></span>${esc(c.nickname)}`;
    b.onclick = () => {
      const h = state.hide[sec];
      if (h.has(c.id)) h.delete(c.id);
      else if (state.chars.length - h.size > 1) h.add(c.id);
      save(); renderChips(sec, boxId, redraw); redraw();
    };
    b.ondblclick = () => {
      state.hide[sec] = new Set(state.chars.filter((x) => x.id !== c.id).map((x) => x.id));
      save(); renderChips(sec, boxId, redraw); redraw();
    };
    box.appendChild(b);
  }
}

// ── 사냥 중 ───────────────────────────────────
function renderLive() {
  const live = state.sessions.filter((s) => s.status === "active" && visible(s, "top"));
  const box = $("live");
  if (!live.length) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<span><span class="dot"></span><b>사냥 중</b></span>` + live.map((s) =>
    `<span><span class="swatch" style="background:${color(s.character_id)}"></span> ${esc(s.nickname)} · ${esc(s.computer_name)} · ${hm(s.t0)} 출근 (${dur((Date.now() - s.t0) / 3600000)} 째)</span>`).join("");
}

// ── 요약 숫자 ──────────────────────────────────
function renderTiles(list) {
  const r = stats(list);
  const tiles = [
    ["사냥 수익", eok(r.meso), `${full(r.meso)} 메소`],
    ["시간당 메소", eok(Math.round(r.perHour)), "사냥 시간 기준"],
    ["솔 에르다 조각", `${int(r.shards)}개`, r.hours ? `시간당 ${(r.shards / r.hours).toFixed(1)}개` : ""],
    ["사냥 시간", dur(r.hours), `세션 ${r.n}번`],
  ];
  if (state.money) {
    const b = balanceSum(state.money.balances.filter((x) => !state.hide.top.has(x.character_id)));
    tiles.push(["미회수 누적", eok(b.meso), `조각 ${int(b.shards)}개 · 전체 기간`]);
  }
  if (state.limit) {
    const u = limitUse(list);
    const more = u.detail.length > 2 ? ` 외 ${u.detail.length - 2}종` : "";
    tiles.push(["한계수련 사용", `${int(u.total)}개`, u.total ? u.detail.slice(0, 2).join("<br>") + more : "이 기간에 기록 없음"]);
  }
  $("tiles").innerHTML = tiles.map(([l, v, d]) =>
    `<div class="tile"><div class="label">${l}</div><div class="value">${v}</div><div class="detail">${d}</div></div>`).join("");
}

// ── 날짜별 쌓은 막대 ──────────────────────────
function niceStep(max) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw);
}

function renderDaily(list, [a, b]) {
  const box = $("daily");
  box.innerHTML = "";
  const shown = shownChars("daily");

  const end = Math.min(b, todayKst() + DAY);
  const days = [];
  for (let t = a; t < end; t += DAY) days.push({ t, key: kstKey(t), by: new Map(), meso: 0, shards: 0, n: 0 });
  const idx = new Map(days.map((d, i) => [d.key, i]));
  for (const s of list) {
    const i = idx.get(kstKey(s.t1));
    if (i === undefined) continue;
    const d = days[i];
    const cur = d.by.get(s.character_id) || { meso: 0, shards: 0, hours: 0 };
    cur.meso += s.meso; cur.shards += s.shards; cur.hours += s.hours;
    d.by.set(s.character_id, cur);
    d.meso += s.meso; d.shards += s.shards; d.n++;
  }
  if (!list.length) { box.innerHTML = `<div class="empty">이 기간에는 사냥 기록이 없어요.</div>`; return; }

  let top = 0, bottom = 0;
  for (const d of days) {
    let pos = 0, neg = 0;
    for (const v of d.by.values()) (v.meso >= 0 ? (pos += v.meso) : (neg += v.meso));
    top = Math.max(top, pos); bottom = Math.min(bottom, neg);
  }
  const step = niceStep(Math.max(top - bottom, 1e8));
  const yMax = Math.ceil(top / step) * step || step;
  const yMin = Math.floor(bottom / step) * step;

  const W = Math.max(320, box.clientWidth || 1000), H = 260, L = 56, R = 8, T = 10, B = 26;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "날짜별 사냥 수익 막대 그래프" }, box);
  const y = (v) => T + (yMax - v) / (yMax - yMin) * (H - T - B);
  const slot = (W - L - R) / days.length;
  const bw = Math.max(2, Math.min(28, slot * 0.68));

  for (let v = yMin; v <= yMax + 1; v += step) {
    el("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v === 0 ? "var(--axis)" : "var(--grid)", "stroke-width": 1 }, svg);
    const t = el("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, svg);
    t.textContent = v === 0 ? "0" : eok(v).replace(".00", "");
  }
  const every = Math.ceil(days.length / Math.max(4, Math.floor(W / 80)));
  days.forEach((d, i) => {
    const cx = L + slot * i + slot / 2;
    if (i % every === 0) {
      const t = el("text", { x: cx, y: H - 8, "text-anchor": "middle" }, svg);
      t.textContent = md(d.t);
    }
    let up = 0, down = 0;
    const order = shown.filter((c) => d.by.has(c.id));
    const pos = order.filter((c) => d.by.get(c.id).meso >= 0);
    const neg = order.filter((c) => d.by.get(c.id).meso < 0);
    pos.forEach((c, k) => {
      const v = d.by.get(c.id).meso;
      const y1 = y(up), y2 = y(up + v);
      const gap = k > 0 ? 1 : 0; // 조각 사이 2px 틈 (위아래 1px씩)
      const h = Math.max(0, y1 - y2 - gap - (k < pos.length - 1 ? 1 : 0));
      if (h > 0) el("path", { d: barPath(cx - bw / 2, y2 + (k < pos.length - 1 ? 1 : 0), bw, h, k === pos.length - 1 ? "top" : null), fill: color(c.id) }, svg);
      up += v;
    });
    neg.forEach((c, k) => {
      const v = d.by.get(c.id).meso;
      const y1 = y(down), y2 = y(down + v);
      const h = Math.max(0, y2 - y1 - (k > 0 ? 1 : 0) - (k < neg.length - 1 ? 1 : 0));
      if (h > 0) el("path", { d: barPath(cx - bw / 2, y1 + (k > 0 ? 1 : 0), bw, h, k === neg.length - 1 ? "bottom" : null), fill: color(c.id) }, svg);
      down += v;
    });
    const hit = el("rect", { x: L + slot * i, y: T, width: slot, height: H - T - B, fill: "transparent" }, svg);
    hit.addEventListener("mousemove", (e) => {
      const p = kstParts(d.t);
      const rows = order.map((c) => { const v = d.by.get(c.id); return tipRow(color(c.id), esc(c.nickname), `${eok(v.meso, true)} · ${int(v.shards)}개`); }).join("");
      showTip(e, `<div class="t">${p.m}월 ${p.d}일 (${WD[p.wd]})</div>${rows || '<div class="row">사냥 기록 없음</div>'}${order.length > 1 ? tipRow(null, "합계", `${eok(d.meso, true)} · ${int(d.shards)}개`) : ""}`);
    });
    hit.addEventListener("mouseleave", hideTip);
  });
}

function barPath(x, yTop, w, h, round) { // 끝쪽만 4px 둥글게
  const r = Math.min(4, w / 2, h);
  if (round === "top") return `M${x},${yTop + h}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yTop + h}Z`;
  if (round === "bottom") return `M${x},${yTop}V${yTop + h - r}Q${x},${yTop + h} ${x + r},${yTop + h}H${x + w - r}Q${x + w},${yTop + h} ${x + w},${yTop + h - r}V${yTop}Z`;
  return `M${x},${yTop}H${x + w}V${yTop + h}H${x}Z`;
}

// ── 캐릭터별 (작은 그래프 여러 개) ─────────────
function renderMultiples(list) {
  const box = $("multiples");
  box.innerHTML = "";
  const later = [];
  for (const c of shownChars("top")) {
    const mine = list.filter((s) => s.character_id === c.id);
    const r = stats(mine);
    const used = limitUse(mine);
    const latest = [...state.sessions].reverse().find((s) => s.character_id === c.id &&
      (s.status === "done" ? s.end_level !== null : s.start_level !== null));
    let lv = "";
    if (latest) {
      const L = latest.status === "done" ? latest.end_level : latest.start_level;
      const E = latest.status === "done" ? latest.end_exp : latest.start_exp;
      lv = `Lv.${L}` + (E === null ? "" : ` · ${pct(E, 3)}`); // 경험치를 못 읽은 기록도 있음
    }
    const card = document.createElement("div");
    card.className = "mini";
    card.innerHTML = `
      <div class="mini-head"><span class="swatch" style="background:${color(c.id)}"></span><b>${esc(c.nickname)}</b><span class="lv">${lv}</span></div>
      <dl>
        <dt>사냥 수익</dt><dd>${eok(r.meso, true)}</dd>
        <dt>시간당 메소</dt><dd>${eok(Math.round(r.perHour))}</dd>
        <dt>조각</dt><dd>${int(r.shards, true)}개</dd>
        <dt>경험치</dt><dd>${r.expHours ? `+${pct(r.exp)}` : "-"}</dd>
        <dt>시간당 경험치</dt><dd>${r.expHours ? pct(r.expPerHour, 3) : "-"}</dd>
        <dt>레벨업</dt><dd>${r.ups ? `${r.ups}번` : "-"}</dd>
        <dt>사냥 시간</dt><dd>${dur(r.hours)} (${r.n}번)</dd>
        ${state.limit ? `<dt>한계수련</dt><dd title="${used.detail.join(", ")}">${used.total ? `${int(used.total)}개` : "-"}</dd>` : ""}
      </dl>
      <div class="spark-label">레벨 진행 (퇴근 때 레벨 + 경험치%)</div>`;
    box.appendChild(card);
    later.push([card, mine.filter((s) => s.end_level !== null && s.end_exp !== null), c]);
  }
  for (const args of later) spark(...args); // 카드가 다 놓인 뒤 폭을 재서 그림
}

function spark(card, pts, c) {
  const W = Math.max(200, card.clientWidth - 26), H = 64, P = 8;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${c.nickname} 레벨 진행` }, card);
  if (!pts.length) {
    const t = el("text", { x: W / 2, y: H / 2 + 4, "text-anchor": "middle" }, svg);
    t.textContent = "기록 없음";
    return;
  }
  const v = (s) => s.end_level + s.end_exp / 100;
  const vs = pts.map(v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 0.02) { lo -= 0.01; hi += 0.01; }
  const t0 = pts[0].t1, t1 = pts[pts.length - 1].t1;
  const x = (t) => pts.length === 1 ? W / 2 : P + (t - t0) / (t1 - t0 || 1) * (W - 2 * P);
  const y = (val) => P + (hi - val) / (hi - lo) * (H - 2 * P - 12);
  el("line", { x1: P, x2: W - P, y1: H - 12, y2: H - 12, stroke: "var(--grid)" }, svg);
  if (pts.length > 1) {
    el("polyline", { points: pts.map((s) => `${x(s.t1)},${y(v(s))}`).join(" "), fill: "none", stroke: color(c.id), "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  }
  const first = el("text", { x: P, y: H - 1, "text-anchor": "start" }, svg);
  first.textContent = md(t0);
  if (pts.length > 1) { const last = el("text", { x: W - P, y: H - 1, "text-anchor": "end" }, svg); last.textContent = md(t1); }
  pts.forEach((s, i) => {
    const isEnd = i === pts.length - 1;
    el("circle", { cx: x(s.t1), cy: y(v(s)), r: isEnd ? 4 : 2.5, fill: color(c.id), stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
    const hit = el("circle", { cx: x(s.t1), cy: y(v(s)), r: 10, fill: "transparent" }, svg);
    hit.addEventListener("mousemove", (e) => {
      const g = s.e;
      showTip(e, `<div class="t">${esc(c.nickname)} · ${md(s.t1)} ${hm(s.t1)}</div>` +
        tipRow(null, "퇴근", `Lv.${s.end_level} ${pct(s.end_exp, 3)}`) +
        (g ? tipRow(null, "경험치", `+${pct(g.pct, 3)}${g.ups ? ` (레벨업 ${g.ups})` : ""}`) : "") +
        tipRow(null, "수익", eok(s.meso, true)));
    });
    hit.addEventListener("mouseleave", hideTip);
  });
}

// ── 달력 ──────────────────────────────────────
function renderCalendar() {
  if (!state.month) { const p = kstParts(Date.now()); state.month = { y: p.y, m: p.m }; }
  const { y, m } = state.month;
  $("monthLabel").textContent = `${y}년 ${m}월`;
  const a = kstMidnight(y, m, 1);
  const b = m === 12 ? kstMidnight(y + 1, 1, 1) : kstMidnight(y, m + 1, 1);
  const list = doneIn([a, b], "cal");
  const byDay = new Map();
  for (const s of list) {
    const k = kstKey(s.t1);
    const d = byDay.get(k) || { meso: 0, shards: 0, by: new Map() };
    d.meso += s.meso; d.shards += s.shards;
    const cur = d.by.get(s.character_id) || 0;
    d.by.set(s.character_id, cur + s.meso);
    byDay.set(k, d);
  }
  const best = Math.max(0, ...[...byDay.values()].map((d) => d.meso));
  const box = $("calendar");
  box.innerHTML = [...WD].map((w, i) => `<div class="wd${i === 0 ? " sun" : i === 6 ? " sat" : ""}">${w}</div>`).join("");
  const startWd = kstParts(a).wd;
  for (let i = 0; i < startWd; i++) box.insertAdjacentHTML("beforeend", `<div class="cal-cell out"></div>`);
  const today = kstKey(Date.now());
  const total = { meso: 0, shards: 0, days: 0 };
  for (let t = a; t < b; t += DAY) {
    const k = kstKey(t);
    const d = byDay.get(k);
    const cell = document.createElement("div");
    let lv = 0;
    if (d && d.meso > 0 && best > 0) lv = Math.max(1, Math.ceil(d.meso / best * 6));
    cell.className = `cal-cell lv${lv}${k === today ? " today" : ""}`;
    cell.style.background = `var(--seq-${lv})`;
    cell.innerHTML = `<span class="d">${kstParts(t).d}</span>` +
      (d ? `<span class="m${d.meso < 0 ? " neg" : ""}">${eok(d.meso)}</span><span class="s">${int(d.shards)}개</span>` : "");
    if (d) {
      total.meso += d.meso; total.shards += d.shards; total.days++;
      cell.addEventListener("mousemove", (e) => {
        const p = kstParts(t);
        const rows = state.chars.filter((c) => d.by.has(c.id))
          .map((c) => tipRow(color(c.id), esc(c.nickname), eok(d.by.get(c.id), true))).join("");
        showTip(e, `<div class="t">${p.m}월 ${p.d}일 (${WD[p.wd]})</div>${rows}${tipRow(null, "합계", `${eok(d.meso, true)} · ${int(d.shards)}개`)}`);
      });
      cell.addEventListener("mouseleave", hideTip);
    }
    box.appendChild(cell);
  }
  $("monthLabel").textContent = `${y}년 ${m}월 · ${eok(total.meso)} · ${total.days}일`;
}

function moveMonth(delta) {
  let { y, m } = state.month;
  m += delta;
  if (m < 1) { m = 12; y--; }
  if (m > 12) { m = 1; y++; }
  state.month = { y, m };
  renderCalendar();
}

// ── 세션 표 ───────────────────────────────────
// ── 회수 · 미회수 ─────────────────────────────
const balanceOf = (b) => ({
  meso: b.profit_meso + b.adjust_meso - b.collected_meso,
  shards: b.profit_shards + b.adjust_shards - b.collected_shards,
});
function balanceSum(list) {
  const t = { meso: 0, shards: 0 };
  for (const b of list) { const v = balanceOf(b); t.meso += v.meso; t.shards += v.shards; }
  return t;
}

function moneyTile(label, meso, shards, detail) { // 왼쪽 메소, 오른쪽 조각
  return `<div class="mtile">
    <div><div class="label">${label}</div><div class="value${meso < 0 ? " neg" : ""}">${eok(meso)}</div><div class="detail">${detail}</div></div>
    <div class="shard"><div class="label">조각</div><div class="value${shards < 0 ? " neg" : ""}">${int(shards)}<small>개</small></div></div>
  </div>`;
}

function renderMoney() {
  const box = $("money");
  if (!box) return;
  if (!state.money) { box.innerHTML = `<div class="empty">회수 자료를 불러오지 못했어요.</div>`; return; }
  const h = state.hide.money;
  const bal = state.money.balances.filter((b) => !h.has(b.character_id) &&
    (state.chars.some((c) => c.id === b.character_id)));
  const [a, z] = periodRange(state.period);
  const inPeriod = (r) => { const t = ms(r.created_at); return t >= a && t < z && !h.has(r.character_id); };
  const cols = state.money.collections.filter(inPeriod);
  const adjs = state.money.adjustments.filter(inPeriod);
  const total = balanceSum(bal);
  const allCollected = bal.reduce((t, b) => t + b.collected_meso, 0);
  const periodCollected = cols.reduce((t, c) => t + c.meso, 0);
  const periodShards = cols.reduce((t, c) => t + c.shards, 0);
  const allShards = bal.reduce((t, b) => t + b.collected_shards, 0);
  const periodLabel = PERIODS.find(([k]) => k === state.period)[1];
  const sw = (id) => `<span class="swatch" style="background:${color(id)}"></span> `;
  const neg = (v) => (v < 0 ? ' class="num neg"' : ' class="num"');

  const history = [
    ...cols.map((c) => ({ t: ms(c.created_at), kind: "회수", id: c.character_id, nick: c.nickname, meso: -c.meso, shards: -c.shards, memo: c.group_name ? `묶음 ${c.group_name}` : "" })),
    ...adjs.map((x) => ({ t: ms(x.created_at), kind: "보정", id: x.character_id, nick: x.nickname, meso: x.meso, shards: x.shards, memo: x.reason || "" })),
  ].sort((p, q) => q.t - p.t);

  box.innerHTML = `
    <div class="money-tiles">
      ${moneyTile("미회수 누적", total.meso, total.shards, `${full(total.meso)} 메소`)}
      ${moneyTile(`${periodLabel} 회수`, periodCollected, periodShards, `${cols.length}번`)}
      ${moneyTile("지금까지 회수", allCollected, allShards, "전체 기간")}
    </div>
    <div class="table-wrap">
      <table class="sessions">
        <thead><tr><th>캐릭터</th><th class="num">사냥 수익 (누적)</th><th class="num">보정</th><th class="num">회수</th>
          <th class="num">미회수 메소</th><th class="num">미회수 조각</th></tr></thead>
        <tbody>${bal.map((b) => { const v = balanceOf(b); return `<tr>
          <td>${sw(b.character_id)}${esc(b.nickname)}${b.group_name ? ` <small class="sub">(${esc(b.group_name)})</small>` : ""}</td>
          <td${neg(b.profit_meso)}>${eok(b.profit_meso)}</td>
          <td${neg(b.adjust_meso)}>${b.adjust_meso ? eok(b.adjust_meso, true) : "-"}</td>
          <td class="num">${b.collected_meso ? eok(b.collected_meso) : "-"}</td>
          <td${neg(v.meso)}><b>${eok(v.meso)}</b></td>
          <td${neg(v.shards)}>${int(v.shards)}개</td></tr>`; }).join("")}
        ${bal.length > 1 ? `<tr class="total"><td>합계</td>
          <td class="num">${eok(bal.reduce((t, b) => t + b.profit_meso, 0))}</td>
          <td class="num">${eok(bal.reduce((t, b) => t + b.adjust_meso, 0), true)}</td>
          <td class="num">${eok(allCollected)}</td>
          <td${neg(total.meso)}><b>${eok(total.meso)}</b></td><td class="num">${int(total.shards)}개</td></tr>` : ""}
        </tbody>
      </table>
    </div>
    <h3>${periodLabel} 회수·보정 기록 <span class="sub">${history.length}개</span></h3>
    <div class="table-wrap">
      <table class="sessions">
        <thead><tr><th>날짜</th><th>종류</th><th>캐릭터</th><th class="num">메소</th><th class="num">조각</th><th>메모</th></tr></thead>
        <tbody>${history.map((r) => { const p = kstParts(r.t); return `<tr>
          <td>${p.m}/${p.d} (${WD[p.wd]}) ${hm(r.t)}</td><td>${r.kind}</td><td>${sw(r.id)}${esc(r.nick)}</td>
          <td${neg(r.meso)}>${eok(r.meso, true)}</td><td${neg(r.shards)}>${int(r.shards, true)}</td>
          <td class="sub">${esc(r.memo)}</td></tr>`; }).join("") ||
          `<tr><td colspan="6" class="empty">이 기간에는 회수·보정 기록이 없어요.</td></tr>`}
        </tbody>
      </table>
    </div>
    <p class="note">미회수 = 사냥 수익 + 보정 − 회수 (전체 기간, 봇의 /현황 과 같은 계산). 회수는 미회수에서 빠지므로 기록에서 −로 보여요.</p>`;
}

function renderTable(list) {
  const active = state.sessions.filter((s) => s.status === "active" && visible(s, "table"));
  const rows = [...list].sort((p, q) => q.t1 - p.t1).slice(0, 300);
  $("sessionCount").textContent = `${list.length}개`;
  const sw = (s) => `<span class="swatch" style="background:${color(s.character_id)}"></span> `;
  $("sessionRows").innerHTML =
    active.map((s) => `<tr class="active"><td>사냥 중 (${md(s.t0)} ${hm(s.t0)}~)</td><td>${sw(s)}${esc(s.nickname)}</td><td>${esc(s.computer_name)}</td>
      <td class="num">${dur(s.hours)}</td><td class="num">-</td><td class="num">-</td><td class="num">-</td><td class="num">-</td>
      <td class="num">${s.start_level ? `Lv.${s.start_level}` : "-"}</td><td>-</td><td>${photoCell(s)}</td></tr>`).join("") +
    rows.map((s) => {
      const g = s.e === undefined ? expGain(s) : s.e;
      const p = kstParts(s.t1);
      return `<tr><td>${p.m}/${p.d} (${WD[p.wd]}) ${hm(s.t1)}</td><td>${sw(s)}${esc(s.nickname)}</td><td>${esc(s.computer_name)}</td>
        <td class="num">${dur(s.hours)}</td>
        <td class="num${s.meso < 0 ? " neg" : ""}">${eok(s.meso, true)}</td>
        <td class="num">${s.hours ? eok(Math.round(s.meso / s.hours)) : "-"}</td>
        <td class="num">${int(s.shards, true)}</td>
        <td class="num">${g ? `+${pct(g.pct, 3)}${g.ups ? ` <small>(↑${g.ups})</small>` : ""}` : "-"}</td>
        <td class="num">${s.end_level ? `Lv.${s.end_level}` : "-"}</td><td>${limitUse([s]).detail.join("<br>") || "-"}</td><td>${photoCell(s)}</td></tr>`;
    }).join("") ||
    `<tr><td colspan="11" class="empty">이 기간에는 사냥 기록이 없어요.</td></tr>`;
}

// ── 인식한 화면 사진 (누를 때만 불러옴) ───────────
function photoCell(s) {
  const btn = (which, label) => s[`${which}_image`]
    ? `<button type="button" class="photo-btn" data-session="${s.id}" data-which="${which}">${label}</button>` : "";
  return (btn("start", "출근") + btn("end", "퇴근")) || `<span class="sub">-</span>`;
}

function openViewer(id, which) {
  const s = state.sessions.find((x) => x.id === id);
  if (!s) return;
  const v = $("viewer");
  const show = (w) => {
    const path = s[`${w}_image`];
    const t = w === "start" ? s.t0 : s.t1;
    const p = kstParts(t);
    $("viewerTitle").textContent = `${s.nickname} · ${s.computer_name} · ${w === "start" ? "출근" : "퇴근"}`;
    const meso = s[`${w}_meso`], shards = s[`${w}_shards`], lv = s[`${w}_level`], ex = s[`${w}_exp`];
    $("viewerInfo").textContent = `${p.m}/${p.d} (${WD[p.wd]}) ${hm(t)} · 기록된 값: 메소 ${full(meso)} · 조각 ${int(shards)}개` +
      (lv ? ` · Lv.${lv}${ex === null ? "" : ` ${pct(Number(ex), 3)}`}` : "");
    const img = $("viewerImg"), msg = $("viewerMsg");
    if (path) {
      const url = window.DASHBOARD_CONFIG.imageBase + path;
      msg.hidden = true; img.hidden = false;
      img.onerror = () => { img.hidden = true; msg.hidden = false; msg.textContent = "사진을 불러오지 못했어요 (보관 기간이 지나 지워졌을 수 있어요)."; };
      img.src = url;
      img.alt = $("viewerTitle").textContent + " 화면";
      $("viewerOpen").href = url; $("viewerOpen").hidden = false;
    } else {
      img.hidden = true; img.removeAttribute("src"); msg.hidden = false;
      msg.textContent = "이 화면은 사진이 없어요."; $("viewerOpen").hidden = true;
    }
    $("viewerTabs").innerHTML = ["start", "end"].filter((x) => x === "start" || s.t1).map((x) =>
      `<button type="button" data-w="${x}" aria-pressed="${x === w}">${x === "start" ? "출근" : "퇴근"}</button>`).join("");
    $("viewerTabs").onclick = (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.w); };
  };
  show(which);
  v.hidden = false;
  $("viewerClose").focus();
}
function closeViewer() { $("viewer").hidden = true; $("viewerImg").removeAttribute("src"); }
document.addEventListener("click", (e) => {
  const b = e.target.closest(".photo-btn");
  if (b) openViewer(Number(b.dataset.session), b.dataset.which);
});
$("viewer")?.addEventListener("click", (e) => { if (e.target.id === "viewer") closeViewer(); });
$("viewerClose")?.addEventListener("click", closeViewer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("viewer").hidden) closeViewer(); });

// ── 전체 그리기 ────────────────────────────────
function applyTop() { // 맨 위 버튼을 누르면 세 구역도 똑같이 맞춤
  for (const sec of ["daily", "money", "cal", "table"]) state.hide[sec] = new Set(state.hide.top);
  render();
}

function drawDaily() { const r = periodRange(state.period); renderDaily(doneIn(r, "daily"), r); }
function drawTable() { renderTable(doneIn(periodRange(state.period), "table")); }

function render() {
  const range = periodRange(state.period);
  const list = doneIn(range, "top");
  const parts = [
    renderFilters, renderLive, () => renderTiles(list), drawDaily, () => renderMultiples(list),
    renderCalendar, drawTable,
    () => renderChips("top", "chars", applyTop),
    renderMoney,
    () => renderChips("daily", "dailyChars", drawDaily),
    () => renderChips("money", "moneyChars", renderMoney),
    () => renderChips("cal", "calChars", renderCalendar),
    () => renderChips("table", "tableChars", drawTable),
  ];
  let failed = 0;
  for (const part of parts) {
    try { part(); } catch (e) { failed++; console.error(e); }
  }
  if (failed && !$("updated").textContent.includes("Ctrl+F5")) $("updated").textContent += " · 일부가 안 보이면 Ctrl+F5 (강력 새로고침)";
}

function save() {
  const hide = Object.fromEntries(Object.entries(state.hide).map(([k, v]) => [k, [...v]]));
  try { localStorage.setItem("dash", JSON.stringify({ period: state.period, hide })); } catch { /* 무시 */ }
}
function restore() {
  try {
    const v = JSON.parse(localStorage.getItem("dash") || "{}");
    if (PERIODS.some(([k]) => k === v.period)) state.period = v.period;
    for (const k of Object.keys(state.hide)) if (v.hide && Array.isArray(v.hide[k])) state.hide[k] = new Set(v.hide[k]);
  } catch { /* 무시 */ }
}

async function load() {
  $("updated").textContent = "불러오는 중…";
  try {
    const res = await fetch(window.DASHBOARD_CONFIG.dataUrl, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    state.sessions = (json.sessions || []).map(enrich);
    state.money = json.money || null;
    state.limit = null;
    if (Array.isArray(json.limit)) {
      state.limit = new Map();
      for (const u of json.limit) state.limit.set(u.session_id, [...(state.limit.get(u.session_id) || []), u]);
    }
    const seen = new Map();
    for (const s of state.sessions) if (!seen.has(s.character_id)) seen.set(s.character_id, s.nickname);
    for (const b of state.money?.balances || []) {
      const any = b.profit_meso || b.adjust_meso || b.collected_meso || b.profit_shards || b.adjust_shards || b.collected_shards;
      if (any && !seen.has(b.character_id)) seen.set(b.character_id, b.nickname);
    }
    state.chars = [...seen].sort((p, q) => p[0] - q[0]).map(([id, nickname], i) => ({ id, nickname, slot: i }));
    for (const h of Object.values(state.hide)) {
      for (const id of [...h]) if (!seen.has(id)) h.delete(id);
      if (h.size >= state.chars.length) h.clear();
    }
    state.fetchedAt = Date.now();
    $("updated").textContent = `${md(state.fetchedAt)} ${hm(state.fetchedAt)} 기준 · 1분마다 자동 새로고침`;
    render();
  } catch (e) {
    console.error(e);
    $("updated").textContent = `불러오지 못했어요 (${e.message}). 잠시 뒤 새로고침을 눌러 주세요.`;
  }
}

let resizeTimer;
addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state.fetchedAt && render(), 150); });

restore();
$("reload").onclick = load;
$("prevMonth").onclick = () => moveMonth(-1);
$("nextMonth").onclick = () => moveMonth(1);
load();
setInterval(() => { if (!document.hidden) load(); }, 60000);
