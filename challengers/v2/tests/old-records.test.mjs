import test from "node:test";
import assert from "node:assert/strict";
import { BOSS_MISSIONS, TIERS } from "../lib/challengers-s5-data.mjs";
import { clearUpTo } from "../lib/boss-order.mjs";
import { clearsAt, pathOf, setBossClear } from "../lib/path.mjs";
import { boardView, columnsView, headline, tierBand } from "../lib/path-view.mjs";
import { active, addProfile, adoptStore, decodeBuild, loadStore, newBuild, newStore, releaseLocked, saveStore, storageKey,
  validateBuild, validateStore } from "../lib/state.mjs";
import { summary } from "../lib/view-model.mjs";

// 입장 레벨을 힐데만 막던 공개판이 만든 저장값과 공유 주소다. 262레벨에 칼로스(265)·벨로나(280), 270레벨에 카링(275)이 체크돼 있다.
const saved = '{"version":1,"activeProfileId":2,"profiles":[{"id":1,"name":"본캐","build":{"character":{"level":262,"exp":"0"},"goal":"diamond","bossClears":["lucid.normal","kalos.easy","bellona.easy"],"bossSkips":["seren.hard"],"lowerDifficulty":"include","order":"easy","difficultyCap":null,"seasonDone":[],"weeks":{"weeklyDone":0,"passUsed":0},"position":null,"emblem":{"week":null,"hunt":500,"weekly":[],"first":[],"topUp":false}}},{"id":2,"name":"부캐","build":{"character":{"level":270,"exp":"0"},"goal":"platinum","bossClears":["zakum.chaos","adversary.easy","kaling.easy","hilde.normal"],"bossSkips":[],"lowerDifficulty":"include","order":"easy","difficultyCap":null,"seasonDone":[],"weeks":{"weeklyDone":0,"passUsed":0},"position":null,"emblem":{"week":null,"hunt":500,"weekly":[],"first":[],"topUp":false}}}]}';
const links = [
  "#s5=eyJjaGFyYWN0ZXIiOnsibGV2ZWwiOjI2MiwiZXhwIjoiMCJ9LCJnb2FsIjoiZGlhbW9uZCIsImJvc3NDbGVhcnMiOlsibHVjaWQubm9ybWFsIiwia2Fsb3MuZWFzeSIsImJlbGxvbmEuZWFzeSJdLCJib3NzU2tpcHMiOlsic2VyZW4uaGFyZCJdLCJsb3dlckRpZmZpY3VsdHkiOiJpbmNsdWRlIiwib3JkZXIiOiJlYXN5IiwiZGlmZmljdWx0eUNhcCI6bnVsbCwic2Vhc29uRG9uZSI6W10sIndlZWtzIjp7IndlZWtseURvbmUiOjAsInBhc3NVc2VkIjowfSwicG9zaXRpb24iOm51bGwsImVtYmxlbSI6eyJ3ZWVrIjpudWxsLCJodW50Ijo1MDAsIndlZWtseSI6W10sImZpcnN0IjpbXSwidG9wVXAiOmZhbHNlfX0",
  "#s5=eyJjaGFyYWN0ZXIiOnsibGV2ZWwiOjI3MCwiZXhwIjoiMCJ9LCJnb2FsIjoicGxhdGludW0iLCJib3NzQ2xlYXJzIjpbInpha3VtLmNoYW9zIiwiYWR2ZXJzYXJ5LmVhc3kiLCJrYWxpbmcuZWFzeSIsImhpbGRlLm5vcm1hbCJdLCJib3NzU2tpcHMiOltdLCJsb3dlckRpZmZpY3VsdHkiOiJpbmNsdWRlIiwib3JkZXIiOiJlYXN5IiwiZGlmZmljdWx0eUNhcCI6bnVsbCwic2Vhc29uRG9uZSI6W10sIndlZWtzIjp7IndlZWtseURvbmUiOjAsInBhc3NVc2VkIjowfSwicG9zaXRpb24iOm51bGwsImVtYmxlbSI6eyJ3ZWVrIjpudWxsLCJodW50Ijo1MDAsIndlZWtseSI6W10sImZpcnN0IjpbXSwidG9wVXAiOmZhbHNlfX0",
];

