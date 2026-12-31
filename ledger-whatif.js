// 메이플 가계부 - 만약에 계산기: 사냥·도핑·한계수련·콘텐츠를 골라 300레벨 예상일을 봄
// ledger-exp.js 다음, ledger-gear.js 앞에 불러옴. 고른 값은 이 기기에만 저장
// 값 출처: meaegi.com/exp (2026-12-17 패치 1.2.422 기준, 넥슨 공식 표는 아님)
"use strict";

const IF_SAVE = "maple-ledger-whatif-";
const IF_MIN = 280, KILLS = 19200; // 40마리 × 1시간 480번
// 몬스터 레벨 → 40마리 맵을 1시간 다 잡을 때 경험치 (억. 레벨 차이 배율과 추가 경험치는 빼고)
const FIELD = { 280: 660, 281: 668.5, 282: 676.5, 283: 686, 284: 694, 285: 780, 286: 789, 287: 799.5, 288: 810, 289: 819, 290: 920.5, 291: 930.5, 292: 942.4, 293: 954, 294: 964.5, 295: 1083.3, 296: 1096.7, 297: 1110, 298: 1121.7, 299: 1135 };
const PLACE = { 280: "서쪽 외곽지역", 281: "동쪽 외곽지역", 282: "최하층 통로 2", 283: "최하층 통로 6", 284: "최상층 통로 2", 285: "거대 산호 군락 2", 286: "거대 산호 군락 3", 287: "휘감기는 숲 1", 288: "휘감기는 숲 3", 289: "숨이 멎어드는 동굴 2", 290: "재와 침묵의 땅 1", 291: "재와 침묵의 땅 4", 292: "심판과 운명의 전쟁터 1", 293: "영원과 운명의 전쟁터 1", 294: "밤의 길 1", 295: "지하 1층", 296: "지하 3층 1구역", 297: "로봇 창고 1", 298: "로봇 창고 5", 299: "고브의 작업실 1" };
const mob = (l) => FIELD[l] * 1e8 / KILLS; // 한 마리 경험치
const gapRate = (char, m) => { const d = Math.abs(char - m); return d <= 1 ? 1.2 : d <= 4 ? 1.1 : d <= 9 ? 1.05 : 1 - Math.ceil((d - 10) / 2) / 100; };
const spotFit = (char, m) => FIELD[m] * gapRate(char, m);
const spotList = (char) => Object.keys(FIELD).map(Number).filter((m) => m <= char + 4).sort((a, b) => spotFit(char, b) - spotFit(char, a)).slice(0, 10);
const TRAIN = [0, 1.5, 1.7, 1.9, 2.05, 2.2, 2.35, 2.5]; // 한계수련 단계별 배율 (동력석 1개 = 9,000마리)
const trainZone = (l) => l >= 295 ? [295, 299, "기어드락"] : l >= 290 ? [290, 294, "탈라하트"] : null;
// 레벨 → 몬파 1판(그 레벨에서 가장 좋은 곳), 일일 퀘스트 전부 (억, 이벤트 빼고). 기어드락 몬파는 추정값
const TIER = (l) => l >= 295 ? [3117, 3890] : l >= 290 ? [2185, 2832] : l >= 285 ? [1560, 1938] : [1071, 1480];
const SAUNA = 201500; // 1시간 = 내 레벨 몬스터 몇 마리
const epicUnit = (l) => (l >= 290 ? 453600 : 302400) * mob(l); // 기본 보상 (아우룸 레기스 / 악몽선경)
const SAUNA_END = "2027-06-16", EVENT_END = "2027-02-17";
const event = (day) => day > EVENT_END ? { park: 0, epic: 0, quest: 0 } : { park: day >= "2027-01-28" ? .4 : .3, epic: day >= "2027-02-04" ? 1.7 : day >= "2026-12-31" ? 1.3 : 0, quest: .3 };

