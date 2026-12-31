// 메이플 가계부 - 할당량 계산: 목표 레벨과 날짜를 정하면 하루·일주일에 얼마나 해야 하는지 거꾸로 계산
// ledger-whatif.js 다음, ledger-gear.js 앞에 불러옴. 사냥 시간 말고는 만약에 계산기에서 고른 조건을 씀
"use strict";

const PLAN_SAVE = "maple-ledger-plan-";
const planState = { name: "", level: GOAL, date: "" };
const dayEnd = (key) => Date.parse(`${key}T00:00:00Z`) - 9 * 3600e3 + 86400e3;
const addMonths = (key, n) => { // 1월 31일 + 1달 = 2월 마지막 날
  const [y, m, d] = key.split("-").map(Number), last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};

// 오늘 할당량이 하루 종일 그대로 있도록 어제 끝난 때의 경험치에서 시작 (기록이 없으면 지금부터)
function planStart(d) {
  const at = Date.parse(d.at), before = kstDay(at - 86400e3), old = d.days[before];
  return old ? { now: old, at: dayEnd(before), gain: Math.max(0, sumExp(d.now) - sumExp(old)) } : { now: d.now, at, gain: null };
}
// key 값 하나만 바꿔서 목표일 안에 닿는 가장 작은 값. 최대로 해도 안 되면 null
function solve(from, s, key, max, level, end) {
  const hit = (v) => simulate(from.now, from.at, { ...s, [key]: v }, "", level, end).at <= end;
  if (hit(0)) return 0;
  if (!hit(max)) return null;
  let lo = 0, hi = max;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (hit(mid)) hi = mid; else lo = mid; }
  return hi;
}
function quota(d, s, level, date) {
  const from = planStart(d), end = dayEnd(date), left = REACH[level - FIRST] - sumExp(from.now), days = (end - from.at) / 86400e3;
  const hours = solve(from, s, "hours", 24, level, end), use = { ...s, hours: hours ?? 24 };
  const short = hours === null || hours > s.hours; // 지금 고른 사냥 시간으로는 모자람
  return {
    from, left, days, perDay: left / days, hours, use, short, run: simulate(from.now, from.at, use, "", level),
    sauna: short ? solve(from, s, "sauna", 168, level, end) : null,
    more: short ? solve(from, s, "extra", 1e4, level, end) - s.extra : 0,
  };
}

