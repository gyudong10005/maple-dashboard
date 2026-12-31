// 메이플 가계부 - 데이터는 Supabase Edge Function "ledger" 에서 읽고 씀 (열쇠가 있어야 함)
// 내 컴퓨터에서 ledger.html?demo 로 열면 연습용 데이터로 동작하고 아무것도 저장하지 않음.
"use strict";

const $ = (id) => document.getElementById(id);
const URL_API = window.DASHBOARD_CONFIG.ledgerUrl;
const DEMO = ["localhost", "127.0.0.1"].includes(location.hostname) && new URLSearchParams(location.search).has("demo");
const KEY_NAME = "maple-ledger-key";
const AUTO = "부주 회수";
const CUSTOM = "직접 입력";
const MAX = 1e15;
const WD = "일월화수목금토";
const KIND = { income: "수익", expense: "지출" };
const CATS = {
  income: ["보스 결정석", "아이템 판매", "사냥", "조각 판매", "기타 수익"],
  expense: ["스타포스", "큐브·잠재", "아이템 구매", "관세", "조각 구매", "소모품", "기타 지출"],
};

const WORLDS = ["엘리시움", "챌린저스"];
const WORLD_NAME = "maple-ledger-world";
const PAGE_NAME = "maple-ledger-page"; // 보고 있는 탭: ledger(가계부) 또는 exp(경험치)
const TRADE = ["아이템 구매", "아이템 판매"];        // 아이템 이름이 꼭 필요한 항목
const ITEM = [...TRADE, "관세", "스타포스", "큐브·잠재"]; // 아이템 이름과 캡처 사진을 받는 항목

// ── 날짜 (한국 시간, "2026-12-28" 글자로 다룸) ─────
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, "0");
const daysIn = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
const weekday = (key) => new Date(`${key}T00:00:00Z`).getUTCDay();
const moveMonth = (ym, n) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
const dayLabel = (key) => `${+key.slice(5, 7)}월 ${+key.slice(8)}일 (${WD[weekday(key)]})`;

const state = {
  world: WORLDS.includes(localStorage.getItem(WORLD_NAME)) ? localStorage.getItem(WORLD_NAME) : WORLDS[0],
  page: localStorage.getItem(PAGE_NAME) === "exp" ? "exp" : "ledger",
  key: "", rows: [], month: today().slice(0, 7), day: null, filter: "all",
  kind: "expense", cat: CATS.expense[0], custom: false, editing: null,
  img: null, // 붙인 사진 {id, blob(새로 붙였을 때만), url}
  newId: crypto.randomUUID(), // 저장에 성공할 때만 바꿈 → 응답이 끊겨 다시 눌러도 한 번만 저장
};

// ── 금액 ──────────────────────────────────────
function parseMeso(text) { // "5억", "3억 2000만", "1.5조", "500,000,000" → 숫자. 못 읽으면 null
  const s = text.replace(/[,\s]/g, "").replace(/메소$/, "");
  if (/^\d+$/.test(s)) return Number(s);
  if (!/^(\d+(\.\d+)?[조억만천])+$/.test(s)) return null;
  const unit = { 조: 1e12, 억: 1e8, 만: 1e4, 천: 1e3 };
  let total = 0, last = Infinity;
  for (const [, n, u] of s.matchAll(/(\d+(?:\.\d+)?)([조억만천])/g)) {
    if (unit[u] >= last) return null; // "3억 5억" 같은 잘못 적은 금액
    last = unit[u];
    total += Number(n) * unit[u];
  }
  return Math.round(total);
}
const comma = (n) => n.toLocaleString("ko-KR");
function short(m, sign = "") { // 금액은 항상 억, 소수 한 자리
  const a = Math.abs(m), s = m < 0 ? "−" : m ? sign : "";
  const v = Math.round(a / 1e7) / 10; // 백만 단위에서 반올림
  return `${s}${a && !v ? "0.0" : v.toLocaleString("ko-KR")}억`;
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ── 서버 ──────────────────────────────────────
async function api(method, body, query = "") {
  if (DEMO) return demoApi(method, body, query);
  const r = await fetch(URL_API + query, {
    method, cache: "no-store",
    headers: { "x-ledger-key": state.key, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `오류 ${r.status}`), { status: r.status, code: data.code });
  return data;
}
async function sendImage(id, blob) {
  if (DEMO) { demoImages.set(id, blob); return; }
  const r = await fetch(`${URL_API}?image=${id}`, { method: "POST", headers: { "x-ledger-key": state.key, "Content-Type": "image/jpeg" }, body: blob });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || `사진 오류 ${r.status}`), { status: r.status });
}
async function getImage(id) {
  if (DEMO) return demoImages.get(id);
  const r = await fetch(`${URL_API}?image=${id}`, { headers: { "x-ledger-key": state.key } });
  if (!r.ok) throw Object.assign(new Error("사진을 불러오지 못했어요"), { status: r.status });
  return r.blob();
}
const demoImages = new Map();
const why = (e) => (e instanceof TypeError ? "인터넷 연결을 확인해 주세요" : e.message);