// 상시: 고르면 사냥하는 동안 늘 적용
const LABEL = [0, 25, 40, 55, 70, 100], RUNE = [20, 26, 30, 34]; // 룬 = 15분마다 3분 × 에반 링크 지속시간
const WEAR = [
  ["pendant", "펜던트", [[0, "없음"], [30, "정령의 펜던트 +30%"], [60, "MVP 블랙 정령의 펜던트 +60%"]]],
  ["ring", "혈맹의 반지", [[0, "없음"], [10, "혈맹의 반지 +10%"], [20, "MVP 블랙 혈맹의 반지 +20%"]]],
  ["boost", "부스트 링", [[0, "없음"], [15, "경험치 부스트 링 +15%"], [30, "MVP 블랙 부스트 링 +30%"]]],
  ["label", "마스터라벨 성장 플러스", LABEL.map((p, n) => [n, n ? `${n}개 +${p}%` : "없음"])],
  ["rune", "룬", [[0, "안 씀"], [1, "씀"]]],
  ["evan", "에반 링크", [[0, "없음"], [1, "1레벨 (룬 26%)"], [2, "2레벨 (룬 30%)"], [3, "3레벨 (룬 34%)"]]],
  ["burn", "필드 버닝", Array.from({ length: 11 }, (_, n) => [n, n ? `${n}단계 +${n * 10}%` : "없음"])],
];
const CHECK = [["dice", "로디드 다이스", 30], ["pc", "PC방", 50], ["chWorld", "챌린저스 월드", 50], ["chPass", "챌린저스 패스", 20]];
// 캐릭터 능력: [이름, 라벨, 기본값, 최대]. 기본값은 연베 (심볼·제로·아티팩트·쓸홀심·하이퍼스탯은 넥슨 API 로 확인한 값)
const ABILITY = [
  ["symbol", "그랜드 어센틱 심볼", 92, 200], ["title", "사냥 칭호", 100, 200], ["holy", "쓸만한 홀리 심볼", 35, 100], ["merc", "메르세데스 링크", 20, 20],
  ["artifact", "유니온 아티팩트", 12, 12], ["zero", "제로 유니온", 10, 12], ["occupy", "유니온 점령", 10, 10], ["hyper", "하이퍼스탯", 10, 10],
];
// 소비: 안 씀 / 상시 / 주간 몇 개. 같은 group 은 겹치지 않고 높은 것만 적용
const ITEMS = [
  ["c5", "경험치 5배 쿠폰", 400, "coupon"], ["c4", "경험치 4배 쿠폰", 300, "coupon"], ["c3", "경험치 3배 쿠폰", 200, "coupon"], ["c2", "경험치 2배 쿠폰", 100, "coupon"],
  ["p20", "소형 고농축 경험 축적의 비약", 20, "potion"], ["p10", "소형 경험 축적의 비약", 10, "potion"],
  ["e50", "추가 경험치 50% 쿠폰", 50, "bonus"], ["m70", "MVP 추가 경험치 70% 쿠폰", 70, "bonus"],
  ["gold", "익스트림 골드", 10, "gold"], ["vip", "VIP 버프", 15, "vip"], ["champ", "챔피언의 가호 5단계", 25, "champ"],
];
const IF_DEFAULT = {
  v: 3, hours: 5, kills: 19000, spots: {}, pendant: 60, ring: 20, boost: 30, label: 5, rune: 1, evan: 3, burn: 0, cash: 0, etc: 150, ...Object.fromEntries(ABILITY.map(([id, , v]) => [id, v])), // etc: 스탯창 994%(3배 쿠폰)에 맞춘 나머지
  dice: true, pc: false, chWorld: false, chPass: false,
  items: Object.fromEntries(ITEMS.map(([id]) => [id, { mode: ["c3", "c4"].includes(id) ? "week" : ["p20", "m70", "gold", "vip"].includes(id) ? "always" : "off", n: 0, min: 30 }])),
  stage: 5, cores: 7, trainKills: 19000, park: 7, sauna: 20, epic: 4, quest: true, event: true, extra: 0,
};

