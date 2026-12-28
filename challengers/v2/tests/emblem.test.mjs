import test from "node:test";
import assert from "node:assert/strict";
import { BOSS_MISSIONS } from "../lib/challengers-s5-data.mjs";
import {
  currentWeek, emblemResult, FIRST_BOSSES, importFirstBosses, newEmblem, STAGES, WEEKLY_BOSSES,
} from "../lib/emblem.mjs";
import { emblemView } from "../lib/render.mjs";
import {
  active, addProfile, decodeBuild, encodeBuild, loadStore, newBuild, newStore, saveStore, validateBuild,
} from "../lib/state.mjs";

test("미션 마감 뒤에는 마지막 주차 표를 유지하되 지금 13주차라고 하지 않는다", () => {
  const end = new Date("2027-03-18T00:00:00+09:00");
  const view = emblemView(newBuild(), end);
  assert.match(view, /13주차까지 모은 문장/);
  assert.doesNotMatch(view, /지금 13주차/);
  assert.match(view, /미션 종료/);
});

const now = new Date("2026-12-19T04:00:00Z");
const result = (patch, level = 280) => emblemResult({ ...newEmblem(), ...patch }, level, now);
const all = FIRST_BOSSES.map(row => row.id);
const weekly = WEEKLY_BOSSES.map(row => row.id);
const sample = {
  week: 7, hunt: 500, weekly: ["seren.normal", "kalos.easy"],
  first: ["lotus.hard", "damien.hard", "lucid.normal", "will.normal", "slime.normal",
    "mayrin.normal", "dusk.normal", "darknell.normal"],
};

test("모든 미션은 기존 보스이고 최초 20개는 한 번만 2,600개, 주간 4개는 매주 200개", () => {
  const ids = new Set(BOSS_MISSIONS.map(row => row.id));
  assert.equal(new Set(all).size, 20);
  assert.equal(new Set(weekly).size, 4);
  assert.ok([...all, ...weekly].every(id => ids.has(id)));
  assert.ok(STAGES.every(row => all.includes(row.id)));
  const { forecast, targetWeek } = result({ first: all, weekly });
  assert.equal(forecast.length, 13);
  for (const row of forecast) {
    assert.equal(row.first, 2600);
    assert.equal(row.weekly, row.week * 200);
    assert.equal(row.total, 2600 + row.week * 700);
  }
  assert.equal(targetWeek, 6);
});

test("상위 난이도는 최초·주간·단계에 모두 반영하고 중복으로 세지 않는다", () => {
  const first = ["lotus.extreme", "lucid.hard", "lucid.normal", "hilde.hard"];
  const bosses = ["seren.hard", "seren.normal", "kalos.normal", "adversary.normal", "hilde.extreme"];
  const { selected, possible } = result({ first, weekly: bosses, hunt: 0 });
  assert.equal(selected.first, 200 + 325 + 200);
  assert.equal(selected.weekly, 200);
  assert.equal(possible, 2);
  const imported = importFirstBosses([...first, "seren.hard", "zakum.chaos"]);
  assert.deepEqual(imported, ["lucid.normal", "lotus.hard", "lucid.hard", "hilde.normal"]);
  assert.equal(result({ first: imported }).selected.first, selected.first);
  assert.deepEqual(importFirstBosses(["will.hard"]), ["will.hard"]);
  assert.equal(result({ first: ["will.easy"] }).selected.first, 50);
});

test("한국 목요일 0시에 자동 주차가 바뀌고 수동 주차와 저장된 null은 유지된다", () => {
  const input = newEmblem();
  for (const [iso, week] of [["2026-12-01T00:00Z", 1], ["2026-12-23T14:59:59Z", 1],
    ["2026-12-23T15:00Z", 2], ["2027-03-17T15:00Z", 13]]) {
    const time = new Date(iso);
    assert.equal(currentWeek(time), week);
    assert.equal(emblemResult(input, 260, time).selected.week, week);
    assert.equal(emblemResult({ ...input, week: 7 }, 260, time).selected.week, 7);
    assert.equal(input.week, null);
  }
});