function toRows(data) {
  state.mvp = data.mvp || [];
  const mine = data.entries.map((e) => ({ ...e, date: e.entry_date }));
  const auto = data.collections.map((c) => ({
    id: `c${c.id}`, auto: true, world: WORLDS[0], date: c.entry_date, created_at: c.created_at,
    kind: c.meso < 0 ? "expense" : "income", category: AUTO, meso: Math.abs(c.meso), memo: `${c.nickname} · 옮긴 ${short(Math.abs(c.gross))}에서 수수료 3% 뺌`,
  }));
  const upgrades = (data.upgrades || []).map((u) => ({
    ...u, id: `u${u.entry_date}|${u.char_name}|${u.item}|${u.category}`, auto: true, date: u.entry_date, kind: "expense", memo: `${comma(u.n)}번 · 자동 계산`,
  }));
  return [...mine, ...auto, ...upgrades].sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

async function reloadRows() { // 자동 계산한 강화 비용이 바뀌었을 때
  state.rows = toRows(await api("GET"));
  render();
}

async function load() {
  $("status").textContent = "불러오는 중…";
  try {
    state.rows = toRows(await api("GET"));
  } catch (e) {
    if (e.status === 401) return lock(e.message);
    $("status").textContent = `불러오지 못했어요: ${why(e)}`;
    $("topBtns").hidden = false;
    $("share").hidden = true;
    return;
  }
  if (!DEMO) localStorage.setItem(KEY_NAME, state.key);
  $("lock").hidden = true;
  $("main").hidden = false;
  $("topBtns").hidden = false;
  $("share").hidden = DEMO;
  $("status").textContent = DEMO ? "연습용 데이터예요. 적어도 저장되지 않아요." : "나만 볼 수 있어요";
  render();
  startGear();
}

function lock(msg) {
  localStorage.removeItem(KEY_NAME);
  $("status").textContent = "";
  $("main").hidden = $("topBtns").hidden = true;
  $("lock").hidden = false;
  $("lockMsg").textContent = msg;
}

// ── 계산 ──────────────────────────────────────
function sum(rows) {
  const r = { income: 0, expense: 0 };
  for (const x of rows) r[x.kind] += x.meso;
  r.net = r.income - r.expense;
  return r;
}
const worldRows = () => state.rows.filter((r) => r.world === state.world); // 월드마다 메소가 따로라 섞지 않음
const inMonth = (ym) => worldRows().filter((r) => r.date.startsWith(ym));
function byDay(rows) {
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r.date)) m.set(r.date, []);
    m.get(r.date).push(r);
  }
  return m;
}

// ── 그리기 ─────────────────────────────────────
function render() {
  $("main").dataset.page = state.page;
  for (const b of $("pages").children) b.setAttribute("aria-pressed", b.dataset.page === state.page);
  const rows = inMonth(state.month);
  $("monthLabel").textContent = `${state.month.slice(0, 4)}년 ${+state.month.slice(5)}월`;
  $("worlds").innerHTML = WORLDS.map((w) => `<button type="button" data-world="${w}" aria-pressed="${state.world === w}">${w}</button>`).join("");
  $("thisMonth").hidden = state.month === today().slice(0, 7);
  renderTiles(rows);
  renderDaily(rows);
  renderBreakdown(rows);
  renderCalendar(rows);
  renderList(rows);
  renderForm();
  renderGear();
  showUpgrades();
}

