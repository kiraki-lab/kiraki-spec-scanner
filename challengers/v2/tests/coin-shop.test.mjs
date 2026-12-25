import test from "node:test";
import assert from "node:assert/strict";
import { ADVANCED, emptyShop, fillFirst, forecast, NORMAL, readCount, setCount, shopCost, UNLIMITED } from "../lib/coin-shop.mjs";
import { BOSS_MISSIONS, LEVEL_MISSIONS, SEASON_MISSIONS, TIERS } from "../lib/challengers-s5-data.mjs";
import { pathOf } from "../lib/path.mjs";
import { seasonText, shopSummary, shopView } from "../lib/shop-view.mjs";
import { decodeBuild, encodeBuild, newBuild, validateBuild } from "../lib/state.mjs";
import { summary } from "../lib/view-model.mjs";

const start = new Date("2026-12-17T10:00:00+09:00");
const later = (build, now = start) => forecast(build, pathOf(build), summary(build).score.status === "reached", now);

// 게임 화면(일반·상급 탭)에서 읽은 이름, 값, 남은 수량. 3배 쿠폰은 매주 7개라 13주로 센다.
const SCREEN = `블랙 보조 무기 상자|100|1
스페셜 소울 인챈터|100|3
경험치 3배 쿠폰 (30분)|100|91
VIP 버프 (경험치)|30|-
VIP 버프 (능력치)|30|-
카르마 검은 환생의 불꽃|50|1000
솔 에르다 조각|40|500
솔 에르다|2000|5
메멘토 골드 큐브 (200제)|100|50
메멘토 실버 큐브 (200제)|50|500
카르마 브론즈 에디셔널 큐브|20|1000
펫장비 주문서 선택권|500|100
에픽 잠재능력 부여 스크롤 100%|150|30
에디셔널 잠재능력 부여 스크롤 100%|150|30
카르마 프리미엄 펫장비 주문서 선택권|1000|10
이노센트 주문서 100%|50|10
순백의 주문서 100%|100|10
카르마 스타포스 17성 강화권 (160제)|3000|3
카르마 프리미엄 악세서리 주문서 선택권|1000|10
주문의 흔적 1,000개|100|-
솔 에르다 조각 10개|1|20
카르마 심연의 환생의 불꽃|1|300
솔 에르다|3|30
카르마 블랙 큐브|1|20
카르마 화이트 에디셔널 큐브|2|20
VIP 사우나 이용권|5|30`;

test("상점 26종의 순서·값·개수가 게임 화면과 같다", () => {
  assert.equal([...NORMAL, ...ADVANCED].map(row => [row.name, row.price, row.limit ?? "-"].join("|")).join("\n"), SCREEN);
  assert.equal(new Set([...NORMAL, ...ADVANCED].map(row => row.id)).size, 26);
});

test("리프할 수 없는 네 가지를 끝까지 사면 59,000코인이다", () => {
  const local = NORMAL.filter(row => row.local);
  assert.deepEqual(local.map(row => row.id), ["gold", "silver", "bronze", "star17"]);
  const build = local.reduce((next, row) => setCount(next, row.id, row.limit), newBuild());
  assert.deepEqual(shopCost(build), { coins: 59000, advCoins: 0 });
});

test("담은 수는 0부터 살 수 있는 수까지만 되고, 다 빼면 기록에서 사라진다", () => {
  const build = newBuild();
  assert.deepEqual(setCount(build, "star17", 99).shop, { star17: 3 });
  assert.deepEqual(setCount(build, "trace", 1e9).shop, { trace: UNLIMITED });
  for (const bad of [0, -5, NaN]) assert.deepEqual(setCount(setCount(build, "gold", 10), "gold", bad), build);
  assert.deepEqual(emptyShop(setCount(build, "gold", 10)), build);
  assert.equal("shop" in build, false);
});

test("담은 물건도 저장과 공유 주소로 오가고, 잘못된 값은 거절한다", () => {
  const all = [...NORMAL, ...ADVANCED].reduce((next, row) => setCount(next, row.id, row.limit ?? UNLIMITED), newBuild());
  assert.deepEqual(decodeBuild(encodeBuild(all)), all);
  assert.deepEqual(decodeBuild(encodeBuild(newBuild())), newBuild());
  for (const shop of [null, [], {}, { fake: 1 }, { gold: 0 }, { gold: 51 }, { gold: 1.5 }, { gold: "3" }]) {
    assert.throws(() => validateBuild({ ...newBuild(), shop }), TypeError);
  }
});

