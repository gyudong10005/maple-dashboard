// 메이플 가계부 - 300레벨 예상일 (넥슨 오픈 API 의 하루 끝 경험치로 계산)
// ledger.js 다음, ledger-gear.js 앞에 불러옴. Data based on NEXON Open API
"use strict";

const EXP_CHAR = "maple-ledger-exp-char";
const EXP_BASE = "maple-ledger-exp-base";
const BASES = [[7, "최근 7일"], [14, "최근 2주"], [28, "최근 4주"]]; // 하루 평균을 낼 기간
const GOAL = 300, FIRST = 200;
// 200~299레벨에서 다음 레벨까지 필요한 경험치 (2026-12-17 패치 1.2.422 기준. 299레벨은 이때 26.67% 줄었음)
const NEED = [
  2207026470, 2471869646, 2768494003, 3100713283, 3472798876, 3889534741, 4356278909, 4879032378, 5464516263, 6120258214,
  7344309856, 8152183940, 9048924173, 10044305832, 11149179473, 13379015367, 14583126750, 15895608157, 17326212891, 18885572051,
  22662686461, 24249074513, 25946509728, 27762765408, 29706158986, 35647390783, 38142708137, 40812697706, 43669586545, 46726457603,
  56071749123, 57753901596, 59486518643, 61271114202, 63109247628, 75731097153, 78003030067, 80343120969, 82753414598, 85236017035,
  102283220442, 105351717055, 108512268566, 111767636622, 115120665720, 138144798864, 142289142829, 146557817113, 150954551626, 155483188174,
  186579825808, 192177220582, 197942537199, 203880813314, 209997237713, 216297154844, 222786069489, 229469651573, 236353741120, 243444353353,
  1731919984062, 1749239183902, 1766731575741, 1784398891498, 1802242880412, 2342915744535, 2366344901980, 2390008350999, 2413908434508, 2438047518853,
  5412465491853, 5466590146771, 5521256048238, 5576468608720, 5632233294807, 11377111255510, 12514822381061, 13766304619167, 15142935081083, 16657228589191,
  33647601750165, 37012361925181, 40713598117699, 44784957929468, 49263453722414, 99512176519276, 109463394171203, 120409733588323, 132450706947155, 145695777641870,
  294305470836577, 323736017920234, 356109619712257, 391720581683482, 430892639851830, 870403132500696, 957443445750765, 1053187790325841, 1158506569358425, 1274357226294267,
];
const REACH = NEED.reduce((a, n) => [...a, a.at(-1) + n], [0]); // REACH[i] = 200레벨 0% 에서 (200+i)레벨 0% 까지
const expState = { char: null, data: new Map(), error: "", base: BASES.some(([n]) => n === Number(localStorage.getItem(EXP_BASE))) ? Number(localStorage.getItem(EXP_BASE)) : 14 };

const sumExp = ([level, exp]) => level >= GOAL ? REACH.at(-1) : level < FIRST ? 0 : REACH[level - FIRST] + exp;
const jo = (n) => `${(n / 1e12).toLocaleString("ko-KR", { maximumFractionDigits: n < 1e12 ? 2 : 1 })}조`;
const kstDay = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const shortDay = (key) => `${key.slice(2, 4)}년 ${+key.slice(5, 7)}월 ${+key.slice(8)}일`;
const longDay = (key) => `${key.slice(0, 4)}년 ${dayLabel(key)}`;

// d = {now: [레벨, 경험치], at, days: {날짜: [레벨, 경험치] 또는 null}} → 속도와 예상일
function forecast(d, base = 14) {
  const at = Date.parse(d.at), here = sumExp(d.now), left = REACH.at(-1) - here;
  const end = (key) => Date.parse(`${key}T00:00:00Z`) - 9 * 3600e3 + 86400e3; // 그날이 끝난 시각
  const known = Object.keys(d.days).filter((k) => d.days[k]).sort();
  const pace = (n) => { // 최근 n일 (기록이 모자라면 있는 만큼) 하루 평균
    const from = known.find((k) => end(k) >= at - (n + .5) * 86400e3);
    const span = from ? (at - end(from)) / 86400e3 : 0;
    return span < 1 ? null : { perDay: Math.max(0, here - sumExp(d.days[from])) / span, days: Math.round(span) };
  };
  const when = (p, need) => { // 너무 먼 날(20년 뒤)은 알려 주지 않음
    const n = p?.perDay ? need / p.perDay : Infinity;
    return n < 7300 ? kstDay(at + n * 86400e3) : null;
  };
  const speed = pace(base), bases = BASES.map(([n, name]) => { const p = pace(n); return { n, name, perDay: p?.perDay ?? null, day: when(p, left) }; });
  const levels = [];
  for (let l = d.now[0] + 1; l <= GOAL; l++) levels.push({ level: l, day: when(speed, REACH[l - FIRST] - here) });
  const today = kstDay(at);
  const daily = [...known, today].map((k, i, a) => { // 바로 전날 기록이 있는 날만
    const before = a[i - 1];
    return before && end(k) - end(before) === 86400e3 ? { key: k, gain: Math.max(0, (k === today ? here : sumExp(d.days[k])) - sumExp(d.days[before])) } : null;
  }).filter(Boolean);
  return { left, speed, bases, goal: when(speed, left), levels, daily };
}