function renderTiles(rows) {
  const now = sum(rows), prev = sum(inMonth(moveMonth(state.month, -1))), all = sum(worldRows());
  const tiles = [
    ["수익", short(now.income), `지난달 ${short(prev.income)}`, "in"],
    ["지출", short(now.expense), `지난달 ${short(prev.expense)}`, "out"],
    ["남은 메소 (수익 − 지출)", short(now.net, "+"), `지난달 ${short(prev.net, "+")}`],
    ["전체 기간 합계", short(all.net, "+"), `수익 ${short(all.income)} · 지출 ${short(all.expense)}`],
  ];
  $("tiles").innerHTML = tiles.map(([l, v, d, c]) =>
    `<div class="tile"><div class="label">${c ? `<i class="swatch ${c}"></i> ` : ""}${l}</div><div class="value">${v}</div><div class="detail">${d}</div></div>`).join("");
}

function niceStep(max) {
  const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw));
  return Math.max(1e7, [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw && s % 1e7 === 0) || 1e7); // 눈금도 0.1억 단위로
}
function barPath(x, y, w, h, up) { // 0 선 쪽은 각지게, 끝은 둥글게
  const r = Math.min(4, w / 2, h);
  return up
    ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
    : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
}

function renderDaily(rows) {
  const box = $("daily");
  if (!rows.length) { box.innerHTML = `<div class="empty">이 달에는 아직 기록이 없어요.</div>`; return; }
  const days = byDay(rows), n = daysIn(state.month);
  const list = Array.from({ length: n }, (_, i) => {
    const key = `${state.month}-${pad(i + 1)}`;
    return { key, ...sum(days.get(key) || []) };
  });
  const top = Math.max(...list.map((d) => d.income)), low = Math.max(...list.map((d) => d.expense));
  const step = niceStep(top + low);
  const yMax = Math.ceil(top / step) * step, yMin = -Math.ceil(low / step) * step;
  const W = Math.max(280, box.clientWidth), H = 240, L = 58, R = 4, T = 10, B = 24;
  const y = (v) => T + (yMax - v) / (yMax - yMin) * (H - T - B);
  const slot = (W - L - R) / n, bw = Math.max(3, Math.min(22, slot * .66));
  let s = "";
  for (let i = Math.round(yMin / step); i <= Math.round(yMax / step); i++) {
    const v = i * step;
    s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${i ? "grid" : "axis"})"/>` +
      `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${i ? short(Math.abs(v)) : 0}</text>`;
  }
  list.forEach((d, i) => {
    const x = L + slot * i + (slot - bw) / 2;
    if (d.income) s += `<path d="${barPath(x, y(d.income), bw, y(0) - y(d.income), true)}" fill="var(--in)"/>`;
    if (d.expense) s += `<path d="${barPath(x, y(0), bw, y(-d.expense) - y(0), false)}" fill="var(--out)"/>`;
    if (i === 0 || (i + 1) % 5 === 0) s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${i + 1}일</text>`;
    s += `<rect data-i="${i}" x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent"/>`;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="날짜별 수익과 지출 막대 그래프. 같은 숫자는 아래 달력에 있어요.">${s}</svg>`;
  const svg = box.firstChild, tip = $("tip");
  svg.onpointermove = (e) => {
    const d = list[e.target.dataset?.i];
    if (!d) { tip.hidden = true; return; }
    tip.innerHTML = `<div class="t">${dayLabel(d.key)}</div>` +
      [["--series-1", "수익", short(d.income)], ["--series-2", "지출", short(d.expense)], ["", "남은 메소", short(d.net, "+")]].map(([c, l, v]) =>
        `<div class="row">${c ? `<span class="swatch" style="background:${getComputedStyle(svg).getPropertyValue(c)}"></span>` : ""}<span>${l}</span><span class="v">${v}</span></div>`).join("");
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - r.width - 8))}px`;
    tip.style.top = `${Math.max(8, e.clientY - r.height - 12)}px`;
  };
  svg.onpointerleave = () => { tip.hidden = true; };
}

function renderBreakdown(rows) {
  $("breakdown").innerHTML = ["income", "expense"].map((kind) => {
    const by = new Map();
    let total = 0;
    for (const r of rows) if (r.kind === kind) { by.set(r.category, (by.get(r.category) || 0) + r.meso); total += r.meso; }
    const list = [...by].sort((a, b) => b[1] - a[1]);
    return `<div><h3>${KIND[kind]}</h3>` + (list.map(([c, v]) =>
      `<div class="brow"><span class="name">${esc(c)}</span><span>${short(v)}<small>${Math.round(v / total * 100)}%</small></span>` +
      `<div class="bar"><i style="width:${v / list[0][1] * 100}%;background:var(--${kind === "income" ? "in" : "out"})"></i></div></div>`).join("")
      || `<p class="note">기록 없음</p>`) + `</div>`;
  }).join("");
}

function renderCalendar(rows) {
  const days = byDay(rows), t = today();
  let s = [...WD].map((w, i) => `<div class="wd ${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</div>`).join("");
  s += `<div class="cal-cell out"></div>`.repeat(weekday(`${state.month}-01`));
  for (let i = 1; i <= daysIn(state.month); i++) {
    const key = `${state.month}-${pad(i)}`, d = sum(days.get(key) || []);
    s += `<button type="button" class="cal-cell cal-day ${key === t ? "today" : ""}" data-day="${key}" aria-pressed="${state.day === key}" aria-label="${dayLabel(key)} 수익 ${short(d.income)} 지출 ${short(d.expense)}">` +
      `<span class="d">${i}</span>` +
      (d.income ? `<span class="amt in"><i class="swatch in"></i><span class="sgn">+</span>${short(d.income)}</span>` : "") +
      (d.expense ? `<span class="amt out"><i class="swatch out"></i><span class="sgn">−</span>${short(d.expense)}</span>` : "") + `</button>`;
  }
  $("calendar").innerHTML = s;
}