test("사냥은 주 500개까지이고, 보충을 켜면 주차별 부족분만 구매한다", () => {
  assert.equal(result({ hunt: 600, week: 13 }).selected.hunt, 6500);
  assert.equal(result({ hunt: 0 }).targetWeek, null);
  assert.equal(result({ hunt: 300, week: 3 }).selected.total, 900);
  const { selected, targetWeek } = result({ hunt: 300, week: 3, topUp: true });
  assert.equal(selected.hunt, 1300);
  assert.equal(selected.bought, 400);
  assert.equal(selected.mp, 4000);
  assert.equal(result({ hunt: 0, week: 1, topUp: true }).selected.bought, 0);
  assert.equal(targetWeek, null);
});

test("구매는 6,500개까지 100개 단위, 직접 모은 문장은 초과해도 유지", () => {
  const input = { week: 13, hunt: 300, first: all, topUp: true };
  const exact = result(input).selected;
  assert.equal(exact.total, 6500);
  assert.equal(exact.mp, 0);
  const partial = result({ ...input, first: ["verusHilla.normal"] }).selected;
  assert.equal(partial.total, 6475);
  assert.equal(partial.mp, 24000);
  const above = result({ ...input, weekly }).selected;
  assert.equal(above.total, 9100);
  assert.equal(above.bought, 0);
});

test("13주차에도 지난주까지 12주분만 사서 6,000개, 성장 마감 전 값과 같다", () => {
  const input = { ...newEmblem(), week: 13, hunt: 0, topUp: true };
  const { selected, targetWeek } = result(input);
  assert.equal(selected.total, 6000);
  assert.equal(selected.mp, 60000);
  assert.equal(targetWeek, null);
  assert.match(emblemView({ ...newBuild(), emblem: input }, now), /6,000개 구매 · 60,000 MP/);
  const full = result({ ...input, first: all });
  assert.equal(full.selected.total, 6500);
  assert.equal(full.selected.mp, 39000);
  assert.equal(full.forecast[7].total, 6100);
  assert.equal(full.targetWeek, 9);
});

test("대표 사례는 7주차 5,300개로 9단계, 솔격까지 보면 6단계", () => {
  const { selected, possible, next, targetWeek } = result(sample, 270);
  assert.deepEqual(selected, { week: 7, hunt: 3500, weekly: 700, first: 1100,
    bought: 0, mp: 0, total: 5300, stage: 9 });
  assert.equal(targetWeek, 9);
  assert.equal(possible, 6);
  assert.equal(next.missingBoss, "verusHilla.normal");
  assert.equal(next.status, "보스 필요");
});

test("문장·레벨·솔격 부족분을 함께 구하고 앞 단계가 비면 뒤 단계를 열지 않는다", () => {
  const early = result({ first: ["lotus.normal", "lucid.easy", "mayrin.normal"], hunt: 0 });
  assert.equal(early.selected.stage, 2);
  assert.equal(early.next.status, "문장 부족");
  assert.equal(early.next.missing, 100);
  const stalled = result({ first: all.filter(id => id !== "mayrin.normal"), week: 13 });
  assert.equal(stalled.possible, 2);
  assert.equal(stalled.stages.at(-1).status, "보스 필요");
  const low = result({ first: all, week: 13 }, 274);
  assert.equal(low.possible, 7);
  assert.equal(low.next.status, "레벨 부족");
  assert.equal(low.next.levels, 1);
  const three = result({ first: ["lotus.normal", "lucid.easy", "mayrin.normal"], hunt: 100 }, 260);
  assert.deepEqual([three.next.missing, three.next.levels, three.next.missingBoss], [750, 5, "will.normal"]);
  const full = result({ first: all, week: 13 });
  assert.equal(full.possible, 10);
  assert.equal(full.next, null);
});

