// 메이플 가계부 - 내 장비, 템별로 들어간 메소, 강화 내역 (넥슨 오픈 API, 연베 계정)
// ledger.js 다음에 불러옴. 맨 아래에서 가계부를 시작함. Data based on NEXON Open API
"use strict";

const CHAR_NAME = "maple-ledger-char";
const SECRETS_URL = "https://supabase.com/dashboard/project/ibcxhqinilpftkxxkils/functions/secrets";
const UP = { starforce: "스타포스", cube: "큐브", potential: "잠재 재설정" };
const gearState = {
  // all = 두 월드 전체, chars = 보고 있는 월드
  all: null, chars: null, char: null, data: new Map(), tab: "now", error: "", noKey: false, stale: false,
  up: new Map(), upBusy: false, upError: "",
};
const nx = (q) => api("GET", null, `?nexon=${q}`);
const setupHtml = `<div class="setup"><p>연베 계정의 넥슨 API 키를 넣으면 여기에 나와요.</p><ol>
<li><a href="https://openapi.nexon.com/ko/guide/prepare-in-advance/" target="_blank" rel="noopener">넥슨 오픈 API</a>에 <b>연베 계정</b>으로 로그인해 애플리케이션을 등록하고 키를 받아요.</li>
<li><a href="${SECRETS_URL}" target="_blank" rel="noopener">Supabase 비밀 값 화면</a>에서 이름은 <b>NEXON_API_KEY</b>, 값은 받은 키로 저장해요.</li>
<li>이 페이지에서 [새로고침]을 눌러요.</li></ol></div>`;

// ── 템별로 들어간 메소 (판매는 빼고 지출만. 캐릭터를 안 적은 기록은 이름만 맞으면 포함) ──
// 같은 이름의 템을 새로 샀으면, 마지막으로 산 날부터만 지금 템에 쓴 것으로 셈 (그 전은 예전 템)
// 이름만 같은 다른 템에 쓴 자동 계산 (날짜|캐릭터|템|항목): 템 합계에서만 빼고 그 달 지출에는 남김
const OTHER_ITEM = ["2026-09-27|연베|에테르넬 시프반다나|큐브·잠재"].map((k) => `u${k}`);
const OLD_NAME = { "여명의 가디언 엔젤 링": "가디언 엔젤 링" }; // 강화하면서 이름이 바뀐 템: 예전 이름의 기록도 같이 셈
const nameRows = (char, item) => worldRows().filter((r) => !OTHER_ITEM.includes(r.id) && r.kind === "expense" && (r.item === item || r.item === OLD_NAME[item]) && (!r.char_name || r.char_name === char));
const boughtOn = (rows) => rows.filter((r) => r.category === "아이템 구매").reduce((d, r) => r.date > d ? r.date : d, "");
const spentRows = (char, item) => { const rows = nameRows(char, item), from = boughtOn(rows); return rows.filter((r) => r.date >= from); };
const total = (rows) => rows.reduce((s, r) => s + r.meso, 0);

// ── 캐릭터와 장비 ─────────────────────────────
async function startGear() {
  gearState.error = ""; gearState.noKey = false; gearState.data.clear(); gearState.up.clear();
  try {
    const c = await nx("characters");
    gearState.all = c.characters; gearState.stale = !!c.stale;
  } catch (e) {
    gearState.all = gearState.chars = null;
    gearState.noKey = e.code === "no_key";
    gearState.error = why(e);
    renderGear(); showUpgrades(); drawExp();
    return;
  }
  pickWorldChars(true);
  await showUpgrades();
  if (!DEMO && !gearState.stale && state.month === today().slice(0, 7) && gearState.up.get(state.month)?.left) syncUpgrades(); // 이번 달은 알아서 받아 둠
}

function pickWorldChars(keepForm = false) { // 보고 있는 월드의 캐릭터만 고르게
  if (!gearState.all) return;
  gearState.chars = gearState.all.filter((c) => c.tab === state.world);
  gearState.error = "";
  pickExpChars();
  const saved = localStorage.getItem(CHAR_NAME + state.world);
  gearState.char = gearState.chars.find((c) => c.name === saved) || gearState.chars.find((c) => c.name === "연베") || gearState.chars[0] || null;
  const options = gearState.chars.map((c) => `<option value="${esc(c.name)}">${esc(c.name)} · Lv.${c.level} ${esc(c.job || "")}${c.world === c.tab ? "" : ` · ${esc(c.world)}`}</option>`).join("");
  $("gearChar").innerHTML = options;
  $("gearChar").value = gearState.char?.name || "";
  $("gearChar").hidden = !gearState.char;
  const keep = keepForm ? $("charSel").value : "";
  $("charSel").innerHTML = `<option value="">고르지 않음</option>${options}`;
  setFormChar(keep || (state.editing ? "" : gearState.char?.name || ""));
  $("charField").hidden = false;
  if (gearState.char) loadGear(gearState.char); else { gearState.error = "이 월드에 캐릭터가 없어요."; renderGear(); }
}