function drawPlan(d) { // drawIf 가 부름. d 가 없으면 숨김
  $("planCard").hidden = !d;
  if (!d) { planState.name = ""; return; }
  const level = d.now[0], name = expState.char.name;
  if (planState.name !== `${name}|${level}`) {
    planState.name = `${name}|${level}`;
    let old = {};
    try { old = JSON.parse(localStorage.getItem(PLAN_SAVE + name)) || {}; } catch { /* 망가진 값은 버림 */ }
    planState.level = Number.isInteger(old.level) && old.level > level && old.level <= GOAL ? old.level : GOAL;
    planState.date = /^\d{4}-\d\d-\d\d$/.test(old.date) ? old.date : addMonths(today(), 6);
    $("planLevel").innerHTML = Array.from({ length: GOAL - level }, (_, i) => GOAL - i).map((l) => `<option value="${l}">${l}레벨</option>`).join("");
    $("planLevel").value = planState.level;
    $("planDate").value = planState.date;
    $("planDate").min = today();
  }
  for (const b of $("planTerms").children) b.setAttribute("aria-pressed", addMonths(today(), Number(b.dataset.months)) === planState.date);
  drawPlanResult(d);
}
function drawPlanResult(d) {
  const box = $("planResult"), { level, date } = planState, s = ifState.s, day = today();
  const say = (t) => { box.innerHTML = `<div class="empty">${t}</div>`; };
  if (d.now[0] < IF_MIN) return say(`${IF_MIN}레벨부터 계산할 수 있어요.`);
  if (date < day) return say("목표 날짜가 지났어요. 날짜를 다시 골라 주세요.");
  if (date > addMonths(day, 240)) return say("20년 안의 날짜로 골라 주세요.");
  const q = quota(d, s, level, date), speed = ifState.speed;
  const h = huntWeek(q.from.now[0], q.use), mobs = (h.trainH * s.trainKills + h.restH * s.kills) / 7;
  const rate = (n) => `${(n / NEED[d.now[0] - FIRST] * 100).toFixed(2)}%`, both = (n) => `${jo(n)} (${rate(n)})`; // 지금 레벨 기준 퍼센트
  const head = q.hours === null ? `<p class="exp-day none">하루 24시간 사냥해도 이 날짜에는 못 맞춰요</p>` +
      (q.run.goal ? `<p class="if-diff">지금 고른 조건에서 가장 빠른 날은 <b>${longDay(q.run.goal)}</b>이에요.</p>` : "")
    : q.hours === 0 ? `<p class="exp-day">사냥 안 해도 돼요</p><p class="if-diff">아래 할 일만 해도 목표일까지 ${level}레벨이 돼요.</p>`
      : `<p class="exp-day">하루 사냥 ${hourText(q.hours)}</p><p class="if-diff">아래 할 일까지 매일 하면 <b>${shortDay(date)}</b>에 ${level}레벨이 돼요.</p>`;
  const gain = q.from.gain !== null && kstDay(Date.parse(d.at)) === day ? q.from.gain : null;
  const pct = gain === null ? 0 : gain / q.perDay * 100;
  const tiles = [
    ["하루 할당량 (평균)", both(q.perDay), `${level}레벨까지 ${jo(q.left)}`],
    ["일주일 할당량", both(q.perDay * 7), `목표일까지 ${comma(Math.ceil(q.days))}일`],
    ["최근 하루 평균", speed === null ? "–" : both(speed), speed === null ? "" : speed >= q.perDay ? "이 속도면 충분해요" : `하루 ${both(q.perDay - speed)} 더 필요해요`],
  ];
  const bar = gain === null ? "" : `<h3>오늘 할당량</h3><div class="exp-bar" role="img" aria-label="오늘 할당량의 ${Math.floor(pct)}%"><b style="width:${Math.min(100, pct)}%"></b></div><div class="exp-ends"><span>오늘 ${both(gain)} 올림</span><span>${gain >= q.perDay ? `달성! (할당량의 ${Math.floor(pct)}%)` : `${both(q.perDay - gain)} 남음`}</span></div>`;
  const items = ITEMS.filter(([id]) => s.items[id].mode === "week" && s.items[id].n > 0).map(([id, name]) => [name, "", `${s.items[id].n}개`]);
  const rows = [
    ...(q.hours ? [["사냥", `${hourText(q.hours)}<small>약 ${comma(Math.round(mobs / 100) * 100)}마리</small>`, hourText(q.hours * 7)]] : []),
    ...(q.hours && h.trainH ? [["한계수련", "", `동력석 ${Math.floor(h.trainH * s.trainKills / 9000 + 1e-6)}개<small>사냥 중 ${hourText(h.trainH)}</small>`]] : []),
    ...(q.hours ? items : []),
    ...(s.park ? [["몬스터파크", `${s.park}판`, `${s.park * 7}판`]] : []),
    ...(s.sauna ? [["사우나", hourText(s.sauna / 7), hourText(s.sauna)]] : []),
    ...(s.epic >= 0 ? [["에픽던전", "", s.epic ? `1번 (${s.epic}배 추가)` : "1번 (기본)"]] : []),
    ...(s.quest ? [["일일 퀘스트", "전부", ""]] : []),
    ...(s.extra ? [["그 밖에", jo(s.extra * 1e12), jo(s.extra * 7e12)]] : []),
  ];
  const table = q.hours === null || !rows.length ? "" : `<h3>할 일</h3><div class="if-scroll"><table class="if-table plan-table"><thead><tr><th>항목</th><th>하루</th><th>일주일</th></tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const other = !q.short ? "" : `<h3>사냥을 하루 ${hourText(s.hours)}만 한다면</h3><ul class="plan-other">` +
    (q.sauna === null ? "" : `<li>사우나를 일주일에 <b>${hourText(q.sauna)}</b> 하거나</li>`) +
    `<li>다른 곳에서 하루 <b>${both(q.more * 1e12)}</b>를 더 얻어야 해요.</li></ul>`;
  const steps = q.hours !== null && q.run.levels.length > 1 ? `<h3>중간 목표</h3><ol class="exp-steps">${q.run.levels.slice(-10).map((x) => `<li class="${x.level === level ? "goal" : ""}"><b>${x.level}</b><span>${shortDay(x.day)}</span></li>`).join("")}</ol>` : "";
  const put = q.hours ? `<button class="btn" type="button" data-put="${Math.min(24, Math.ceil(q.hours * 100) / 100)}">이 사냥 시간을 아래 계산기에 넣기</button>` : "";
  box.innerHTML = head + `<div class="exp-tiles">${tiles.map(([l, v, t]) => `<div><div class="label">${l}</div><div class="value">${v}</div><div class="detail">${t}</div></div>`).join("")}</div>` + bar + table + put + other + steps;
}

function setPlan(change) {
  Object.assign(planState, change);
  localStorage.setItem(PLAN_SAVE + expState.char.name, JSON.stringify({ level: planState.level, date: planState.date }));
  drawPlan(expState.data.get(expState.char.name));
}
$("planLevel").onchange = (e) => setPlan({ level: Number(e.target.value) });
$("planDate").onchange = (e) => { if (e.target.value) setPlan({ date: e.target.value }); };
$("planTerms").onclick = (e) => {
  const n = Number(e.target.dataset.months);
  if (!n) return;
  const date = addMonths(today(), n);
  $("planDate").value = date;
  setPlan({ date });
};
$("planResult").onclick = (e) => {
  const v = Number(e.target.dataset.put);
  if (!v) return;
  ifState.s.hours = v;
  localStorage.setItem(IF_SAVE + expState.char.name, JSON.stringify(ifState.s));
  ifState.name = "";
  drawExp();
  toast("계산기에 넣었어요");
};