function pickExpChars() { // 보고 있는 월드에서 300레벨까지 볼 캐릭터
  const list = gearState.chars.filter((c) => c.level >= FIRST);
  const saved = localStorage.getItem(EXP_CHAR + state.world);
  expState.char = list.find((c) => c.name === saved) || list.find((c) => c.name === "연베") || list[0] || null;
  $("expChar").innerHTML = list.map((c) => `<option value="${esc(c.name)}">${esc(c.name)} · Lv.${c.level} ${esc(c.job || "")}</option>`).join("");
  $("expChar").value = expState.char?.name || "";
  $("expChar").hidden = !expState.char;
  loadExp();
}
async function loadExp() {
  const c = expState.char;
  expState.error = "";
  drawExp();
  if (!c || (expState.data.has(c.name) && Date.now() - Date.parse(expState.data.get(c.name).at) < 600e3)) return;
  try { expState.data.set(c.name, await nx(`exp&ocid=${c.ocid}`)); } catch (e) { if (c === expState.char) expState.error = why(e); }
  if (c === expState.char) drawExp();
}

function drawExp() {
  const box = $("exp"), c = expState.char, d = c && expState.data.get(c.name);
  if (!d) {
    const text = gearState.noKey ? "넥슨 API 키를 넣으면 볼 수 있어요." : gearState.error || expState.error || (gearState.chars && !c ? "이 월드에는 200레벨이 넘는 캐릭터가 없어요." : "경험치를 불러오는 중… 처음에는 10초쯤 걸려요.");
    box.innerHTML = `<div class="empty">${esc(text)}</div>`;
    drawIf(null);
    return;
  }
  const [level, exp] = d.now, pct = level >= GOAL ? 100 : exp / NEED[level - FIRST] * 100;
  if (level >= GOAL) { box.innerHTML = `<p class="exp-day">300레벨 달성!</p><p class="exp-sub">지금 Lv.${level}이에요.</p>`; drawIf(null); return; }
  const f = forecast(d, expState.base);
  const old = d.stale || d.error ? `<p class="note"><b>${when(d.at)}에 받은 경험치예요.</b> ${esc(d.stale || `${d.error}. 받은 날까지만으로 계산했어요`)}</p>` : "";
  const dday = f.goal && Math.round((Date.parse(f.goal) - Date.parse(today())) / 86400e3);
  const head = f.goal
    ? `<p class="exp-day">${longDay(f.goal)} <span class="exp-dday">${dday > 0 ? `D-${comma(dday)}` : "오늘"}</span></p>`
    : `<p class="exp-day none">${f.speed ? (f.speed.perDay ? "이 속도로는 20년 넘게 걸려요" : `${BASES.find(([n]) => n === expState.base)[1]} 동안 오른 경험치가 없어요`) : "아직 기록이 모자라요"}</p>`;
  const whole = level >= 290 ? 290 : level >= 280 ? 280 : level >= 260 ? 260 : 200; // 막대 왼쪽 끝
  const base = REACH[whole - FIRST], done = (sumExp(d.now) - base) / (REACH.at(-1) - base) * 100;
  const marks = f.levels.slice(0, -1).filter((x) => (GOAL - whole) <= 10).map((x) => `<i style="left:${(REACH[x.level - FIRST] - base) / (REACH.at(-1) - base) * 100}%"></i>`).join("");
  const tiles = [
    ["지금", `Lv.${level}`, `${pct.toFixed(3)}%`],
    ["300까지 남은 경험치", jo(f.left), `${whole}~300 구간의 ${done.toFixed(1)}% 완료`],
    [`하루 평균${f.speed ? ` (최근 ${f.speed.days}일)` : ""}`, f.speed ? jo(f.speed.perDay) : "–", f.speed ? `지금 레벨의 ${(f.speed.perDay / NEED[level - FIRST] * 100).toFixed(2)}%` : ""],
  ];
  const steps = f.levels.length > 1 && f.goal ? `<h3>레벨별 예상일</h3><ol class="exp-steps">${f.levels.slice(-10).map((x) => `<li class="${x.level === GOAL ? "goal" : ""}"><b>${x.level}</b><span>${x.day ? shortDay(x.day) : "–"}</span></li>`).join("")}</ol>` : "";
  const pick = `<div class="exp-bases" role="group" aria-label="예상에 쓸 속도">${f.bases.map((b) => `<button type="button" data-base="${b.n}" aria-pressed="${b.n === expState.base}"><b>${b.name}</b><span>${b.day ? shortDay(b.day) : "–"}</span></button>`).join("")}</div>`;
  box.innerHTML = old + head + pick +
    `<div class="exp-bar" role="img" aria-label="${whole}레벨에서 300레벨까지 ${done.toFixed(1)}% 완료"><b style="width:${done}%"></b>${marks}</div><div class="exp-ends"><span>${whole}</span><span>300</span></div>` +
    `<div class="exp-tiles">${tiles.map(([l, v, s]) => `<div><div class="label">${l}</div><div class="value">${v}</div><div class="detail">${s}</div></div>`).join("")}</div>` + steps +
    (f.daily.length ? `<h3>하루에 오른 경험치</h3><div class="chart" id="expDaily"></div>` : "");
  if (f.daily.length) drawExpDaily(f, NEED[level - FIRST]);
  drawIf(d, f);
}