function renderList(rows) {
  const f = $("listFilter");
  f.innerHTML = [["all", "전체"], ["income", "수익"], ["expense", "지출"], ["item", "아이템"]].map(([k, l]) =>
    `<button type="button" class="chip" data-f="${k}" aria-pressed="${state.filter === k}">${l}</button>`).join("") +
    (state.day ? `<button type="button" class="chip" data-f="day" aria-pressed="true" aria-label="${dayLabel(state.day)} 거르기 풀기">${dayLabel(state.day)} ✕</button>` : "");
  const shown = rows.filter((r) => (state.filter === "all" || (state.filter === "item" ? r.item : r.kind === state.filter)) && (!state.day || r.date === state.day));
  $("listCount").textContent = `${shown.length}건`;
  $("list").innerHTML = [...byDay(shown)].map(([day, items]) =>
    `<div class="day-head"><span>${dayLabel(day)}</span></div>` + items.map((r) =>
      `<div class="item"><i class="swatch ${r.kind === "income" ? "in" : "out"}"></i>` +
      `<div class="what">${esc(r.item || r.category)}${r.item || r.memo || r.char_name ? `<small>${esc([r.item && r.category, r.char_name, r.memo].filter(Boolean).join(" · "))}</small>` : ""}</div>` +
      `<div class="amt" title="${comma(r.meso)} 메소">${short(r.kind === "income" ? r.meso : -r.meso, "+")}</div>` +
      `<div class="btns">${r.auto ? `<span class="auto">자동</span>` :
        (r.image ? `<button type="button" class="photo-btn" data-img="${r.id}">사진</button>` : "") +
        `<button type="button" class="photo-btn" data-edit="${r.id}">고치기</button><button type="button" class="photo-btn" data-del="${r.id}">지우기</button>`}</div></div>`).join("")).join("")
    || `<div class="empty">보여 줄 기록이 없어요.</div>`;
}

