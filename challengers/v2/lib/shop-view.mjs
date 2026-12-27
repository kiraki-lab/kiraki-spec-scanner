import { ADVANCED, COIN_MESO, coinAmounts, NORMAL, shopCost } from "./coin-shop.mjs";
import { bossRoutes } from "./boss-routes.mjs";
import { tierNames } from "./build-extra.mjs";
import { WEEKLY } from "./challengers-s5-data.mjs";
import { coinTotals } from "./challengers-score.mjs";
import { number as n } from "./view-model.mjs";

const COLS = 6;
const ROWS = 4;
const art = i => `<span class="shop-art" aria-hidden="true" style="background-position:${i % COLS / (COLS - 1) * 100}% ${Math.floor(i / COLS) / (ROWS - 1) * 100}%"></span>`;
const coins = ['<img src="./art/coin.png" alt="">', "상급 "];
const picks = {
  first: '<span class="tag pick">먼저</span>', cube: '<span class="tag pick">직작할 때 먼저</span>',
  weapon: '<span class="tag pick">해방 무기면 먼저</span>', last: '<span class="tag">나중에</span>',
};

// 담은 물건을 사고 남는 코인. 담은 것이 없으면 비교할 것도 없다.
function rest(have, need) {
  if (!need) return "";
  return have < need ? `<em class="loss">${n(need - have)}개 부족</em>` : `<em class="gain">${n(have - need)}개 남음</em>`;
}

function cell(title, have, need, name = "") {
  return `<div class="card ${name}"><span>${title}</span><b>${n(have.coins)}개</b>
    ${rest(have.coins, need.coins)}
    <small>상급 ${n(have.advCoins)}개 ${rest(have.advCoins, need.advCoins)}</small></div>`;
}

export function earnSummary(build, now, later, goalName) {
  const need = shopCost(build);
  return cell("담은 물건", need, { coins: 0, advCoins: 0 }) + cell("지금 모은 코인", now, need) +
    cell(later.onPath ? `${goalName}까지 가면` : "시즌이 끝날 때", later, need, "target");
}

export function shopSummary(build, have) {
  const need = shopCost(build);
  const missing = need.coins - have.coins;
  let mission = "";
  if (missing > 0 && have.left !== undefined) {
    const times = Math.ceil(missing / WEEKLY.coins);
    mission = times <= have.left ? `주간 성장 미션 ${times}번을 더 하면 돼요` : "주간 성장 미션만으로는 모자라요";
  }
  return `<div class="card target">다 사려면<b>${n(need.coins)}개</b></div>
    <div class="card balance">${have.name ?? "가진 코인"} <b>${n(have.coins)}개</b>
      ${need.coins ? `<div>→ ${rest(have.coins, need.coins)}</div>` : ""}</div>
    ${need.advCoins ? `<small>상급 코인 ${n(need.advCoins)}개 필요 · ${n(have.advCoins)}개 보유 ${rest(have.advCoins, need.advCoins)}</small>` : ""}
    ${mission ? `<small class="weekly-hint">${mission}</small>` : ""}`;
}

function tierHint() {
  const weeklyDone = 12;
  const ranges = ["gold", "platinum", "emerald"].map(tier => {
    const totals = bossRoutes.filter(route => route.tier === tier).map(({ goal }) =>
      coinTotals({ character: { level: goal.level, exp: "0" }, bossClears: goal.bosses, weeklyDone, seasonDone: [] }).total);
    const hundreds = value => n(Math.round(value / 100) * 100);
    return `<span>${tierNames[tier]} ${hundreds(Math.min(...totals))}~${hundreds(Math.max(...totals))}개</span>`;
  });
  return `주간 성장 미션 ${weeklyDone}번, 시즌 미션 0개면 ${ranges.join(" · ")} 정도 모여요.`;
}

export function coinChoices() {
  const options = [["now", "지금 모은 만큼"], ["season", "시즌 끝까지"], ...coinAmounts.map(value => [value, n(value)])];
  return `<div class="choose" role="group" aria-label="코인 기준">
    <strong>코인 기준</strong>
    ${options.map(([value, label]) => `<button data-action="coin-choice" data-value="${value}">${label}</button>`).join("")}
    <input id="coin-amount" type="text" inputmode="numeric" placeholder="직접 입력" aria-label="가진 코인 직접 입력 (0~200,000개)">
    </div><p class="hint">${tierHint()}</p>`;
}