test("공개판 저장·공유 링크는 문장 칸만 기본값으로 채우고 캐릭터별 선택은 따로 저장한다", () => {
  const store = newStore();
  const legacy = active(store).build;
  legacy.goal = "gold";
  legacy.bossClears = ["lotus.hard"];
  delete legacy.emblem;
  const hash = "#s5=" + Buffer.from(JSON.stringify(legacy)).toString("base64url");
  const expected = { ...legacy, emblem: newEmblem() };
  assert.deepEqual(decodeBuild(hash), expected);
  let text = JSON.stringify(store);
  const storage = {
    getItem(key) { assert.equal(key, "kiraki-challengers-s5:v1"); return text; },
    setItem(key, value) { assert.equal(key, "kiraki-challengers-s5:v1"); text = value; },
  };
  const restored = loadStore(storage);
  assert.deepEqual(active(restored).build, expected);
  addProfile(restored, "두번째");
  const build = active(restored).build;
  build.emblem = { ...sample, topUp: true, hunt: 200 };
  saveStore(storage, restored);
  assert.deepEqual(loadStore(storage), restored);
  assert.deepEqual(restored.profiles[0].build, expected);
  assert.deepEqual(decodeBuild(encodeBuild(build)), build);
  delete legacy.position;
  assert.throws(() => validateBuild(legacy), TypeError);
});

test("문장 값이 깨진 경우와 알 수 없는 추가 키는 거부한다", () => {
  for (const patch of [{ week: 14 }, { week: 0 }, { week: 1.1 }, { hunt: 50 }, { hunt: -100 },
    { hunt: 600 }, { weekly: ["lotus.normal"] }, { first: ["seren.normal"] }, { topUp: 1 },
    { first: ["mayrin.normal", "mayrin.normal"] }, { unknown: 1 }]) {
    assert.throws(() => validateBuild({ ...newBuild(), emblem: { ...newEmblem(), ...patch } }), TypeError);
  }
  for (const emblem of [null, {}, undefined]) assert.throws(() => validateBuild({ ...newBuild(), emblem }), TypeError);
});

test("문장 화면은 보스 24개, 성장 10단계, 예측 13주와 선택 주차를 표시한다", () => {
  const html = emblemView({ ...newBuild(), emblem: { ...newEmblem(), ...sample } }, now);
  assert.equal(html.match(/data-emblem=/g).length, 24);
  assert.equal(html.match(/<tr[ >]/g).length, 10 + 13 + 2);
  assert.match(html, /자동\(지금 1주차\)/);
  assert.match(html, /aria-current="true">\s*<td>7주차<\/td><td>5,300개<\/td><td>9단계/);
  assert.match(html, /9주차에 처음으로 6,500개/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test("점수 줄마다 전부 체크 단추를 두고, 자동 완료는 빼고, 다 켜져 있으면 모두 해제로 바뀐다", () => {
  const rows = html => [...html.matchAll(/data-action="emblem-row" data-key="(\w+)" data-value="([^"]+)"[\s\S]*?>([^<]+)<\/button>/g)]
    .map(([, key, ids, label]) => ({ key, ids: ids.split(","), label }));
  const empty = rows(emblemView({ ...newBuild(), emblem: newEmblem() }, now));
  const groups = new Set(FIRST_BOSSES.map(b => b.amount));
  assert.equal(empty.filter(r => r.key === "first").length, groups.size);
  assert.equal(empty.filter(r => r.key === "weekly").length, 1);
  assert.ok(empty.every(r => r.label === "전부 체크"));
  for (const amount of groups) {
    const ids = FIRST_BOSSES.filter(b => b.amount === amount).map(b => b.id);
    assert.ok(empty.some(r => r.key === "first" && r.ids.join() === ids.join()));
  }
  const top = FIRST_BOSSES.filter(b => b.amount === 50).map(b => b.id);
  const full = rows(emblemView({ ...newBuild(), emblem: { ...newEmblem(), first: top } }, now));
  assert.equal(full.find(r => r.ids.includes(top[0])).label, "모두 해제");
  const hard = FIRST_BOSSES.find(b => b.amount > 50 && FIRST_BOSSES.some(l => l.amount === 50 && l.id.split(".")[0] === b.id.split(".")[0]));
  const auto = rows(emblemView({ ...newBuild(), emblem: { ...newEmblem(), first: [hard.id] } }, now)).find(r => r.key === "first" && r.ids.every(id => top.includes(id)));
  assert.ok(!auto || !auto.ids.some(id => id.split(".")[0] === hard.id.split(".")[0]));
});
