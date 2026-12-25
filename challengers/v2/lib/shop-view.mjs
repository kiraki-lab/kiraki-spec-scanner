import { ADVANCED, NORMAL, shopCost } from "./coin-shop.mjs";
import { number as n } from "./view-model.mjs";

const COLS = 6;
const ROWS = 4;
const art = i => `<span class="shop-art" aria-hidden="true" style="background-position:${i % COLS / (COLS - 1) * 100}% ${Math.floor(i / COLS) / (ROWS - 1) * 100}%"></span>`;
const coins = ['<img src="./art/coin.png" alt="">', "상급 "];
const picks = { first: '<span class="tag pick">먼저</span>', last: '<span class="tag">나중에</span>' };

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

export function shopSummary(build, now, later, goalName) {
  const need = shopCost(build);
  return cell("담은 물건", need, { coins: 0, advCoins: 0 }) + cell("지금 모은 코인", now, need) +
    cell(later.onPath ? `${goalName}까지 가면` : "시즌이 끝날 때", later, need, "target");
}

function limitText({ limit, weekly }) {
  if (weekly) return `매주 ${weekly}개씩`;
  return limit === null ? "제한 없음" : `${n(limit)}개까지`;
}

// 담으면 살 수 있는 수 대신 드는 코인을 보여 준다.
const priceText = (item, count) =>
  count ? `${n(item.price)} × ${n(count)} = <b>${n(item.price * count)}</b>` : `${n(item.price)} · ${limitText(item)}`;

function row(item, count, coin) {
  const { id, name, limit, step, local, pick } = item;
  const by = step > 1 ? step : "";
  const button = (delta, sign, label, off) => `<button data-action="buy" data-value="${id}:${delta}" data-live="${id}${sign}"
    aria-label="${name} ${step}개 ${label}" ${off ? "disabled" : ""}>${sign}${by}</button>`;
  return `<li class="${count ? "on" : ""}" data-live="${id}">${art(item.art)}
    <div class="shop-name"><b>${name}</b>${picks[pick] ?? ""}${local ? '<span class="tag">챌섭 전용</span>' : ""}
      <small>${coin}<span data-live="${id}price">${priceText(item, count)}</span></small></div>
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
      <p class="hint">「먼저」는 공략에서 많이 권하는 물건이에요. 이미 산 물건도 같이 담아 주세요.</p>
    </div>
    <h2>챌린저스 코인 상점</h2>
    ${list(NORMAL, shop, coins[0])}
    <h2>상급 코인 상점</h2>
    ${list(ADVANCED, shop, coins[1])}
    <p class="hint">상점은 3월 17일까지 열려요. 「챌섭 전용」은 들고 있으면 월드 리프를 할 수 없으니 그 전에 다 써 주세요.</p>
    <p class="hint" data-live="season">${season}</p>`;
}

export function seasonText({ left, onPath, thisWeek }, goalName) {
  const weeks = left ? `${thisWeek ? "이번 주를 포함해 " : ""}남은 주간 성장 미션 ${left}번을 모두 하고` : "주간 성장 미션은 지금까지 한 만큼";
  return `${onPath ? `「${goalName}까지 가면」은 「내 길」에서 고른 레벨과 보스로 목표를 채우고,` : "「시즌이 끝날 때」는"} ${weeks}${left ? "," : ""} 시즌 미션은 체크한 것만 받은 코인이에요.`;
}