const alwaysPct = (s) => s.pendant + s.ring + s.boost + LABEL[s.label] + CHECK.reduce((a, [id, , p]) => a + (s[id] ? p : 0), 0) + ABILITY.reduce((a, [id]) => a + s[id], 0) + s.cash + s.etc;
// 게임 스탯창의 "추가 경험치 획득" 에 나올 값 (한계수련·룬·버닝은 스탯창에 안 나옴). coupon = 켜 둔 배율 쿠폰
const statPct = (s, coupon = 0) => alwaysPct(s) + coupon + [...new Set(ITEMS.map((i) => i[3]))].filter((g) => g !== "coupon")
  .reduce((a, g) => a + Math.max(0, ...ITEMS.filter(([id, , , x]) => x === g && (s.items[id].mode === "always" || (s.items[id].mode === "week" && s.items[id].n > 0))).map((i) => i[2])), 0);
const fieldPct = (s) => (s.rune ? RUNE[s.evan] : 0) + s.burn * 10; // 한계수련 배율이 붙지 않는 것

// 일주일 사냥: 한계수련을 먼저 하고, 주간 도핑도 한계수련 시간에 먼저 씀
function huntWeek(level, s, skip = "") {
  const m = s.spots[level] || spotList(level)[0], zone = trainZone(level), can = !!zone && m >= zone[0] && m <= zone[1];
  const all = s.hours * 7, each = mob(m) * gapRate(level, m), field = fieldPct(s) / 100;
  const cores = skip === "train" || !can || !s.stage || !s.trainKills ? 0 : s.cores;
  const trainH = cores ? Math.min(all, cores * 9000 / s.trainKills) : 0, restH = all - trainH;
  let trainPct = alwaysPct(s), restPct = trainPct, spare = 0;
  for (const g of new Set(ITEMS.map((i) => i[3]))) {
    const list = ITEMS.filter((i) => i[3] === g).map(([id, , pct]) => ({ pct, ...s.items[id] }));
    const base = Math.max(0, ...list.filter((i) => i.mode === "always").map((i) => i.pct));
    trainPct += base; restPct += base;
    let a = trainH, b = restH;
    for (const i of list.filter((x) => x.mode === "week" && skip !== "week" && x.pct > base).sort((x, y) => y.pct - x.pct)) {
      const h = i.n * i.min / 60, inTrain = Math.min(h, a), inRest = Math.min(h - inTrain, b);
      a -= inTrain; b -= inRest;
      if (g === "coupon") spare += h - inTrain - inRest;
      if (trainH) trainPct += (i.pct - base) * inTrain / trainH;
      if (restH) restPct += (i.pct - base) * inRest / restH;
    }
  }
  const exp = trainH * s.trainKills * each * ((1 + trainPct / 100) * TRAIN[s.stage] + field) + restH * s.kills * each * (1 + restPct / 100 + field);
  return { exp, trainH, restH, trainPct, restPct, spare, can, zone, spot: m };
}
function dayParts(level, day, s, skip = "") { // 하루에 오르는 경험치 (일주일에 하는 것은 7로 나눔)
  const ev = s.event ? event(day) : { park: 0, epic: 0, quest: 0 }, [park, quest] = TIER(level);
  const p = {
    hunt: huntWeek(level, s, skip).exp / 7, park: s.park * park * 1e8 * (1 + ev.park), sauna: s.sauna * SAUNA * mob(level) / 7,
    epic: s.epic < 0 ? 0 : (1 + ev.epic + s.epic) * epicUnit(level) / 7, quest: s.quest ? quest * 1e8 * (1 + ev.quest) : 0, extra: s.extra * 1e12,
  };
  if (skip in p) p[skip] = 0;
  return p;
}
// 하루씩 더해 가며 레벨이 오르면 그 레벨 값으로 바꿈. goal 레벨이 되거나 until 시각이 지나면 멈춤
function simulate(now, at, s, skip = "", goal = GOAL, until = Infinity) {
  const rates = new Map(); // 레벨과 이벤트가 같으면 하루 경험치도 같음
  let [level, exp] = now, t = at;
  const levels = [];
  for (let n = 0; n < 7300 && level < goal && t <= until; n++) {
    const day = kstDay(t), end = Date.parse(`${day}T00:00:00Z`) - 9 * 3600e3 + 86400e3;
    const ev = Object.values(event(day)).join();
    while (level < goal) {
      const key = `${level}|${ev}`;
      if (!rates.has(key)) rates.set(key, Object.values(dayParts(level, day, s, skip)).reduce((a, b) => a + b, 0) / 86400e3);
      const rate = rates.get(key);
      const need = rate > 0 ? (NEED[level - FIRST] - exp) / rate : Infinity;
      if (need > end - t) { exp += rate * (end - t); t = end; break; }
      t += need; exp = 0; level++;
      levels.push({ level, day: kstDay(t) });
    }
  }
  return { levels, at: level >= goal ? t : NaN, goal: level >= goal ? kstDay(t) : null };
}