async function loadGear(char) {
  if (!gearState.data.has(char.name)) {
    renderGear();
    try {
      gearState.data.set(char.name, await nx(`equipment&ocid=${char.ocid}`));
      gearState.error = "";
    } catch (e) { gearState.error = why(e); }
  }
  renderGear();
  gearNames();
}

function setFormChar(name) { // 지금은 목록에 없는 캐릭터로 적은 옛 기록도 그대로 유지
  const sel = $("charSel");
  if (name && ![...sel.options].some((o) => o.value === name)) sel.add(new Option(name, name));
  sel.value = name;
  if (!sel.options.length) sel.add(new Option("고르지 않음", ""));
  gearNames();
}
function gearNames() { // 아이템 이름 칸에서 고를 수 있게: 고른 캐릭터의 장착 템과 프리셋
  const d = gearState.data.get($("charSel").value);
  const names = d ? [...new Set([d.now, ...d.presets].flat().map((i) => i.name))] : [];
  $("gearNames").innerHTML = names.map((n) => `<option value="${esc(n)}"></option>`).join("");
}

function renderGear() {
  const box = $("gear"), d = gearState.char && gearState.data.get(gearState.char.name);
  $("presets").hidden = !d;
  if (!d) {
    box.innerHTML = gearState.noKey ? setupHtml : `<div class="empty">${gearState.error ? esc(gearState.error) : "장비를 불러오는 중…"}</div>`;
    return;
  }
  const tabs = [["now", "장착 중"], ...d.presets.map((p, i) => [i, d.partial ? "다른 프리셋 템" : `프리셋 ${i + 1}`]).filter(([i]) => d.presets[i].length)];
  if (!tabs.some(([k]) => k === gearState.tab)) gearState.tab = "now";
  $("presets").innerHTML = tabs.map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${gearState.tab === k}">${l}</button>`).join("");
  const list = gearState.tab === "now" ? d.now : d.presets[gearState.tab];
  const sum = total([...new Set(list.map((i) => i.name))].flatMap((n) => spentRows(gearState.char.name, n)));
  const old = d.stale ? `<p class="note gear-old"><b>${when(d.at)}에 받아 둔 장비예요.</b> ${esc(d.stale)}${d.partial ? ". 그림과 옵션은 넥슨에서 다시 받으면 채워져요" : ""}</p>` : "";
  box.innerHTML = old + `<p class="gear-sum">이 장비들에 적힌 메소 <b>${short(sum)}</b></p>` + (list.length ? `<div class="gear-grid">` + list.map((i, n) => {
    const spent = total(spentRows(gearState.char.name, i.name));
    return `<button type="button" class="gear-item" data-gear="${n}">${icon(i)}` +
      `<span class="g-main"><span class="g-name">${esc(i.name)}</span><small>${[esc(i.slot), i.star ? `★${i.star}` : "", i.grade ? `${esc(i.grade)}${i.addGrade ? ` / 에디 ${esc(i.addGrade)}` : ""}` : ""].filter(Boolean).join(" · ")}</small></span>` +
      `<span class="g-cost">${spent ? short(spent) : "–"}</span></button>`;
  }).join("") + `</div>` : `<div class="empty">장착한 장비가 없어요.</div>`);
}
const when = (t) => new Date(t).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
const icon = (i) => /^https:\/\/open\.api\.nexon\.com\//.test(i.icon || "") ? `<img src="${esc(i.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="no-icon"></span>`;

// ── 게임 속 장비 창 모양 ───────────────────────
const STAT = { str: "STR", dex: "DEX", int: "INT", luk: "LUK", all_stat: "올스탯", max_hp: "최대 HP", max_mp: "최대 MP", max_hp_rate: "최대 HP", max_mp_rate: "최대 MP",
  attack_power: "공격력", magic_power: "마력", armor: "방어력", speed: "이동속도", jump: "점프력", boss_damage: "보스 몬스터 데미지", ignore_monster_armor: "몬스터 방어율 무시", damage: "데미지" };