// ── 입력 ──────────────────────────────────────
function catList(kind) { // 기본 항목 + 전에 직접 적었던 항목
  const used = state.rows.filter((r) => !r.auto && r.kind === kind).map((r) => r.category);
  return [...new Set([...CATS[kind], ...used])];
}
function renderForm() {
  $("formTitle").textContent = state.editing ? "기록 고치기" : "기록하기";
  $("formWorld").textContent = state.world;
  $("submit").textContent = state.editing ? "고친 내용 저장" : "저장";
  $("cancelEdit").hidden = !state.editing;
  $("kinds").innerHTML = ["expense", "income"].map((k) =>
    `<button type="button" data-kind="${k}" style="--k:var(--${k === "income" ? "in" : "out"})" aria-pressed="${state.kind === k}">${KIND[k]}</button>`).join("");
  $("cats").innerHTML = [...catList(state.kind), CUSTOM].map((c) =>
    `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="${c === CUSTOM ? state.custom : !state.custom && state.cat === c}">${esc(c)}</button>`).join("");
  $("customCat").hidden = !state.custom;
  $("itemBox").hidden = !hasItem();
  $("itemLbl").textContent = TRADE.includes(state.cat) ? "아이템 이름" : "아이템 이름 (선택)";
  $("imgPreview").hidden = !state.img?.url;
  if (state.img?.url) $("imgPreview").src = state.img.url; else $("imgPreview").removeAttribute("src");
  $("imgClear").hidden = !state.img;
  $("imgHint").textContent = state.img ? (state.img.url ? "" : "저장된 사진 있음") : "Win+Shift+S로 캡처한 뒤 여기서 Ctrl+V";
}
const hasItem = () => !state.custom && ITEM.includes(state.cat);
function setImage(img) {
  if (state.img?.url) URL.revokeObjectURL(state.img.url);
  state.img = img;
}
async function attach(file) { // 크기를 줄여 JPEG 로 바꿔 붙임
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", .88));
    if (!hasItem()) Object.assign(state, { kind: "expense", cat: TRADE[0], custom: false });
    setImage({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
    $("formErr").textContent = "";
    renderForm();
    if (!$("item").value) $("item").focus();
  } catch { $("formErr").textContent = "이 사진은 읽을 수 없어요"; }
}
$("imgPick").onclick = () => $("imgFile").click();
$("imgFile").onchange = (e) => { if (e.target.files[0]) attach(e.target.files[0]); e.target.value = ""; };
$("imgClear").onclick = () => { setImage(null); renderForm(); };
addEventListener("paste", (e) => {
  const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
  if (!file || $("main").hidden || state.page !== "ledger") return;
  e.preventDefault();
  attach(file);
});

function closeViewer() {
  if ($("viewer").hidden) return;
  $("viewer").hidden = true;
  if ($("viewerImg").src) URL.revokeObjectURL($("viewerImg").src);
  $("viewerImg").removeAttribute("src");
}
async function openViewer(row, button) {
  button.disabled = true;
  try {
    $("viewerImg").src = URL.createObjectURL(await getImage(row.image));
    $("viewerTitle").textContent = `${row.item || row.category} · ${short(row.meso)}`;
    $("viewerPic").hidden = false; $("viewerBody").hidden = true;
    $("viewer").hidden = false;
    $("viewerClose").focus();
  } catch (x) { toast(why(x)); } finally { button.disabled = false; }
}
$("viewerClose").onclick = closeViewer;
$("viewer").onclick = (e) => { if (e.target === $("viewer")) closeViewer(); };
addEventListener("keydown", (e) => { if (e.key === "Escape") closeViewer(); });

function hint() {
  const text = $("amount").value.trim(), v = parseMeso(text);
  $("amountHint").textContent = !text ? "" : v === null ? "5억, 3억 2000만처럼 적어 주세요"
    : v < 1e4 ? `${comma(v)} 메소 — 억이나 만을 빠뜨리지 않았나요?` : `${short(v)} (${comma(v)} 메소)`;
}
function resetForm() {
  state.editing = null;
  state.newId = crypto.randomUUID();
  state.custom = false;
  setImage(null);
  $("amount").value = $("item").value = $("memo").value = $("customCat").value = $("formErr").textContent = "";
  hint();
}

let toastTimer;
function toast(text, label, action) {
  const t = $("toast");
  t.textContent = text;
  if (label) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = () => { t.hidden = true; action(); };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, label ? 10000 : 3000);
}

