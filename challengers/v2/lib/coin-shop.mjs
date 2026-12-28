import { coinTotals } from "./challengers-score.mjs";
import { weekOf } from "./challengers-calendar.mjs";
import { WEEKLY } from "./challengers-s5-data.mjs";
import { applyPlan } from "./view-model.mjs";

// 챌린저스 상점. 순서는 게임 화면 그대로이고 art 는 art/shop.webp 안의 자리다.
// price 는 한 번 살 때 드는 코인, limit 은 메이플ID마다 시즌 동안 살 수 있는 횟수(null 이면 제한 없음), step 은 단추 한 번에 바뀌는 수.
// local 은 들고 있으면 월드 리프를 할 수 없는 물건, pick 은 먼저 또는 나중에 사라고 권하는 물건이고, cube 와 weapon 은 쓸 곳이 있을 때만 먼저 산다.
// direct 는 같은 주문서를 게임에서 메소로 바로 바를 때 드는 값(만 메소)이다. 공지 813 의 「주문서 강화 개편」.
const item = (id, art, name, price, limit, step = 1, more = {}) => Object.freeze({ id, art, name, price, limit, step, ...more });

export const NORMAL = Object.freeze([
  item("blackSub", 0, "블랙 보조 무기 상자", 100, 1),
  item("soul", 1, "스페셜 소울 인챈터", 100, 3),
  item("exp3", 2, "경험치 3배 쿠폰 (30분)", 100, 7 * WEEKLY.maxWeeks, 7, { weekly: 7 }),
  item("vipExp", 3, "VIP 버프 (경험치)", 30, null, 10),
  item("vipStat", 4, "VIP 버프 (능력치)", 30, null, 10),
  item("blackFlame", 5, "카르마 검은 환생의 불꽃", 50, 1000, 10),
  item("fragment", 6, "솔 에르다 조각", 40, 500, 10, { pick: "first" }),
  item("erda", 7, "솔 에르다", 2000, 5, 1, { pick: "last" }),
  item("gold", 8, "메멘토 골드 큐브 (200제)", 100, 50, 10, { local: true, pick: "weapon" }),
  item("silver", 9, "메멘토 실버 큐브 (200제)", 50, 500, 10, { local: true, pick: "cube" }),
  item("bronze", 10, "카르마 브론즈 에디셔널 큐브", 20, 1000, 10, { local: true, pick: "cube" }),
  item("petScroll", 11, "펫장비 주문서 선택권", 500, 100),
  item("epic", 12, "에픽 잠재능력 부여 스크롤 100%", 150, 30),
  item("additional", 13, "에디셔널 잠재능력 부여 스크롤 100%", 150, 30),
  item("premiumPet", 14, "카르마 프리미엄 펫장비 주문서 선택권", 1000, 10, 1, { direct: 6000 }),
  item("innocent", 15, "이노센트 주문서 100%", 50, 10),
  item("clean", 16, "순백의 주문서 100%", 100, 10),
  item("star17", 17, "카르마 스타포스 17성 강화권 (160제)", 3000, 3, 1, { local: true, pick: "first" }),
  item("premiumAcc", 18, "카르마 프리미엄 악세서리 주문서 선택권", 1000, 10, 1, { direct: 6000 }),
  item("trace", 19, "주문의 흔적 1,000개", 100, null),
]);

export const ADVANCED = Object.freeze([
  item("advFragment", 6, "솔 에르다 조각 10개", 1, 20, 1, { pick: "first" }),
  item("abyss", 20, "카르마 심연의 환생의 불꽃", 1, 300, 10),
  item("advErda", 7, "솔 에르다", 3, 30),
  item("black", 21, "카르마 블랙 큐브", 1, 20, 1, { pick: "first" }),
  item("white", 22, "카르마 화이트 에디셔널 큐브", 2, 20, 1, { pick: "first" }),
  item("sauna", 23, "VIP 사우나 이용권", 5, 30),
]);

// 챌린저스 코인 1개를 메소로 어림한 값(만 메소). 솔 에르다 조각 40코인을 약 530만 메소로 본 값이고, 상급 코인에는 쓰지 않는다.
export const COIN_MESO = 13;

const items = new Map([...NORMAL, ...ADVANCED].map(row => [row.id, row]));
// 제한 없는 물건도 숫자가 끝없이 커지지 않게 막는다.
export const UNLIMITED = 9999;
export const maxCount = id => items.get(id).limit ?? UNLIMITED;