// ── 저장과 입력 ───────────────────────────────
const ifState = { name: "", s: null, now: null, at: 0, pace: null, speed: null };
function readIf(name) { // 저장된 값 중 형식이 맞는 것만
  const s = structuredClone(IF_DEFAULT);
  let old = {};
  try { old = JSON.parse(localStorage.getItem(IF_SAVE + name)) || {}; } catch { /* 망가진 값은 버림 */ }
  if (old.v !== 3) { // 예전 기본값이 저장돼 있으면 새 기본값으로
    if (!old.etc) delete old.etc;
    for (const id of ["p20", "m70", "gold", "vip"]) if (old.items?.[id]?.mode === "off") delete old.items[id];
  }
  if (!(old.v >= 2)) { // 17,000·15,000마리였을 때
    if (old.kills === 17000) delete old.kills;
    if (old.trainKills === 15000) delete old.trainKills;
  }
  delete old.v;
  for (const k of Object.keys(s)) if (typeof old[k] === typeof s[k] && !["items", "spots"].includes(k)) s[k] = old[k];
  for (const [l, m] of Object.entries(old.spots || {})) if (FIELD[l] && FIELD[m]) s.spots[l] = m;
  for (const [id] of ITEMS) {
    const o = old.items?.[id];
    if (o && ["off", "always", "week"].includes(o.mode) && Number.isFinite(o.n) && Number.isFinite(o.min)) s.items[id] = { mode: o.mode, n: o.n, min: o.min };
  }
  return s;
}
const LIMIT = { ...Object.fromEntries(ABILITY.map(([id, , , max]) => [id, max])), hours: 24, kills: 40000, trainKills: 40000, cores: 57, park: 14, sauna: 168, extra: 1000, cash: 500, etc: 1000, n: 999, min: 120 };
const num = (key, value, unit, label, extra = "") => `<label class="if-num"><span class="lbl">${label}</span><span><input type="number" inputmode="decimal" min="0" max="${LIMIT[key.split(".").at(-1)]}" step="any" data-if="${key}" value="${value}"> ${unit}</span>${extra}</label>`;
const pickOne = (key, value, label, options) => `<label class="if-num"><span class="lbl">${label}</span><select data-if="${key}">${options.map(([v, t]) => `<option value="${v}"${String(v) === String(value) ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
const check = (key, on, label) => `<label class="if-check"><input type="checkbox" data-if="${key}"${on ? " checked" : ""}> ${label}</label>`;

function drawIf(d, f) { // d = 받은 경험치, f = 지금 속도로 본 예상
  const box = $("ifCard"), level = d?.now[0];
  box.hidden = !d || level >= GOAL;
  if (box.hidden) drawPlan(null);
  if (box.hidden) { ifState.name = ""; return; }
  if (level < IF_MIN) { ifState.name = ""; $("ifResult").innerHTML = `<div class="empty">${IF_MIN}레벨부터 계산할 수 있어요.</div>`; $("ifForm").innerHTML = ""; drawPlan(d); return; }
  const key = `${expState.char.name}|${level}`;
  Object.assign(ifState, { now: d.now, at: Date.parse(d.at), pace: f.goal, speed: f.speed?.perDay ?? null });
  if (ifState.name !== key) {
    ifState.name = key;
    ifState.s = readIf(expState.char.name);
    drawIfForm(level);
  }
  drawIfResult();
  drawPlan(d);
}
function drawIfForm(level) {
  const s = ifState.s, spots = [];
  for (let l = level; l < GOAL; l++) {
    const list = spotList(l), now = list.includes(s.spots[l]) ? s.spots[l] : 0;
    spots.push(pickOne(`spots.${l}`, now, `${l}레벨${l === level ? " (지금)" : "부터"}`, [[0, `가장 좋은 곳 (Lv.${list[0]} ${PLACE[list[0]]})`], ...list.map((m) => [m, `Lv.${m} ${PLACE[m]} · ${Math.round(spotFit(l, m) / spotFit(l, list[0]) * 100)}%`])]));
  }
  $("ifForm").innerHTML = `
    <details open><summary>사냥</summary><div class="if-grid">${num("hours", s.hours, "시간", "하루 사냥")}${num("kills", s.kills, "마리", "1시간에 잡는 마리")}</div>
      <p class="note">40마리 맵을 다 잡으면 1시간에 19,200마리예요. 한계수련 9,000마리에 걸린 시간으로 내 값을 알 수 있어요.</p>
      <h3>레벨별 사냥터</h3><div class="if-grid">${spots.join("")}</div></details>
    <details open><summary>한계수련</summary><div class="if-grid">${num("cores", s.cores, "개", "일주일 동력석")}${pickOne("stage", s.stage, "단계", TRAIN.map((r, n) => [n, n ? `${n}단계 (${r}배)` : "안 함"]))}${num("trainKills", s.trainKills, "마리", "수련 중 1시간에 잡는 마리")}</div>
      <p class="note" id="ifTrain"></p></details>
    <details open><summary>소비 도핑 (상시 / 주간 개수)</summary><div class="if-items">${ITEMS.map(([id, name, pct]) => {
      const i = s.items[id];
      return `<div class="if-item" data-mode="${i.mode}"><span>${name} <b>+${pct}%</b></span><select data-if="items.${id}.mode" aria-label="${name} 쓰는 방식">${[["off", "안 씀"], ["always", "상시"], ["week", "주간"]].map(([v, t]) => `<option value="${v}"${v === i.mode ? " selected" : ""}>${t}</option>`).join("")}</select>` +
        `<span class="if-week">주 <input type="number" inputmode="numeric" min="0" max="999" data-if="items.${id}.n" value="${i.n}" aria-label="${name} 일주일 개수">개 × <input type="number" inputmode="numeric" min="0" max="120" data-if="items.${id}.min" value="${i.min}" aria-label="${name} 한 개 시간(분)">분</span></div>`;
    }).join("")}</div><p class="if-stat" id="ifStat"></p><p class="note">주간 도핑은 한계수련 시간에 먼저 쓰고, 남으면 나머지 사냥에 써요. 배율 쿠폰(2~5배)끼리, 비약끼리, 추가 경험치 쿠폰(50%·70%)끼리는 높은 것 하나만 적용돼요.</p></details>
    <details><summary>상시 장비·효과 <span id="ifAlways"></span></summary><div class="if-grid">${ABILITY.map(([k, l]) => num(k, s[k], "%", l)).join("")}${WEAR.map(([k, l, o]) => pickOne(k, s[k], l, o)).join("")}${num("cash", s.cash, "%", "캐시 장비 효과")}${num("etc", s.etc, "%", "기타 경험치")}</div>
      <div class="if-checks">${CHECK.map(([k, l, p]) => check(k, s[k], `${l} +${p}%`)).join("")}</div>
      <h3>게임 스탯창 값에 맞추기</h3><div class="if-fit"><input type="number" inputmode="decimal" min="0" max="3000" id="fitPct" aria-label="스탯창의 추가 경험치 획득(%)" placeholder="추가 경험치 획득"> % <select id="fitCoupon" aria-label="그때 켜 둔 배율 쿠폰">${[[0, "배율 쿠폰 없이"], [100, "2배 쿠폰 켜고"], [200, "3배 쿠폰 켜고"], [300, "4배 쿠폰 켜고"], [400, "5배 쿠폰 켜고"]].map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select><button class="btn" type="button" id="fitGo">맞추기</button></div>
      <p class="note">위에서 고른 것을 더하고 남는 만큼을 "기타 경험치"에 넣어요. 한계수련, 룬, 필드 버닝은 스탯창에 나오지 않아 따로 계산해요.</p></details>
    <details open><summary>몬파·사우나·에픽던전</summary><div class="if-grid">${num("park", s.park, "판", "몬스터파크 (하루)")}${num("sauna", s.sauna, "시간", "사우나 (일주일)")}${pickOne("epic", s.epic, "에픽던전 (매주)", [[-1, "안 함"], [0, "기본 보상만"], [4, "4배 추가 (합계 5배)"], [8, "8배 추가 (합계 9배)"]])}${num("extra", s.extra, "조", "그 밖에 하루 경험치")}</div>
      <div class="if-checks">${check("quest", s.quest, "일일 퀘스트 전부")}${check("event", s.event, "겨울 이벤트 (27년 2월 17일까지)")}</div></details>`;
}

const hourText = (x) => { const m = Math.round(x * 60), h = Math.floor(m / 60); return [h || !(m % 60) ? `${h}시간` : "", m % 60 ? `${m % 60}분` : ""].filter(Boolean).join(" "); };
const IF_ROWS = [["hunt", "사냥"], ["park", "몬스터파크"], ["sauna", "사우나"], ["epic", "에픽던전"], ["quest", "일일 퀘스트"], ["extra", "그 밖에"]];
function drawIfResult() {
  const { s, now, at, pace } = ifState, [level] = now, r = simulate(now, at, s), day = today();
  const parts = dayParts(level, kstDay(at), s), sumDay = Object.values(parts).reduce((a, b) => a + b, 0), h = huntWeek(level, s);
  const between = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400e3);
  const diff = r.goal && pace ? between(pace, r.goal) : null;
  const late = (skip) => { const x = simulate(now, at, s, skip); return !r.goal ? "–" : !x.goal ? "못 감" : `+${comma(Math.max(0, between(x.goal, r.goal)))}일`; };
  const part = (skip) => sumDay - Object.values(dayParts(level, kstDay(at), s, skip)).reduce((a, b) => a + b, 0);
  const row = (name, v, skip, sub) => `<tr class="${sub ? "sub" : ""}"><td>${name}</td><td>${jo(v)}</td><td>${late(skip)}</td></tr>`;
  const table = IF_ROWS.filter(([k]) => parts[k] > 0).map(([k, l]) => row(l, parts[k], k) +
    (k !== "hunt" ? "" : [["train", "한계수련으로 더 얻는 몫"], ["week", "주간 도핑으로 더 얻는 몫"]].map(([x, t]) => [part(x), t, x]).filter(([v]) => v > 1).map(([v, t, x]) => row(t, v, x, true)).join(""))).join("");
  $("ifResult").innerHTML = (r.goal
    ? `<p class="exp-day">${longDay(r.goal)} <span class="exp-dday">D-${comma(Math.max(0, between(r.goal, day)))}</span></p>` +
      (diff === null ? "" : `<p class="if-diff">지금 속도(${shortDay(pace)})보다 <b>${diff ? `${comma(Math.abs(diff))}일 ${diff > 0 ? "빨라요" : "늦어요"}` : "같아요"}</b></p>`)
    : `<p class="exp-day none">이대로는 20년 넘게 걸려요</p>`) +
    `<ol class="exp-steps">${r.levels.slice(-10).map((x) => `<li class="${x.level === GOAL ? "goal" : ""}"><b>${x.level}</b><span>${shortDay(x.day)}</span></li>`).join("")}</ol>` +
    `<div class="if-scroll"><table class="if-table"><thead><tr><th>항목</th><th>하루 (지금 레벨)</th><th>빼면</th></tr></thead><tbody>${table}<tr class="all"><td>합계</td><td>${jo(sumDay)}</td><td></td></tr></tbody></table></div>` +
    (s.sauna && r.goal > SAUNA_END ? `<p class="note">VIP 사우나는 27년 6월 16일까지로 알려져 있어요. 그 뒤에도 사우나를 넣는다고 보고 계산했어요.</p>` : "");
  $("ifTrain").textContent = !h.zone ? "한계수련은 290레벨부터 할 수 있어요."
    : !h.can ? `지금 고른 사냥터는 한계수련 지역(${h.zone[2]})이 아니라서 수련 배율을 넣지 않았어요.`
      : h.trainH ? `일주일 사냥 ${hourText(h.trainH + h.restH)} 중 ${hourText(h.trainH)}이 한계수련이에요. 수련 때 추가 경험치는 평균 +${Math.round(h.trainPct)}%, 나머지 사냥은 +${Math.round(h.restPct)}%예요.${h.spare > .01 ? ` 쿠폰은 ${hourText(h.spare)}어치가 남아요.` : ""}${s.cores * 9000 / s.trainKills > h.trainH + .01 ? " 사냥 시간이 모자라 동력석이 남아요." : ""}` : "";
  $("ifAlways").textContent = `+${alwaysPct(s)}%`;
  const on = ITEMS.filter(([id, , , g]) => g === "coupon" && (s.items[id].mode === "always" || (s.items[id].mode === "week" && s.items[id].n > 0)));
  $("ifStat").innerHTML = `게임 스탯창의 추가 경험치로 보면 <b>배율 쿠폰 없이 ${statPct(s)}%</b>` + (on.length ? on : ITEMS.filter(([id]) => id === "c3")).map(([, name, pct]) => `, <b>${name.replace("경험치 ", "")} ${statPct(s, pct)}%</b>`).join("") + "예요.";
}