const payload = (r) => ({ id: r.id, kind: r.kind, category: r.category, meso: r.meso, entry_date: r.date, memo: r.memo, item: r.item || "", char_name: r.char_name || "", world: r.world, image: r.image || null });
function putRow(row) { // 화면에 바로 반영
  state.rows = [row, ...state.rows.filter((r) => r.id !== row.id)]
    .sort((a, b) => b.date.localeCompare(a.date) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

$("form").onsubmit = async (e) => {
  e.preventDefault();
  const meso = parseMeso($("amount").value.trim());
  const category = (state.custom ? $("customCat").value : state.cat).trim();
  const date = $("date").value;
  const err = !category ? "항목 이름을 적어 주세요"
    : category === AUTO || category === CUSTOM ? "다른 항목 이름을 써 주세요"
    : !state.custom && TRADE.includes(state.cat) && !$("item").value.trim() ? "아이템 이름을 적어 주세요"
      : meso === null || meso < 1 ? "금액을 5억, 3억 2000만처럼 적어 주세요"
        : meso > MAX ? "금액이 너무 커요" : !date ? "날짜를 골라 주세요" : "";
  $("formErr").textContent = err;
  if (err) return;
  const old = state.rows.find((r) => r.id === state.editing);
  const row = { id: old ? old.id : state.newId, world: old ? old.world : state.world, kind: state.kind, category, meso, date, memo: $("memo").value.trim(), item: hasItem() ? $("item").value.trim() : "", char_name: hasItem() && $("item").value.trim() ? $("charSel").value : "", image: (hasItem() && state.img?.id) || null, created_at: old ? old.created_at : new Date().toISOString() };
  $("submit").disabled = $("cancelEdit").disabled = true;
  try {
    if (row.image && state.img.blob) await sendImage(row.image, state.img.blob);
    await api("POST", payload(row));
    putRow(row);
    state.cat = category;
    state.month = date.slice(0, 7);
    if (state.day !== date) state.day = null;
    resetForm();
    render();
    toast(`${KIND[row.kind]} ${short(meso)} ${old ? "고쳤어요" : "저장했어요"}`);
  } catch (x) {
    if (x.status === 401) lock(x.message);
    else $("formErr").textContent = `저장하지 못했어요: ${why(x)}`;
  } finally {
    $("submit").disabled = $("cancelEdit").disabled = false;
  }
};
$("cancelEdit").onclick = () => { resetForm(); $("date").value = today(); renderForm(); };
$("amount").oninput = hint;
$("kinds").onclick = (e) => {
  const k = e.target.dataset.kind;
  if (!k || k === state.kind) return;
  state.kind = k; state.cat = CATS[k][0]; state.custom = false;
  renderForm();
};
$("cats").onclick = (e) => {
  const c = e.target.dataset.cat;
  if (!c) return;
  state.custom = c === CUSTOM;
  if (!state.custom) state.cat = c;
  renderForm();
  if (state.custom) $("customCat").focus();
};

$("list").onclick = async (e) => {
  const { edit, del, img } = e.target.dataset;
  const row = state.rows.find((r) => r.id === (edit || del || img));
  if (!row) return;
  if (img) return openViewer(row, e.target);
  if (edit) {
    Object.assign(state, { editing: row.id, kind: row.kind, cat: row.category, custom: false });
    $("amount").value = comma(row.meso); $("date").value = row.date; $("memo").value = row.memo; $("item").value = row.item || ""; setFormChar(row.char_name || "");
    setImage(row.image ? { id: row.image } : null);
    $("formErr").textContent = "";
    hint(); renderForm();
    $("formCard").scrollIntoView({ block: "center" });
    $("amount").focus({ preventScroll: true });
    return;
  }
  e.target.disabled = true;
  try {
    await api("DELETE", null, `?id=${row.id}`);
    state.rows = state.rows.filter((r) => r.id !== row.id);
    if (state.editing === row.id) resetForm();
    render();
    toast(`${row.category} ${short(row.meso)} 지웠어요`, "되돌리기", async () => {
      try { await api("POST", payload(row)); putRow(row); render(); } catch (x) { toast(`되돌리지 못했어요: ${why(x)}`); }
    });
  } catch (x) {
    e.target.disabled = false;
    if (x.status === 401) lock(x.message);
    else toast(`지우지 못했어요: ${why(x)}`);
  }
};
$("listFilter").onclick = (e) => {
  const f = e.target.dataset.f;
  if (!f) return;
  if (f === "day") state.day = null; else state.filter = f;
  render();
};
$("calendar").onclick = (e) => {
  const day = e.target.closest("[data-day]")?.dataset.day;
  if (!day) return;
  state.day = state.day === day ? null : day;
  if (state.day && !state.editing) $("date").value = day; // 그날 기록을 이어서 적기 쉽게
  render();
  document.querySelector(`[data-day="${day}"]`).focus({ preventScroll: true });
};
$("pages").onclick = (e) => {
  const p = e.target.dataset.page;
  if (!p || p === state.page) return;
  localStorage.setItem(PAGE_NAME, p);
  state.page = p;
  render();
  drawExp(); // 숨어 있는 동안에는 너비를 몰라 그래프를 다시 그림
};
$("worlds").onclick = (e) => {
  const w = e.target.dataset.world;
  if (!w || w === state.world) return;
  localStorage.setItem(WORLD_NAME, w);
  state.world = w; state.day = null;
  resetForm(); // 적던 금액이 다른 월드에 저장되지 않게 비움
  pickWorldChars();
  render();
};
const goMonth = (ym) => { state.month = ym; state.day = null; render(); };
$("prevMonth").onclick = () => goMonth(moveMonth(state.month, -1));
$("nextMonth").onclick = () => goMonth(moveMonth(state.month, 1));
$("thisMonth").onclick = () => goMonth(today().slice(0, 7));
$("reload").onclick = load;
$("share").onclick = async () => {
  try {
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}#key=${encodeURIComponent(state.key)}`);
    toast("복사했어요. 이 주소로 누구나 가계부를 열 수 있으니 나한테만 보내세요.");
  } catch { toast("복사하지 못했어요"); }
};
$("lockForm").onsubmit = (e) => { e.preventDefault(); state.key = $("lockKey").value.trim(); $("lockKey").value = ""; load(); };
let resizeTimer;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (!$("main").hidden) { renderDaily(inMonth(state.month)); drawExp(); } }, 150);
});

