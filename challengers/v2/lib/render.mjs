import { BOSS_MISSIONS, HILDE_ENTRY, SEASON_MISSIONS, WEEKLY, WEEKLY_GROWTH } from "./challengers-s5-data.mjs";
import { canEnterBoss } from "./challengers-score.mjs";
import { bossLabel, bossNames, buffLabels, difficulties, tiers } from "./build-extra.mjs";
import { ladder, levelText, number as n } from "./view-model.mjs";

const sprite = {
  zakum: 0, magnus: 4, vellum: 5, papulatus: 6, lotus: 7, damien: 8, slime: 9,
  lucid: 10, will: 11, dusk: 13, verusHilla: 14, darknell: 15, blackMage: 16,
  seren: 17, kalos: 18, adversary: 19, kaling: 20, mayrin: 21,
};
function icon(boss) {
  const i = sprite[boss];
  if (i === undefined) return `<span class="initial" aria-hidden="true">${bossNames[boss][0]}</span>`;
  return `<span class="icon" aria-hidden="true" style="background-position:${i % 6 * 20}% ${Math.floor(i / 6) / 3 * 100}%"></span>`;
}

const options = (rows, id) => rows.map(row =>
  `<option value="${row.id}" ${id === row.id ? "selected" : ""}>${row.name} · ${n(row.points)}점</option>`).join("");
export const goalOptions = options(tiers.slice(1));
const caps = BOSS_MISSIONS.toSorted((a, b) => a.points - b.points)
  .map(row => ({ ...row, name: bossLabel(row.id) }));

export function results({ score, coins, current, goal, progress }) {
  const label = score.status === "reached" ? "달성!" : n(score.remaining) + "점";
  return `<div class="card"><span>지금 점수</span><b>${n(score.total)}</b>
    <small>레벨 ${n(score.level.points)} + 보스 ${n(score.boss.points)}</small></div>
    <div class="card"><span>지금 티어</span><b>${current.name}</b>
    <small>아티팩트 최대 ${current.cap}레벨</small></div>
    <div class="card target"><span>${goal.name}까지</span><b>${label}</b>
    <progress value="${progress}" max="100" aria-label="목표 점수 달성률"></progress>
    ${score.hildeMet ? "" : `<small>${goal.requirement}를 혼자 잡아야 해요.</small>`}</div>
    <div class="card"><span>챌린저스 코인</span><b>${n(coins.total)}</b><small>상급 코인 ${n(coins.advCoins)}개</small></div>`;
}

export function quickGoals(goal) {
  return tiers.slice(1).map(tier =>
    `<button data-action="goal" data-value="${tier.id}" aria-pressed="${tier.id === goal}">${tier.name}</button>`).join("");
}

export function tableRows(rows) {
  return rows.map(row => `<tr data-action="position" data-value="${row.index}"
      class="${row.now ? "now" : ""} ${row.selected ? "selected" : ""}">
    <td><button aria-pressed="${row.selected}">${row.level}${Number(row.exp) ? `<small>${row.exp}%</small>` : ""}
      ${row.now ? '<span class="tag">지금</span>' : ""}</button></td>
    <td>${n(row.levelPoints)}</td><td>${n(row.requiredBossPoints)}</td>
    ${row.feasible ? `<td>${row.bossCount}종</td><td>${row.hardestBossId ? bossLabel(row.hardestBossId) : "—"}</td>`
      : `<td class="reason" colspan="2">${row.reason}</td>`}
  </tr>`).join("");
}

export function routeView(build, { goal }, { row, route, picks, character }) {
  const count = new Set(route.current.boss.completedIds.map(id => id.split(".")[0])).size;
  const done = row.clearedBossPoints ? `<div class="done">✓ 이미 잡은 보스 ${count}종 <b>${n(row.clearedBossPoints)}점</b></div>` : "";
  const total = `총점 ${n(route.projected.total)}점`;
  const line = !row.feasible ? row.reason
    : picks.length ? `여기까지 ${picks.length}종 더 잡으면 ${goal.name} · ${total}`
    : `${goal.name} 달성 · ${total}`;
  const canApply = row.feasible && (picks.length || !row.now);
  return `<h2>${levelText(character)} ${goal.name} · 잡을 보스 순서</h2>
    <div class="actions order">
      <button data-action="order" data-value="easy" aria-pressed="${build.order === "easy"}">쉬운 보스부터</button>
      <button data-action="order" data-value="fewest" aria-pressed="${build.order === "fewest"}">적은 횟수로</button>
    </div>
    <label for="cap">잡을 수 있는 가장 어려운 보스</label>
    <select id="cap"><option value="">제한 없음</option>${options(caps, build.difficultyCap)}</select>
    ${done}
    <ol>${picks.map((item, i) => `<li>
      <span class="step">${i + 1}</span><span class="boss-name">${icon(item.boss)}${bossLabel(item.id)}</span>
      <b>+${n(item.points)}</b><button data-action="skip" data-value="${item.id}"
        aria-label="${bossLabel(item.id)} 못 잡아요">못 잡아요</button></li>`).join("")}</ol>
    <p class="finish ${row.feasible ? "" : "reason"}">${line}</p>
    ${canApply ? '<button class="primary" data-action="apply">내 진행도에 체크하기</button>' : ""}
    ${build.bossSkips.length ? `<h3>제외한 보스</h3><div class="actions small">${build.bossSkips.map(id =>
      `<button data-action="skip" data-value="${id}">${bossLabel(id)} · 되돌리기</button>`).join("")}</div>` : ""}`;
}

