import test from "node:test";
import assert from "node:assert/strict";
import {
  ADVANCED, emptyShop, fillFirst, forecast, loadCoinChoice, NORMAL, readCoinAmount, readCount,
  saveCoinChoice, setCount, shopCost, shopFunds, UNLIMITED,
} from "../lib/coin-shop.mjs";
import { BOSS_MISSIONS, LEVEL_MISSIONS, SEASON_MISSIONS, TIERS } from "../lib/challengers-s5-data.mjs";
import { pathOf } from "../lib/path.mjs";
import { coinChoices, earnSummary, seasonText, shopSummary, shopView, syncCoinChoices } from "../lib/shop-view.mjs";
import { decodeBuild, encodeBuild, newBuild, storageKey, validateBuild } from "../lib/state.mjs";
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
  assert.deepEqual(rich.shop, { fragment: 500, star17: 3, advFragment: 20, black: 20, white: 20 });
  assert.deepEqual(shopCost(rich), { coins: 29000, advCoins: 80 });
  assert.deepEqual(fillFirst(build, { coins: 15050, advCoins: 25 }).shop, { fragment: 376, advFragment: 20, black: 5 });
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

test("큐브 셋에는 쓸 곳이 있을 때 먼저라고 적고 담기 단추로는 담지 않는다", () => {
  const html = shopView(newBuild(), "");
  const tag = name => html.split(`<b>${name}</b>`)[1].match(/^<span class="tag pick">([^<]+)</)?.[1];
  assert.deepEqual(["솔 에르다 조각", "카르마 스타포스 17성 강화권 (160제)", "메멘토 골드 큐브 (200제)", "메멘토 실버 큐브 (200제)",
    "카르마 브론즈 에디셔널 큐브"].map(tag), ["먼저", "먼저", "해방 무기면 먼저", "직작할 때 먼저", "직작할 때 먼저"]);
  const { shop } = fillFirst(newBuild(), { coins: 1e6, advCoins: 0 });
  assert.deepEqual(shop, { fragment: 500, star17: 3 });
});

test("화면 글에 빈 값이 없고 남는 코인과 모자란 코인을 나눠 적는다", () => {
  const build = setCount(setCount(newBuild(), "fragment", 100), "black", 5);
  const have = later(build);
  const html = earnSummary(build, { coins: 4000, advCoins: 3 }, have, "브론즈");
  assert.match(html, /0개 남음/);
  assert.match(html, /2개 부족/);
  assert.match(shopView(build, ""), /40 × 100 = <b>4,000<\/b>/);
  for (const text of [html, shopView(build, seasonText(have, "브론즈")), shopView(newBuild(), "")]) {
    assert.doesNotMatch(text, /undefined|NaN|null/);
  }
  assert.doesNotMatch(earnSummary(newBuild(), { coins: 0, advCoins: 0 }, have, "브론즈"), /부족|남음/);
});