// ── 연습용 데이터 (?demo) ───────────────────────
let demo = null;
function demoApi(method, body, query) {
  if (query.startsWith("?nexon=")) return demoNexon(new URLSearchParams(query));
  if (!demo) {
    const at = (back) => new Date(Date.now() + 9 * 3600e3 - back * 86400e3).toISOString().slice(0, 10);
    const e = (back, kind, category, eok, memo = "", item = "", char_name = "", world = WORLDS[0]) => ({ item, char_name, world, image: null, id: crypto.randomUUID(), kind, category, meso: Math.round(eok * 1e8), entry_date: at(back), memo, created_at: `${at(back)}T03:00:00Z` });
    demo = {
      entries: [
        e(0, "expense", "소모품", .35), e(1, "income", "보스 결정석", 14.2, "주간 보스"), e(2, "expense", "스타포스", 9.7, "22성", "연습용 장갑", "연베"),
        e(4, "income", "아이템 판매", 6.5, "", "연습용 반지"), e(6, "expense", "큐브·잠재", 4.1), e(8, "income", "보스 결정석", 13.6), e(9, "expense", "아이템 구매", 7, "", "연습용 투핸드소드", "연베"),
        e(13, "expense", "조각 구매", 2.4), e(5, "income", "보스 결정석", 3.3, "챌린저스 연습", "", "", WORLDS[1]), e(33, "income", "보스 결정석", 12.8), e(36, "expense", "스타포스", 15.3),
      ],
      collections: [3, 11, 30].map((b, i) => ({ id: i + 1, nickname: "연습 캐릭터", meso: [1132081067, 950032126, 818000000][i], created_at: `${at(b)}T03:00:00Z`, entry_date: at(b) })).map((c) => ({ ...c, gross: c.meso, meso: Math.trunc(c.meso * 97 / 100) })),
    };
  }
  if (method === "POST") demo.entries = [{ ...body, created_at: new Date().toISOString() }, ...demo.entries.filter((x) => x.id !== body.id)];
  if (method === "DELETE") demo.entries = demo.entries.filter((x) => x.id !== query.slice(4));
  return Promise.resolve(structuredClone(demo));
}