test("입장 레벨이 모자란 보스를 체크해 둔 옛 저장값도 모든 캐릭터가 열린다", () => {
  const values = new Map([[storageKey, saved]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = loadStore(storage);
  assert.deepEqual(store.profiles.map(row => row.name), ["본캐", "부캐"]);
  assert.deepEqual(store, JSON.parse(saved));
  saveStore(storage, store);
  assert.equal(values.get(storageKey), saved);
  assert.deepEqual(validateStore(JSON.parse(saved)), store, "백업 파일로 내보낸 것도 같다");
});

test("옛 공유 주소도 열리고 화면이 깨지지 않는다", () => {
  for (const [i, link] of links.entries()) {
    const build = decodeBuild(link);
    assert.deepEqual(build, JSON.parse(saved).profiles[i].build);
    const info = summary(build);
    const path = pathOf(build);
    const { title, line } = headline(info, path);
    for (const html of [title, line, tierBand(info, path), columnsView(path, false), boardView(build, info, path)]) {
      assert.doesNotMatch(html, /undefined|NaN|null/);
    }
  }
});

// 넥슨 게임정보 「보스별 주요 보상」의 입장 레벨과 공지의 힐데 입장 레벨.
const ENTRY = { kalos: 265, adversary: 270, kaling: 275, bellona: 280, brilliantOmen: 280 };
const HILDE = { normal: 270, hard: 280, extreme: 285 };
const entry = id => id.startsWith("hilde.") ? HILDE[id.split(".")[1]] : ENTRY[id.split(".")[0]] ?? 0;

test("옛 기록은 못 들어가는 보스 체크만 풀고 나머지는 그대로 둔다", () => {
  const [main, sub] = JSON.parse(saved).profiles.map(row => row.build);
  const first = releaseLocked(main);
  assert.deepEqual(first.locked, ["kalos.easy", "bellona.easy"]);
  assert.deepEqual(first.build, { ...main, bossClears: ["lucid.normal"] });
  const second = releaseLocked(sub);
  assert.deepEqual(second.locked, ["kaling.easy"], "270레벨이면 대적자와 노멀 힐데는 남는다");
  assert.deepEqual(second.build.bossClears, ["zakum.chaos", "adversary.easy", "hilde.normal"]);
  for (const { build } of [first, second]) {
    validateBuild(build);
    assert.equal(releaseLocked(build).build, build);
  }
});

test("입장 레벨이 모자란 보스는 권하지도, 체크하지도 않는다", () => {
  for (const { id: goal } of TIERS) for (let level = 260; level <= 285; level++) for (const order of ["easy", "fewest"]) {
    for (const bossClears of [[], ["darknell.hard", "seren.normal"]]) {
      const build = { ...newBuild(), goal, order, bossClears, character: { level, exp: "0" } };
      const path = pathOf(build);
      for (const row of path.rows) assert.ok(row.recommendedBossIds.every(id => row.level >= entry(id)), `${goal} ${level} ${order}`);
      assert.ok(path.picks.every(item => path.row.level >= entry(item.id)));
    }
  }
  for (const { id } of BOSS_MISSIONS) for (const level of [260, 264, 265, 269, 270, 274, 275, 279, 280, 285]) {
    const build = { ...newBuild(), character: { level, exp: "0" } };
    if (level >= entry(id)) validateBuild(setBossClear(build, id));
    else assert.throws(() => setBossClear(build, id), TypeError);
    assert.ok(clearUpTo(build, id).build.bossClears.every(clear => level >= entry(clear)));
    assert.ok(clearsAt({ ...build, bossClears: [id] }, level).bossClears.every(clear => level >= entry(clear)));
  }
});

test("다른 탭이 저장한 값은 받아들이고, 저장 전 입력은 보던 캐릭터에만 얹는다", () => {
  const mine = newStore();
  const latest = newStore();
  latest.profiles[0].build = { ...newBuild(), character: { level: 270, exp: "0" }, bossClears: ["lucid.normal"] };
  addProfile(latest, "부캐");
  // 저장할 것이 없으면 새 값을 그대로 쓰되 보던 캐릭터는 바꾸지 않는다.
  let next = adoptStore(mine, latest, new Set());
  assert.equal(next.activeProfileId, 1);
  assert.deepEqual(next.profiles, latest.profiles);
  assert.equal(active(next).build.character.level, 270);
  // 저장 전 입력이 있으면 그 캐릭터만 이 탭의 값이다.
  active(mine).build = { ...newBuild(), goal: "gold" };
  next = adoptStore(mine, latest, new Set([1]));
  assert.equal(active(next).build.goal, "gold");
  assert.deepEqual(next.profiles.map(row => row.name), ["본캐", "부캐"]);
  // 다른 탭에서 지운 캐릭터는, 저장 전 입력이 없을 때만 따라 지운다.
  const gone = { ...latest, profiles: latest.profiles.slice(1) };
  assert.deepEqual(adoptStore(mine, gone, new Set()), gone);
  next = adoptStore(mine, gone, new Set([1]));
  assert.deepEqual(validateStore(next).profiles.map(row => row.id), [2, 1]);
  assert.equal(next.activeProfileId, 1);
});

test("보고 있지 않은 캐릭터의 저장 못 한 값도 남기고, 번호만 같은 다른 캐릭터는 덮어쓰지 않는다", () => {
  const at = level => ({ ...newBuild(), character: { level, exp: "0" } });
  const list = (...rows) => ({ version: 1, activeProfileId: rows[0][0], profiles: rows.map(([id, name, level]) => ({ id, name, build: at(level) })) });
  const levels = store => validateStore(store).profiles.map(row => [row.id, row.name, row.build.character.level]);
  // 저장에 실패한 A 를 두고 B 로 옮긴 뒤 다른 탭이 C 를 더한 경우.
  const mine = { ...list([1, "A", 275], [2, "B", 260]), activeProfileId: 2 };
  let next = adoptStore(mine, list([1, "A", 270], [2, "B", 260], [3, "C", 280]), new Set([1]));
  assert.deepEqual(levels(next), [[1, "A", 275], [2, "B", 260], [3, "C", 280]]);
  assert.equal(next.activeProfileId, 2);
  // 다른 탭이 백업을 불러와 1번이 X 가 된 경우. A 는 새 번호로 남고 계속 저장 대상이다.
  const unsaved = new Set([1]);
  next = adoptStore({ ...mine, activeProfileId: 1 }, list([1, "X", 290], [2, "Y", 278]), unsaved);
  assert.deepEqual(levels(next), [[1, "X", 290], [2, "Y", 278], [3, "A", 275]]);
  assert.equal(next.activeProfileId, 3);
  assert.deepEqual([...unsaved], [3]);
  assert.deepEqual(levels(adoptStore(next, list([1, "X", 291], [2, "Y", 278]), unsaved)), [[1, "X", 291], [2, "Y", 278], [3, "A", 275]]);
});

test("같은 캐릭터를 두 탭에서 고치면 마지막으로 함께 읽은 기록과 비교해 양쪽 진행도를 지킨다", () => {
  const base = newStore();
  active(base).name = "가".repeat(24);
  const mine = structuredClone(base);
  const latest = structuredClone(base);
  active(mine).build.character.level = 274;
  active(latest).build.bossClears = ["zakum.chaos"];
  const dirty = new Set([1]);
  const next = validateStore(adoptStore(mine, latest, dirty, base));
  assert.equal(next.profiles.length, 2);
  assert.deepEqual(next.profiles[0], active(latest));
  assert.deepEqual(active(next).build, active(mine).build);
  assert.notEqual(active(next).name, active(latest).name);
  assert.deepEqual([...dirty], [active(next).id]);
  assert.equal(next.profiles.length, adoptStore(next, structuredClone(latest), dirty, latest).profiles.length);
});

test("동시에 같은 값으로 바꾸거나 다른 캐릭터만 바꿨으면 사본을 만들지 않는다", () => {
  const base = newStore();
  const mine = newStore();
  active(mine).build.character.level = 274;
  const same = adoptStore(mine, structuredClone(mine), new Set([1]), base);
  assert.deepEqual(same, mine);
  const other = structuredClone(base);
  addProfile(other, "부캐");
  active(other).build.character.level = 280;
  const next = validateStore(adoptStore(mine, other, new Set([1]), base));
  assert.deepEqual(next.profiles.map(p => p.build.character.level), [274, 280]);
});