test("상점은 다 사려면 드는 코인을 먼저 보여 주고 가진 코인을 넘겨도 담는다", () => {
  const build = setCount(setCount(newBuild(), "blackFlame", 800), "black", 5);
  const html = shopSummary(build, { coins: 35000, advCoins: 3 });
  assert.equal(html.match(/class="card /g).length, 2);
  assert.match(html, /다 사려면<b>40,000개<\/b>.*가진 코인 <b>35,000개<\/b>.*→ .*5,000개 부족/s);
  assert.match(html, /상급 코인 5개 필요 · 3개 보유 .*2개 부족/);
  assert.doesNotMatch(html, /undefined|NaN|null|주간 성장 미션/);
  assert.match(shopSummary(build, { coins: 40000, advCoins: 5 }), /0개 남음/);
  assert.match(shopSummary(build, { coins: 40200, advCoins: 6 }), /200개 남음.*1개 남음/s);
  assert.doesNotMatch(shopSummary(newBuild(), { coins: 0, advCoins: 0 }), /부족|남음/);
});

test("지금 모은 만큼일 때만 남은 주간 성장 미션으로 채울 수 있는지 알려 준다", () => {
  const build = setCount(newBuild(), "star17", 1);
  const view = (total, left, choice = "now") =>
    shopSummary(build, shopFunds(choice, { total, advCoins: 0 }, { coins: 0, advCoins: 1, left }));
  assert.match(view(3000, 1), /지금 모은 코인 <b>3,000개/);
  assert.match(view(0, 2, "season"), /시즌 끝까지 모을 코인 <b>0개/);
  assert.match(view(0, 2, 30000), /가진 코인 <b>30,000개/);
  assert.doesNotMatch(view(3000, 1), /상급 코인/);
  assert.match(view(1500, 1), /주간 성장 미션 1번을 더 하면 돼요/);
  assert.match(view(1499, 2), /주간 성장 미션 2번을 더 하면 돼요/);
  assert.match(view(1499, 1), /주간 성장 미션만으로는 모자라요/);
  assert.match(view(2999, 0), /주간 성장 미션만으로는 모자라요/);
  for (const text of [view(3000, 1), view(3100, 1), view(0, 2, "season"), view(0, 2, 0)]) {
    assert.doesNotMatch(text, /주간 성장 미션/);
  }
});

test("먼저 살 것은 고른 코인 안에서 담고 상급 코인은 지금과 시즌 끝을 나눠 센다", () => {
  const now = { total: 200, advCoins: 2 };
  const end = { coins: 15000, advCoins: 25, left: 3 };
  for (const [choice, coins, advCoins, spent] of [["now", 200, 2, 200], ["season", 15000, 25, 15000], [0, 0, 25, 0],
    [23000, 23000, 25, 23000], [30000, 30000, 25, 29000], [40000, 40000, 25, 29000], [15321, 15321, 25, 15320]]) {
    const funds = shopFunds(choice, now, end);
    assert.deepEqual([funds.coins, funds.advCoins], [coins, advCoins]);
    assert.deepEqual(shopCost(fillFirst(newBuild(), funds)), { coins: spent, advCoins });
  }
});

test("가진 코인 단추와 세 티어의 주간 12번·시즌 0개 코인 범위를 표시한다", () => {
  const html = coinChoices();
  assert.deepEqual([...html.matchAll(/<button [^>]+>([^<]+)<\/button>/g)].map(match => match[1]),
    ["지금 모은 만큼", "시즌 끝까지", "30,000", "35,000", "40,000"]);
  assert.match(html, /id="coin-amount" type="text" inputmode="numeric"/);
  assert.match(html, /주간 성장 미션 12번, 시즌 미션 0개/);
  assert.match(html, /골드 27,000~29,600개.*플래티넘 30,200~32,200개.*에메랄드 34,800~37,300개/);
});

test("가진 코인은 고른 단추만 눌리고 입력 중인 칸과 글자는 그대로 둔다", () => {
  const buttons = [...coinChoices().matchAll(/data-value="([^"]+)"/g)].map(([, value]) => ({
    dataset: { value }, setAttribute(name, text) { assert.equal(name, "aria-pressed"); this.pressed = text; },
  }));
  let focused = false;
  const input = { value: "", matches: selector => selector === ":focus" && focused };
  const choices = {
    childElementCount: 2, querySelectorAll: () => buttons, querySelector: () => input,
    set innerHTML(_) { assert.fail("이미 만든 칸을 다시 만들었어요."); },
  };
  for (const choice of ["season", "now", 30000, 35000, 40000]) {
    syncCoinChoices(choices, choice);
    assert.deepEqual(buttons.filter(b => b.pressed === "true").map(b => b.dataset.value), [String(choice)]);
    assert.equal(buttons.filter(b => b.pressed === "false").length, 4);
  }
  focused = true;
  input.value = "01,234";
  syncCoinChoices(choices, 1234);
  assert.equal(input.value, "01,234");
  assert.ok(buttons.every(b => b.pressed === "false"));
  focused = false;
  syncCoinChoices(choices, 1234);
  assert.equal(input.value, "1,234");
  syncCoinChoices(choices, 0);
  assert.equal(input.value, "0");
});