const PERCENT = ["all_stat", "max_hp_rate", "max_mp_rate", "boss_damage", "ignore_monster_armor", "damage"];
const GRADE = { 레어: "gr-rare", 에픽: "gr-epic", 유니크: "gr-unique", 레전드리: "gr-legend" };
const starSlots = (lv) => lv >= 138 ? 30 : lv >= 128 ? 20 : lv >= 118 ? 15 : lv >= 108 ? 10 : lv >= 95 ? 8 : 5;
function tooltip(i) {
  const g = GRADE[i.grade] || "";
  const slots = Array.from({ length: Math.max(i.star, starSlots(i.level)) }, (_, n) => `<i class="${n < i.star ? "on" : ""}">★</i>`);
  const fives = Array.from({ length: Math.ceil(slots.length / 5) }, (_, n) => `<span>${slots.slice(n * 5, n * 5 + 5).join("")}</span>`).join("");
  const stat = ([k, sum, base, ...more]) => {
    const u = PERCENT.includes(k) ? "%" : "", parts = more.map((v, n) => v ? ` <span class="${["s-star", "s-scroll", "s-add", "s-exc"][n]}">${v > 0 ? "+" : ""}${comma(v)}${u}</span>` : "").join("");
    return `<div class="${parts ? "up" : ""}">${STAT[k]} : +${comma(sum)}${u}${parts ? ` <span class="s-parts">(${comma(base)}${u}${parts})</span>` : ""}</div>`;
  };
  const pot = (title, grade, list) => list.length ? `<div class="eq-pot ${GRADE[grade] || ""}"><b><em>${(GRADE[grade] || "gr-?")[3].toUpperCase()}</em>${title}</b>${list.map((o) => `<div>${esc(o)}</div>`).join("")}</div>` : "";
  return `<div class="eq ${g}">` + (i.star ? `<div class="eq-stars" role="img" aria-label="스타포스 ${i.star}성">${fives}</div>` : "") +
    `<div class="eq-name">${esc(i.soul ? `${i.soul.replace(/ 소울( 적용)?$/, "")} ` : "")}${esc(i.name)}${i.scroll ? ` (+${i.scroll})` : ""}</div>` + (i.grade ? `<div class="eq-grade">(${esc(i.grade)} 아이템)</div>` : "") +
    `<div class="eq-top"><div class="eq-icon">${icon(i)}</div>${i.level ? `<span>착용 레벨 ${i.level}</span>` : ""}</div>` +
    `<div class="eq-stats">${i.part ? `<div>장비분류 : ${esc(i.part)}</div>` : ""}${(i.stats || []).filter(([k]) => !["max_mp", "armor"].includes(k)).map(stat).join("")}` +
    (i.cut < 255 ? `<div class="s-cut">가위 사용 가능 횟수 : ${i.cut}회</div>` : "") + `</div>` +
    pot("잠재옵션", i.grade, i.opts) + pot("에디셔널 잠재옵션", i.addGrade, i.addOpts) +
    (i.soulOpt ? `<div class="eq-pot"><div class="s-cut">${esc(i.soulOpt)}</div></div>` : "") +
    (i.desc ? `<div class="eq-pot eq-desc">${esc(i.desc)}</div>` : "") + `</div>`;
}