// 담은 물건은 1개 이상인 것만 저장한다.
export function validShop(shop) {
  return shop !== null && typeof shop === "object" && !Array.isArray(shop) && Object.keys(shop).length > 0 &&
    Object.entries(shop).every(([id, count]) => items.has(id) && Number.isSafeInteger(count) && count > 0 && count <= maxCount(id));
}

const cost = (rows, shop) => rows.reduce((total, row) => total + row.price * (shop[row.id] ?? 0), 0);
export const shopCost = ({ shop = {} }) => ({ coins: cost(NORMAL, shop), advCoins: cost(ADVANCED, shop) });

// 아무것도 담지 않은 빌드에는 shop 이 없어서, 전에 저장한 기록이나 링크와 같은 모양이다.
export function setCount({ shop: before = {}, ...build }, id, count) {
  const { [id]: _, ...shop } = before;
  const next = Math.min(maxCount(id), Math.max(0, Math.trunc(count) || 0));
  if (next) shop[id] = next;
  return Object.keys(shop).length ? { ...build, shop } : build;
}

// 칸에 적은 글자를 개수로 읽는다. 소수점 아래는 버리고, 음수와 글자는 setCount 에서 0개가 된다.
export const readCount = text => Number.parseInt(text.replace(/[,\s]/g, ""), 10) || 0;

export const emptyShop = ({ shop, ...build }) => build;

// 가진 코인은 빌드나 공유 주소와 별개로 이 브라우저에서만 기억한다.
const choiceKey = "kiraki-challengers-s5:shop-coins";
export const coinAmounts = [30000, 35000, 40000];

export function readCoinAmount(text) {
  const digits = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(digits)) return null;
  const amount = Number(digits.replaceAll(",", ""));
  return amount <= 200000 ? amount : null;
}

export function loadCoinChoice(host = globalThis) {
  try {
    const value = host.localStorage.getItem(choiceKey);
    if (value === "now") return value;
    if (value !== null && /^(0|[1-9]\d*)$/.test(value)) return readCoinAmount(value) ?? "season";
  } catch { /* 저장소가 막혀 있어도 처음 선택으로 시작한다. */ }
  return "season";
}

export function saveCoinChoice(choice, host = globalThis) {
  try {
    host.localStorage.setItem(choiceKey, String(choice));
    return true;
  } catch { return false; }
}

export function shopFunds(choice, now, later) {
  if (choice === "now") return { name: "지금 모은 코인", coins: now.total, advCoins: now.advCoins, left: later.left };
  if (choice === "season") return { name: "시즌 끝까지 모을 코인", coins: later.coins, advCoins: later.advCoins };
  return { coins: choice, advCoins: later.advCoins };
}

// 조각, 17성 강화권 순서로 담는다. 쓸 곳이 있을 때만 사는 큐브는 담지 않고, 이미 담은 수는 줄이지 않는다.
const FIRST = [["fragment", "star17"], ["advFragment", "black", "white"]];
export function fillFirst(build, { coins, advCoins }) {
  for (const [i, ids] of FIRST.entries()) {
    for (const id of ids) {
      const spent = shopCost(build);
      const left = i ? advCoins - spent.advCoins : coins - spent.coins;
      const count = build.shop?.[id] ?? 0;
      build = setCount(build, id, count + Math.max(0, Math.floor(left / items.get(id).price)));
    }
  }
  return build;
}

const kstDate = now => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

// 고른 길대로 목표에 닿고 남은 주의 주간 성장 미션을 모두 했을 때의 코인. 시즌 미션은 체크한 것만 센다.
export function forecast(build, path, reached, now) {
  const { weeklyDone, passUsed } = build.weeks;
  const week = Math.max(1, weekOf(kstDate(now)));
  // 완료한 횟수만으로는 이번 주를 했는지 알 수 없는 때가 있어, 이번 주까지 셌으면 화면에 알린다.
  const open = Math.max(0, WEEKLY.maxWeeks - week + 1);
  const left = Math.min(open, WEEKLY.maxWeeks - weeklyDone - passUsed);
  // 미션이 끝난 뒤에는 목표에 닿아도 더 받을 코인이 없다.
  const onPath = !reached && path.row.feasible && open > 0;
  const { total, advCoins } = coinTotals({
    ...(onPath ? applyPlan(build, path) : build), weeklyDone: weeklyDone + left, passUsed,
  });
  return { coins: total, advCoins, left, onPath, thisWeek: left > 0 && left === open };
}
