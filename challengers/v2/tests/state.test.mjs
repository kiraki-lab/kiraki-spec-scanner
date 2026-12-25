import test from "node:test";
import assert from "node:assert/strict";
import { setBossClear } from "../lib/path.mjs";
import { BOSS_MISSIONS, SEASON_MISSIONS } from "../lib/challengers-s5-data.mjs";
import {
  active, addProfile, decodeBuild, encodeBuild, loadStore, newBuild, newStore,
  removeActive, saveStore, validateBuild, validateStore,
} from "../lib/state.mjs";

function sample() {
  return {
    ...newBuild(), character: { level: 286, exp: "49.99999999999999999" },
    goal: "grandmaster", bossClears: ["hilde.normal", "lotus.hard"],
    bossSkips: ["seren.hard"], lowerDifficulty: "highestOnly", order: "fewest",
    difficultyCap: "hilde.hard", seasonDone: ["genesis1", "skill2"],
    weeks: { weeklyDone: 2, passUsed: 1 }, position: 33,
  };
}

test("기본값과 모든 빌드 필드가 해시로 왕복한다", () => {
  const data = newBuild();
  assert.equal(data.lowerDifficulty, "include");
  assert.equal(data.order, "easy");
  const full = { ...sample(), character: { level: 295, exp: "0" }, bossSkips: [],
    bossClears: BOSS_MISSIONS.map(row => row.id), seasonDone: SEASON_MISSIONS.map(row => row.id) };
  for (const build of [data, sample(), full]) {
    const url = new URL("https://example.org/challengers/v2/");
    url.hash = encodeBuild(build);
    assert.deepEqual(decodeBuild(url.hash), build);
  }
});

test("잘못된 해시·레벨·경험치·미션·중복·입장 불가·주간 수를 거부한다", () => {
  for (const hash of ["", "#s5=", "#s4=abc", "#s5=!", "#s5=e30", "#s5=" + "a".repeat(8193)]) {
    assert.throws(() => decodeBuild(hash));
  }
  for (const patch of [
    { character: null }, { character: { level: 259, exp: "0" } }, { character: { level: 296, exp: "0" } },
    { character: { level: 269, exp: "0" } }, { character: { level: 285.5, exp: "0" } },
    ...["", "100", "-1", "1e2", "NaN", 50, null].map(exp => ({ character: { level: 286, exp } })),
    { bossClears: ["lotus-hard"] }, { bossClears: ["will.easy", "will.easy"] },
    { bossSkips: ["hilde.normal"] }, { bossSkips: ["fake"] }, { seasonDone: ["fake"] },
    { goal: "challenger" }, { difficultyCap: "hilde" }, { lowerDifficulty: false },
    { order: "hard" }, { position: 61 }, { position: 1.3 }, { name: "유출 금지" },
    { weeks: { weeklyDone: -1, passUsed: 0 } }, { weeks: { weeklyDone: 0, passUsed: 13 } },
    { weeks: { weeklyDone: 13, passUsed: 1 } }, { weeks: { weeklyDone: 1.5, passUsed: 1 } },
  ]) assert.throws(() => validateBuild({ ...sample(), ...patch }), TypeError);
});

test("캐릭터 목록과 선택 ID가 맞아야 백업을 복원한다", () => {
  const store = newStore();
  addProfile(store, "부캐", sample());
  const profile = active(store);
  assert.deepEqual(validateStore(JSON.parse(JSON.stringify(store))), store);
  for (const invalid of [
    null, {}, { ...store, version: 2 }, { ...store, profiles: [] },
    { ...store, activeProfileId: 42 }, { ...store, profiles: [profile, profile] },
    ...[{ name: "  " }, { name: "a".repeat(25) }, { id: "2" }, { build: {} }]
      .map(patch => ({ ...store, profiles: [{ ...profile, ...patch }] })),
  ]) assert.throws(() => validateStore(invalid), TypeError);
  assert.deepEqual(removeActive(store), newStore());
  assert.deepEqual(removeActive(newStore()), newStore());
});

test("저장·복원·공유 저장은 시즌5 키만 읽고 쓰며 공유 원본과 내 캐릭터는 분리된다", () => {
  const accesses = [];
  const values = new Map([["kiraki-challengers-calculator:v1", "시즌4 진행도"]]);
  const storage = {
    setItem(key, value) { accesses.push(key); values.set(key, value); },
    getItem(key) { accesses.push(key); return values.get(key) ?? null; },
  };
  const store = loadStore(storage);
  active(store).name = "나의 캐릭터";
  saveStore(storage, store);
  const shared = decodeBuild(encodeBuild(sample()));
  shared.goal = "diamond";
  assert.deepEqual(loadStore(storage), store);
  addProfile(store, "공유 캐릭터", shared);
  shared.goal = "ranking";
  assert.equal(active(store).build.goal, "diamond");
  assert.equal(store.profiles[0].build.goal, "bronze");
  saveStore(storage, store);
  assert.deepEqual(loadStore(storage), store);
  assert.throws(() => saveStore(storage, { ...store, version: 4 }));
  assert.deepEqual(new Set(accesses), new Set(["kiraki-challengers-s5:v1"]));
  assert.equal(values.get("kiraki-challengers-calculator:v1"), "시즌4 진행도");
  values.set("kiraki-challengers-s5:v1", "{");
  assert.throws(() => loadStore(storage));
  assert.equal(values.get("kiraki-challengers-s5:v1"), "{");
});

test("제외한 난이도를 직접 체크하면 제외가 풀리고 자동 완료는 직접 체크에 넣지 않는다", () => {
  const build = setBossClear(sample(), "seren.hard");
  assert.deepEqual(build.bossSkips, []);
  assert.ok(!build.bossClears.includes("seren.normal"));
  assert.deepEqual(setBossClear(build, "seren.hard").bossClears, [...sample().bossClears, "seren.normal"], "한 단계만 내려간다");
  assert.throws(() => setBossClear(newBuild(), "hilde.normal"));
});