function openGear(i) {
  const char = gearState.char.name, rows = spentRows(char, i.name), all = nameRows(char, i.name), old = total(all) - total(rows);
  const by = new Map();
  for (const r of rows) by.set(r.category, (by.get(r.category) || 0) + r.meso);
  $("viewerTitle").textContent = "장비 정보";
  $("viewerPic").hidden = true;
  $("viewerBody").hidden = false;
  $("viewerBody").innerHTML =
    tooltip(i) + `<div class="g-money"><p class="g-total">지금까지 들어간 메소 <b>${short(total(rows))}</b></p>` +
    (old ? `<p class="note">${boughtOn(all)}에 산 뒤로 쓴 것만 셌어요. 그 전에 쓰던 같은 이름 템의 ${short(old)}은 뺐어요.</p>` : "") +
    [...by].sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="g-row"><span>${esc(c)}</span><b>${short(v)}</b></div>`).join("") +
    (rows.length ? `<h3>기록</h3>` + rows.map((r) => `<div class="g-row"><span>${r.date} ${esc(r.category)}${r.memo ? ` · ${esc(r.memo)}` : ""}</span><span>${short(r.meso)}</span></div>`).join("") : `<p class="note">아직 이 템에 적은 메소가 없어요.</p>`) +
    `<div class="actions">${["아이템 구매", "관세", "스타포스", "큐브·잠재"].map((c) => `<button type="button" class="btn" data-write="${c}">${c} 적기</button>`).join("")}</div></div>`;
  $("viewerBody").onclick = (e) => {
    const cat = e.target.dataset.write;
    if (cat) { closeViewer(); writeFor(cat, char, i.name); }
  };
  $("viewer").hidden = false;
  $("viewerClose").focus();
}

function writeFor(cat, char, item, memo = "", date = today()) { // 기록 칸을 채워 두고 금액만 적게
  resetForm();
  Object.assign(state, { kind: "expense", cat, custom: false });
  setFormChar(char);
  $("item").value = item; $("memo").value = memo; $("date").value = date;
  renderForm();
  $("formCard").scrollIntoView({ block: "center" });
  $("amount").focus({ preventScroll: true });
}

$("gear").onclick = (e) => {
  const n = e.target.closest("[data-gear]")?.dataset.gear;
  if (n === undefined) return;
  const d = gearState.data.get(gearState.char.name);
  openGear((gearState.tab === "now" ? d.now : d.presets[gearState.tab])[n]);
};
$("presets").onclick = (e) => {
  const t = e.target.dataset.tab;
  if (t === undefined) return;
  gearState.tab = t === "now" ? t : Number(t);
  renderGear();
};
$("gearChar").onchange = (e) => {
  gearState.char = gearState.chars.find((c) => c.name === e.target.value);
  gearState.error = "";
  localStorage.setItem(CHAR_NAME + state.world, gearState.char.name);
  if (!state.editing) setFormChar(gearState.char.name);
  loadGear(gearState.char);
};
$("charSel").onchange = () => {
  const c = gearState.chars?.find((x) => x.name === $("charSel").value);
  gearNames();
  if (c && !gearState.data.has(c.name)) nx(`equipment&ocid=${c.ocid}`).then((d) => { gearState.data.set(c.name, d); gearNames(); }).catch(() => {}); // 못 불러오면 이름을 직접 적으면 됨
};

// ── 강화 내역 (보고 있는 달) ────────────────────
async function showUpgrades() {
  const month = state.month;
  for (const m of document.querySelectorAll(".up-month")) m.textContent = `${+month.slice(5)}월`;
  if (gearState.chars && !gearState.up.has(month) && !gearState.upBusy) {
    gearState.up.set(month, null);
    try { gearState.up.set(month, await nx(`history&month=${month}`)); } catch (e) { gearState.up.delete(month); gearState.upError = why(e); drawUpgrades(); return; }
  }
  drawUpgrades();
}
const mvpRate = (g) => ({ 실버: 3, 골드: 5, 다이아: 10, 레드: 10, 블랙: 10 })[g] || 0;
function drawMvp() {
  const list = state.mvp || [], now = list.find((m) => m.from_date <= today());
  $("mvpNow").textContent = now ? `· 지금 ${now.grade}` : "· 아직 안 적음";
  $("mvpList").innerHTML = list.map((m) => `<div class="g-row"><span>${m.from_date}부터 ${esc(m.grade)} (${mvpRate(m.grade)}% 할인)</span><button type="button" class="photo-btn" data-mvp="${m.from_date}">지우기</button></div>`).join("");
}
async function setMvp(from, grade) {
  if (DEMO) return toast("연습용 화면이라 저장하지 않아요");
  try {
    await api("POST", null, `?nexon=mvp&from=${from}&grade=${encodeURIComponent(grade)}`);
    gearState.up.clear();
    await reloadRows();
    toast(grade === "지우기" ? "지웠어요" : `${from}부터 ${grade}로 계산했어요`);
  } catch (e) { toast(`저장하지 못했어요: ${why(e)}`); }
}
$("mvpForm").onsubmit = (e) => { e.preventDefault(); setMvp($("mvpFrom").value, $("mvpGrade").value); };
$("mvpList").onclick = (e) => { if (e.target.dataset.mvp) setMvp(e.target.dataset.mvp, "지우기"); };
function drawUpgrades() {
  drawMvp();
  for (const b of document.querySelectorAll(".up-sync")) {
    b.hidden = !gearState.chars;
    b.disabled = gearState.upBusy;
    b.textContent = gearState.upBusy ? "불러오는 중…" : "넥슨에서 불러오기";
  }
  drawUpgradeCard($("starUps"), "스타포스", (x) => x.source === "starforce");
  drawUpgradeCard($("cubeUps"), "큐브·잠재", (x) => x.source !== "starforce");
}
const SKIP_ITEMS = ["슈피겔만의 평범한 목걸이"]; // 강화 내역에서 무시할 템
function drawUpgradeCard(box, cat, mine) {
  const d = gearState.up.get(state.month);
  if (!gearState.chars) { box.innerHTML = `<div class="empty">${gearState.noKey ? "넥슨 API 키를 넣으면 볼 수 있어요." : esc(gearState.error || "불러오는 중…")}</div>`; return; }
  const note = gearState.upError ? `<p class="err">${esc(gearState.upError)}</p>`
    : d?.left ? `<p class="note">${gearState.upBusy ? `받는 중… ${d.left}일 남음` : `아직 받지 않은 날이 ${d.left}일 있어요. [넥슨에서 불러오기]를 눌러 주세요.`}</p>` : "";
  if (!d) { box.innerHTML = note || `<div class="empty">불러오는 중…</div>`; return; }
  const here = new Set(gearState.chars.map((c) => c.name));
  const items = d.items.filter((x) => mine(x) && here.has(x.char_name) && !SKIP_ITEMS.includes(x.item));
  const count = (k) => items.reduce((n, x) => n + x[k], 0);
  const spent = worldRows().filter((r) => r.kind === "expense" && r.category === cat && r.date.startsWith(state.month));
  const groups = new Map(); // 캐릭터+아이템으로 묶기
  for (const x of items) {
    const k = `${x.char_name}\n${x.item}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(x);
  }
  const star = cat === "스타포스", up = star ? "성공" : "등급 상승";
  const head = items.length ? `<p class="up-sum">이 달에 쓴 메소 <b>${short(total(spent))}</b><small>${comma(count("n"))}번 · ${up} ${comma(count("success"))}${star ? ` · 파괴 ${comma(count("destroyed"))}` : ""}</small></p>` : "";
  box.innerHTML = note + head + ([...groups.values()].map((list) => {
    const { char_name: c, item } = list[0];
    const paid = total(spent.filter((r) => !r.auto && r.item === item && (!r.char_name || r.char_name === c)));
    return `<div class="up-item"><div class="what">${esc(item)}<small>${esc(c)}</small>` + list.map((x, i) => {
      const text = star ? `${comma(x.n)}번 (성공 ${comma(x.success)}${x.destroyed ? ` · 파괴 ${comma(x.destroyed)}` : ""}) · 마지막 ★${x.last_star}`
        : `${UP[x.source]} ${comma(x.n)}번${x.success ? ` (등급 상승 ${comma(x.success)})` : ""}`;
      const cost = [x.cost || !x.unknown ? (x.cost ? `약 ${short(x.cost)}` : "메소 안 듦") : "", x.unknown ? `${comma(x.unknown)}번은 계산 못 함` : "", paid && !i ? `직접 적은 ${short(paid)}` : ""].filter(Boolean).join(" · ");
      return `<div class="up-line"><span>${text}</span><span class="up-paid">${cost}</span>` + (!x.unknown ? "" : !x.level ? `<button type="button" class="photo-btn" data-level="${esc(item)}">장비 레벨 적기</button>` :
        `<button type="button" class="photo-btn" data-up="${esc(cat)}" data-char="${esc(c)}" data-item="${esc(item)}" data-memo="${esc(`${UP[x.source]} ${x.n}번`)}" data-date="${new Date(Date.parse(x.last_at) + 9 * 3600e3).toISOString().slice(0, 10)}">메소 적기</button>`) + `</div>`;
    }).join("") + `</div></div>`;
  }).join("") || (d.never ? "" : `<div class="empty">받아 온 날에는 ${cat} 내역이 없어요.</div>`));
}
$("starUps").onclick = $("cubeUps").onclick = async (e) => {
  const x = e.target.dataset;
  if (x.level) {
    const v = prompt(`${x.level}의 착용 레벨을 숫자로 적어 주세요 (예: 160)`);
    if (v === null) return;
    if (!/^\d{1,3}$/.test(v.trim()) || +v < 1 || +v > 300) return toast("레벨을 160처럼 숫자로 적어 주세요");
    try {
      await api("POST", null, `?nexon=level&item=${encodeURIComponent(x.level)}&level=${+v}`);
      gearState.up.clear();
      await reloadRows();
    } catch (err) { toast(`저장하지 못했어요: ${why(err)}`); }
    return;
  }
  if (x.up) writeFor(x.up, x.char, x.item, x.memo, x.date);
};
for (const b of document.querySelectorAll(".up-sync")) b.onclick = syncUpgrades;
async function syncUpgrades() { // 며칠씩 나눠 받으며 남은 날을 보여 줌
  const month = state.month;
  gearState.upBusy = true; gearState.upError = "";
  drawUpgrades();
  try {
    for (let i = 0, before = Infinity; i < 12; i++) {
      const d = await nx(`history&month=${month}&sync=1`);
      gearState.up.set(month, d);
      drawUpgrades();
      if (!d.left || d.left >= before) break;
      before = d.left;
    }
  } catch (e) { gearState.upError = why(e); }
  gearState.upBusy = false;
  try { await reloadRows(); } catch (e) { gearState.upError = why(e); showUpgrades(); }
}