$("ifForm").oninput = (e) => {
  const el = e.target, path = el.dataset.if?.split(".");
  if (!path) return;
  let v = el.type === "checkbox" ? el.checked : path.at(-1) === "mode" ? el.value : Number(el.value);
  if (el.type === "number") v = Math.min(LIMIT[path.at(-1)], Math.max(0, v || 0));
  const s = ifState.s;
  if (path[0] === "spots") { if (v) s.spots[path[1]] = v; else delete s.spots[path[1]]; }
  else if (path[0] === "items") {
    s.items[path[1]][path[2]] = v;
    if (path[2] === "mode") el.closest(".if-item").dataset.mode = v;
  } else s[path[0]] = v;
  localStorage.setItem(IF_SAVE + expState.char.name, JSON.stringify(s));
  drawIfResult();
  drawPlan(expState.data.get(expState.char.name));
};
$("ifForm").onclick = (e) => {
  if (e.target.id !== "fitGo") return;
  const want = Number($("fitPct").value), s = ifState.s, rest = want - statPct({ ...s, etc: 0 }, Number($("fitCoupon").value));
  if (!want) return toast("스탯창에 나온 숫자를 적어 주세요");
  if (rest < 0) return toast(`고른 것만 더해도 ${-rest}% 더 많아요. 안 쓰는 것을 꺼 주세요`);
  s.etc = Math.min(LIMIT.etc, rest);
  $("ifForm").querySelector('[data-if="etc"]').value = s.etc;
  localStorage.setItem(IF_SAVE + expState.char.name, JSON.stringify(s));
  drawIfResult();
  drawPlan(expState.data.get(expState.char.name));
  toast(`맞췄어요 (기타 ${s.etc}%)`);
};
$("ifForm").onchange = (e) => { // 범위를 넘게 적은 숫자는 실제로 쓴 값으로 보여 줌
  const el = e.target;
  if (el.type === "number" && el.dataset.if) el.value = el.dataset.if.split(".").reduce((o, k) => o[k], ifState.s);
};
$("ifReset").onclick = () => {
  localStorage.removeItem(IF_SAVE + expState.char.name);
  ifState.name = "";
  drawExp();
};