export function bossList(build, { score }) {
  const completed = score.boss.completedIds;
  return Object.entries(bossNames).map(([boss, name]) => {
    const missions = BOSS_MISSIONS.filter(row => row.boss === boss);
    const highest = missions.findLast(row => completed.includes(row.id));
    return `<div class="boss-group" data-name="${name}${boss === "slime" ? "가엔슬" : ""}">
      <b class="boss-name">${icon(boss)}${name}</b><div class="actions">
      ${missions.map(({ id, difficulty, points, rank }) => {
        const auto = highest && highest.rank > rank;
        const locked = !canEnterBoss(id, build.character.level);
        const note = locked ? `Lv.${HILDE_ENTRY[difficulty]}부터` : auto ? "자동 완료" : n(points) + "점";
        return `<button data-action="boss" data-value="${id}" aria-pressed="${completed.includes(id)}"
          ${locked || auto ? "disabled" : ""}>${highest?.id === id ? "✓ " : ""}${difficulties[difficulty]}<small>${note}</small></button>`;
      }).join("")}</div></div>`;
  }).join("");
}

function deltaText(key, value) {
  const unit = ["attack", "stat", "hp"].includes(key) ? "" : "%";
  return `<div class="${value > 0 ? "gain" : value < 0 ? "loss" : ""}"><dt>${buffLabels[key]}</dt>
    <dd>${value ? (value > 0 ? "+" : "") + n(value) + unit : "—"}</dd></div>`;
}

export function rewards(info) {
  return `<h2>티어 사다리 · ${info.current.name}에서 달라지는 버프</h2>
    <p class="hint">넘친 아티팩트 명예는 사라지니 상한 앞에서는 티어부터 올리세요.</p>
    <div class="ladder">${ladder(info).map(tier => `<article class="${tier.now ? "current" : ""} ${tier.target ? "target" : ""}">
      <h3>${tier.name}</h3><small>${n(tier.points)}점 ${tier.now ? "· 지금" : ""} ${tier.target ? "· 목표" : ""}</small>
      ${tier.requirement ? `<small>${tier.requirement} 솔격</small>` : ""}
      <span class="tag">아티팩트 최대 ${tier.cap}레벨</span>
      <dl>${Object.entries(tier.delta).map(([key, value]) => deltaText(key, value)).join("")}</dl>
    </article>`).join("")}</div>`;
}

function weeklySelect(id, label, count, max) {
  return `<label>${label}<select id="${id}">${Array.from({ length: max + 1 }, (_, i) =>
    `<option ${i === count ? "selected" : ""}>${i}</option>`).join("")}</select></label>`;
}
export function coinView(build, { coins }) {
  const { weeklyDone, passUsed } = build.weeks;
  const categories = [...new Set(SEASON_MISSIONS.map(row => row.category))];
  return `<div class="card">
    <h2>챌린저스 코인 ${n(coins.total)}개 · 상급 코인 ${n(coins.advCoins)}개</h2>
    <div class="breakdown">${[["레벨", coins.level], ["보스", coins.boss], ["주간 성장", coins.weekly], ["시즌", coins.season]]
      .map(([key, value]) => `<div>${key}<b>${n(value)}개</b></div>`).join("")}</div>
    <h3>주간 성장 미션 · 주마다 ${n(WEEKLY.coins)}개</h3>
    <p class="hint">${WEEKLY_GROWTH.choices.map(row => row.name + " " + n(row.count) + row.unit).join(", ")} 중 하나를 마치면 돼요.</p>
    <div class="actions">
      ${weeklySelect("weeklyDone", `직접 한 주 (총 ${WEEKLY.maxWeeks}주)`, weeklyDone, WEEKLY.maxWeeks - passUsed)}
      ${weeklySelect("passUsed", "패스 사용 수", passUsed, Math.min(WEEKLY.maxPasses, WEEKLY.maxWeeks - weeklyDone))}
    </div></div>
    <div class="card"><h2>시즌 미션 · ${build.seasonDone.length} / ${SEASON_MISSIONS.length}</h2>
    <div class="missions">${categories.map(category => `<div><h3>${category}</h3>
      ${SEASON_MISSIONS.filter(row => row.category === category).map(({ id, mission, coins }) =>
        `<label><input type="checkbox" data-mission="${id}" ${build.seasonDone.includes(id) ? "checked" : ""}>
        <span>${mission}</span><b>+${n(coins)}</b></label>`).join("")}</div>`).join("")}</div></div>`;
}