// ── 연습용 데이터 (?demo) ───────────────────────
function demoNexon(q) {
  const g = (name, slot, star, grade, addGrade) => ({ name, slot, part: slot, star, scroll: star ? 7 : 0, icon: "", grade, addGrade, level: 250, cut: star ? 2 : 255, soul: "", soulOpt: "", desc: "",
    stats: star ? [["str", 284, 7, 145, 0, 132, 0], ["dex", 194, 7, 145, 6, 36, 0], ["int", 154, 7, 145, 2, 0, 0], ["all_stat", 6, 0, 0, 0, 6, 0], ["max_hp", 550, 500, 0, 50, 0, 0], ["attack_power", 165, 5, 127, 33, 0, 0]] : [["str", 7, 7, 0, 0, 0, 0]], opts: grade ? ["STR +12%", "STR +9%", "올스탯 +6%"] : [], addOpts: addGrade ? ["공격력 +10", "STR +4%"] : [] });
  const now = [g("연습용 투핸드소드", "무기", 22, "레전드리", "유니크"), g("연습용 장갑", "장갑", 22, "레전드리", "에픽"), g("연습용 반지", "반지1", 17, "유니크", ""), g("연습용 망토", "망토", 0, "", "")];
  const out = {
    characters: { characters: [{ ocid: "demo1", name: "연베", world: "엘리시움", tab: "엘리시움", job: "히어로", level: 285 }, { ocid: "demo2", name: "연습부캐", world: "챌린저스3", tab: "챌린저스", job: "비숍", level: 260 }] },
    equipment: q.get("ocid") === "demo1" ? { preset: 1, now, presets: [now, now.slice(0, 2), []] } : { preset: 1, now: now.slice(2), presets: [now.slice(2), [], []] },
    history: { never: false, left: q.get("sync") || q.get("month") !== today().slice(0, 7) ? 0 : 3, items: q.get("month") !== today().slice(0, 7) ? [] : [
      { char_name: "연베", item: "연습용 장갑", source: "starforce", n: 41, success: 17, destroyed: 1, max_star: 22, last_star: 22, last_at: new Date().toISOString(), level: 160, cost: 1234567800, unknown: 0 },
      { char_name: "연베", item: "연습용 목걸이", source: "starforce", n: 8, success: 8, destroyed: 0, max_star: 8, last_star: 8, last_at: new Date().toISOString(), level: null, cost: 0, unknown: 8 },
      { char_name: "연베", item: "연습용 투핸드소드", source: "potential", n: 23, success: 1, destroyed: 0, max_star: null, last_star: null, last_at: new Date().toISOString(), level: 200, cost: 879750000, unknown: 0 }] },
  };
  if (q.get("nexon") === "exp") return Promise.resolve(demoExp(q.get("ocid")));
  return Promise.resolve(structuredClone(out[q.get("nexon")]));
}

// ── 시작: 주소의 열쇠(#key=)는 이 기기에 저장하고 주소창에서 지움 ──
$("date").value = today();
const given = new URLSearchParams(location.hash.slice(1)).get("key");
if (given) history.replaceState(null, "", location.pathname + location.search);
state.key = given || localStorage.getItem(KEY_NAME) || "";
if (DEMO || state.key) load();
else lock("A 컴퓨터에서 ‘가계부열기.bat’으로 열거나, 받아 둔 열쇠를 넣어 주세요.");