test("가진 코인은 쉼표가 있는 0~200,000 정수만 읽는다", () => {
  assert.deepEqual(["0", " 35,000 ", "0123", "200000", "200,000"].map(readCoinAmount), [0, 35000, 123, 200000, 200000]);
  for (const bad of ["", " ", "1,2", ",", "-1", "1.5", "3만", "1e5", "200,001"]) assert.equal(readCoinAmount(bad), null);
});

test("코인 수를 저장하지 못한 경우 화면에서 알릴 수 있다", () => {
  const ok = { localStorage: { setItem() {} } };
  const full = { localStorage: { setItem() { throw new Error("full"); } } };
  assert.equal(saveCoinChoice(30000, full), false);
  assert.equal(saveCoinChoice(30000, ok), true);
});

test("상점 수량에 1,000을 붙여넣어도 마지막 숫자가 잘리지 않는다", () => {
  const html = shopView(newBuild(), "");
  const input = html.match(/<input [^>]*data-shop="blackFlame"[^>]*>/)[0];
  const limit = Number(input.match(/maxlength="(\d+)"/)?.[1] ?? Infinity);
  assert.equal(readCount("1,000".slice(0, limit)), 1000);
});

test("가진 코인만 따로 저장하고 잘못된 값이나 저장소 오류가 있으면 시즌 끝까지로 시작한다", () => {
  const build = newBuild();
  const link = encodeBuild(build);
  const values = new Map();
  const host = { localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) } };
  assert.equal(loadCoinChoice(host), "season");
  for (const choice of ["now", "season", 30000, 35000, 40000, 0, 12345, 200000]) {
    saveCoinChoice(choice, host);
    assert.equal(loadCoinChoice(host), choice);
    shopFunds(choice, summary(build).coins, later(build));
    assert.equal(encodeBuild(build), link);
  }
  assert.equal(values.size, 1);
  const [key] = values.keys();
  assert.notEqual(key, storageKey);
  for (const bad of ["", "null", "{}", "later", "-1", "1.5", "200001", "0xf", "1e4"]) {
    values.set(key, bad);
    assert.equal(loadCoinChoice(host), "season");
  }
  const blocked = { get localStorage() { throw new Error("blocked"); } };
  assert.equal(loadCoinChoice(blocked), "season");
  assert.doesNotThrow(() => saveCoinChoice("now", blocked));
  assert.doesNotThrow(() => saveCoinChoice(35000, { localStorage: { setItem() { throw new Error("full"); } } }));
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

test("코인 값 옆에 메소 어림값을 붙이고 상급 코인에는 붙이지 않는다", () => {
  const html = shopView(setCount(newBuild(), "star17", 2), "");
  const [normal, advanced] = html.split("상급 코인 상점");
  assert.equal(normal.match(/<i class="meso">/g).length, NORMAL.length);
  assert.doesNotMatch(advanced, /메소/);
  assert.match(normal, /40 <i class="meso">약 520만 메소<\/i> <i>· 500개까지/);
  assert.match(normal, /1,000 <i class="meso">약 1억 3,000만 메소<\/i>/);
  assert.match(normal, /= <b>6,000<\/b> <i class="meso">약 7억 8,000만 메소<\/i>/);
  assert.equal(normal.match(/메소로 바로 바르면 6,000만</g).length, 2);
  assert.match(shopView(setCount(newBuild(), "premiumPet", 2), ""), /약 2억 6,000만 메소[\s\S]*메소로 바로 바르면 1억 2,000만<[\s\S]*메소로 바로 바르면 6,000만</);
  assert.match(normal, /코인 1개를 13만 메소로 본 참고 값/);
});