function drawExpDaily(f, need) {
  const box = $("expDaily"), list = f.daily, max = Math.max(...list.map((x) => x.gain));
  if (!max) { box.innerHTML = `<div class="empty">오른 경험치가 없어요.</div>`; return; }
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw), top = Math.ceil(max / step) * step;
  const W = Math.max(280, box.clientWidth), H = 170, L = 58, R = 4, T = 10, B = 24;
  const y = (v) => T + (top - v) / top * (H - T - B), slot = (W - L - R) / list.length, bw = Math.max(3, Math.min(22, slot * .66));
  let s = "";
  for (let v = 0; v <= top + step / 2; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${v ? "grid" : "axis"})"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v ? jo(v) : 0}</text>`;
  const every = Math.ceil(list.length / (W < 500 ? 4 : 7));
  list.forEach((d, i) => {
    const x = L + slot * i;
    if (d.gain) s += `<path d="${barPath(x + (slot - bw) / 2, y(d.gain), bw, y(0) - y(d.gain), true)}" fill="var(--in)"/>`;
    if ((list.length - 1 - i) % every === 0) s += `<text x="${Math.min(x + slot / 2, W - 18)}" y="${H - 6}" text-anchor="middle">${+d.key.slice(5, 7)}/${+d.key.slice(8)}</text>`;
    s += `<rect data-i="${i}" x="${x}" y="${T}" width="${slot}" height="${H - T - B}" fill="transparent"/>`;
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 ${list.length}일 동안 하루에 오른 경험치 막대 그래프">${s}</svg>` +
    `<details class="exp-table"><summary>표로 보기</summary>${[...list].reverse().map((d) => `<div class="g-row"><span>${dayLabel(d.key)}</span><b>${jo(d.gain)}</b></div>`).join("")}</details>`;
  const svg = box.firstChild, tip = $("tip");
  svg.onpointermove = (e) => {
    const d = list[e.target.dataset?.i];
    if (!d) { tip.hidden = true; return; }
    tip.innerHTML = `<div class="t">${dayLabel(d.key)}${d.key === today() ? " · 지금까지" : ""}</div><div class="row"><span>오른 경험치</span><span class="v">${jo(d.gain)}</span></div><div class="row"><span>지금 레벨의</span><span class="v">${(d.gain / need * 100).toFixed(2)}%</span></div>`;
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - r.width - 8))}px`;
    tip.style.top = `${Math.max(8, e.clientY - r.height - 12)}px`;
  };
  svg.onpointerleave = () => { tip.hidden = true; };
}
$("exp").onclick = (e) => {
  const n = Number(e.target.closest("[data-base]")?.dataset.base);
  if (!n) return;
  expState.base = n;
  localStorage.setItem(EXP_BASE, n);
  drawExp();
  document.querySelector(`[data-base="${n}"]`).focus({ preventScroll: true });
};
$("expChar").onchange = (e) => {
  expState.char = gearState.chars.find((c) => c.name === e.target.value);
  localStorage.setItem(EXP_CHAR + state.world, expState.char.name);
  loadExp();
};

function demoExp(ocid) { // 연습용: 하루 10~30조씩 오른 296레벨 / 쉬고 있는 부캐
  const main = ocid === "demo1", level = main ? 296 : 260, days = {};
  let exp = main ? 7e14 : 9e11;
  for (let i = 1; i <= 28; i++) {
    if (main) exp -= (10 + (i * 7) % 20) * 1e12;
    days[kstDay(Date.now() - i * 86400e3)] = [level, exp];
  }
  return { now: [level, main ? 7e14 : 9e11], days, error: "", at: new Date().toISOString() };
}