// 입력 중에는 쉼표와 커서 위치까지 그대로 둔다.
export function syncCoinChoices(choices, choice) {
  if (!choices.childElementCount) choices.innerHTML = coinChoices();
  for (const button of choices.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.value === String(choice)));
  }
  const input = choices.querySelector("input");
  if (!input.matches(":focus")) {
    input.value = typeof choice === "number" && !coinAmounts.includes(choice) ? n(choice) : "";
  }
}

function limitText({ limit, weekly }) {
  if (weekly) return `매주 ${weekly}개씩`;
  return limit === null ? "제한 없음" : `${n(limit)}개까지`;
}

// 만 메소 단위의 수를 「1억 3,000만 메소」처럼 적는다.
function mesoText(man) {
  const [eok, rest] = [Math.floor(man / 10000), man % 10000];
  return `${[eok && `${n(eok)}억`, rest && `${n(rest)}만`].filter(Boolean).join(" ")} 메소`;
}

// 담으면 살 수 있는 수 대신 드는 코인을 보여 준다. 메소는 바로 앞에 적힌 코인을 어림한 값이다.
function priceText(item, count, normal) {
  const meso = normal ? ` <i class="meso">약 ${mesoText(item.price * (count || 1) * COIN_MESO)}</i>` : "";
  return count ? `${n(item.price)} × ${n(count)} = <b>${n(item.price * count)}</b>${meso}`
    : `${n(item.price)}${meso} <i>· ${limitText(item)}</i>`;
}

function row(item, count, coin) {
  const { id, name, limit, step, local, pick, direct } = item;
  const by = step > 1 ? step : "";
  const button = (delta, sign, label, off) => `<button data-action="buy" data-value="${id}:${delta}" data-live="${id}${sign}"
    aria-label="${name} ${step}개 ${label}" ${off ? "disabled" : ""}>${sign}${by}</button>`;
  return `<li class="${count ? "on" : ""}" data-live="${id}">${art(item.art)}
    <div class="shop-name"><b>${name}</b>${picks[pick] ?? ""}${local ? '<span class="tag">챌섭 전용</span>' : ""}
      <small>${coin}<span data-live="${id}price">${priceText(item, count, coin === coins[0])}</span></small>
      ${direct ? `<small class="meso" data-live="${id}direct">메소로 바로 바르면 ${mesoText(direct * (count || 1)).replace(" 메소", "")}</small>` : ""}</div>
    <div class="step">${button(-step, "−", "빼기", !count)}
      <input type="text" inputmode="numeric" maxlength="4" data-shop="${id}" value="${count}" aria-label="${name} 살 개수">
      ${button(step, "+", "담기", count === limit)}
      ${limit === null ? "" : `<button class="link" data-action="buy" data-value="${id}:max" data-live="${id}max"
        aria-label="${name} 최대로 담기" ${count === limit ? "disabled" : ""}>최대</button>`}</div></li>`;
}

const list = (rows, shop, coin) => `<ul class="shop">${rows.map(item => row(item, shop[item.id] ?? 0, coin)).join("")}</ul>`;

export function shopView(build, season) {
  const shop = build.shop ?? {};
  return `<div class="shop-tools">
      <button data-action="fill">먼저 살 것 담기</button>
      <button data-action="empty">비우기</button>
      <p class="hint">조건이 붙은 큐브는 쓸 곳이 있을 때 직접 담아 주세요. 이미 산 물건도 같이 담아 주세요.</p>
    </div>
    <h2>챌린저스 코인 상점</h2>
    <p class="hint">메소는 코인 1개를 ${mesoText(COIN_MESO)}로 본 참고 값이에요. (솔 에르다 조각 약 530만 메소 기준)</p>
    ${list(NORMAL, shop, coins[0])}
    <h2>상급 코인 상점</h2>
    ${list(ADVANCED, shop, coins[1])}
    <p class="hint">상점은 3월 17일까지 열려요. 「챌섭 전용」은 들고 있으면 월드 리프를 할 수 없으니 그 전에 다 써 주세요.</p>
    <p class="hint" data-live="season">${season}</p>`;
}

export function seasonText({ left, onPath, thisWeek }, goalName) {
  const weeks = left ? `${thisWeek ? "이번 주를 포함해 " : ""}남은 주간 성장 미션 ${left}번을 모두 하고` : "주간 성장 미션은 지금까지 한 만큼";
  return `「시즌 끝까지」는 ${onPath ? `「내 길」에서 고른 레벨과 보스로 ${goalName}까지 가고, ` : ""}${weeks}${left ? "," : ""} 시즌 미션은 체크한 것만 받은 코인이에요.`;
}