test("시즌이 끝날 때 코인은 고른 길, 남은 주, 체크한 시즌 미션만 센다", () => {
  const build = newBuild();
  const full = later(build);
  assert.equal(full.left, 13);
  assert.equal(full.onPath, true);
  const route = pathOf(build);
  const reach = summary({ ...build, character: route.character, bossClears: route.picks.map(row => row.id) }).coins;
  assert.equal(full.coins, reach.total + 13 * 1500);
  assert.equal(later(build, new Date("2026-12-24T00:00:00+09:00")).left, 12, "목요일 0시에 한 주가 줄어든다");
  assert.equal(later({ ...build, weeks: { weeklyDone: 2, passUsed: 0 } }, new Date("2026-12-26T00:00:00+09:00")).left, 11);
  assert.equal(later(build, new Date("2027-03-18T00:00:00+09:00")).left, 0);
  const done = { ...build, character: { level: LEVEL_MISSIONS.at(-1).level, exp: "0" }, goal: "ranking",
    bossClears: BOSS_MISSIONS.map(row => row.id), seasonDone: SEASON_MISSIONS.map(row => row.id) };
  assert.deepEqual([later(done).coins, later(done).advCoins, later(done).onPath], [121900, 620, false]);
});

test("먼저 살 것은 코인 안에서만 담고, 이미 담은 것은 줄이지 않는다", () => {
  const build = newBuild();
  const rich = fillFirst(build, { coins: 1e6, advCoins: 1e6 });
  assert.deepEqual(rich.shop, { gold: 50, star17: 3, fragment: 500, advFragment: 20, black: 20, white: 20 });
  assert.deepEqual(shopCost(rich), { coins: 34000, advCoins: 80 });
  assert.deepEqual(fillFirst(build, { coins: 15050, advCoins: 25 }).shop, { gold: 50, star17: 3, fragment: 26, advFragment: 20, black: 5 });
  assert.equal(fillFirst(build, { coins: 0, advCoins: 0 }).shop, undefined);
  const mine = setCount(build, "blackFlame", 1000);
  assert.deepEqual(fillFirst(mine, { coins: 20000, advCoins: 0 }).shop, { blackFlame: 1000 });
  for (const { id: goal } of TIERS) for (const level of [260, 270, 280, 285]) {
    const own = { ...build, goal, character: { level, exp: "0" } };
    const have = later(own);
    const cost = shopCost(fillFirst(own, have));
    assert.ok(cost.coins <= have.coins && cost.advCoins <= have.advCoins, `${goal} ${level}`);
  }
});

test("화면 글에 빈 값이 없고 남는 코인과 모자란 코인을 나눠 적는다", () => {
  const build = setCount(setCount(newBuild(), "fragment", 100), "black", 5);
  const have = later(build);
  const html = shopSummary(build, { coins: 4000, advCoins: 3 }, have, "브론즈");
  assert.match(html, /0개 남음/);
  assert.match(html, /2개 부족/);
  assert.match(shopView(build, ""), /40 × 100 = <b>4,000<\/b>/);
  for (const text of [html, shopView(build, seasonText(have, "브론즈")), shopView(newBuild(), "")]) {
    assert.doesNotMatch(text, /undefined|NaN|null/);
  }
  assert.doesNotMatch(shopSummary(newBuild(), { coins: 0, advCoins: 0 }, have, "브론즈"), /부족|남음/);
});

test("칸에 적은 소수와 음수는 큰 수로 바뀌지 않는다", () => {
  const typed = text => setCount(newBuild(), "gold", readCount(text)).shop?.gold ?? 0;
  assert.deepEqual(["1.5", "-1", "1,000", "10개", "", "가"].map(typed), [1, 0, 50, 10, 0, 0]);
});

test("이번 주까지 셌으면 그렇다고 알린다", () => {
  const second = new Date("2026-12-26T10:00:00+09:00");
  const done = weeklyDone => later({ ...newBuild(), weeks: { weeklyDone, passUsed: 0 } }, second);
  assert.deepEqual([done(1).left, done(1).thisWeek], [12, true]);
  assert.deepEqual([done(2).left, done(2).thisWeek], [11, false]);
  assert.match(seasonText(done(1), "브론즈"), /이번 주를 포함해 남은 주간 성장 미션 12번/);
  assert.doesNotMatch(seasonText(done(2), "브론즈"), /이번 주/);
});

test("미션이 끝난 뒤에는 앞으로 받을 코인을 더하지 않는다", () => {
  const last = later(newBuild(), new Date("2027-03-17T23:00:00+09:00"));
  const over = later(newBuild(), new Date("2027-03-18T01:00:00+09:00"));
  assert.deepEqual([last.left, last.onPath], [1, true]);
  assert.deepEqual([over.left, over.onPath, over.coins], [0, false, summary(newBuild()).coins.total]);
});
