import test from "node:test";
import assert from "node:assert/strict";
import { boardView, columnsView, headline } from "../lib/path-view.mjs";
import { pathOf } from "../lib/path.mjs";
import { newBuild } from "../lib/state.mjs";
import { applyPlan, burden, plan, summary } from "../lib/view-model.mjs";

const build = (extra = {}) => ({ ...newBuild(), goal: "emerald", character: { level: 270, exp: "0" }, ...extra });
// 기본 레벨을 새로 고르지 않게 지금 레벨을 직접 고른 상태로 본다.
const here = b => ({ ...b, position: b.position ?? burden(b).findIndex(row => row.now) });
const view = (b, pick = null) => columnsView(pathOf(here(b), pick), false);
const ids = route => route.picks.map(item => item.id);

test("스데미 중 하나만 필요하면 둘 중 하나로 묶어 보여 준다", () => {
  const b = build();
  assert.deepEqual(plan(b).pair, { chosen: "lotus.hard", other: "damien.hard" });
  const html = view(b);
  assert.match(html, /하드 스우·데미안은 하나만 잡아도 돼요/);
  assert.match(headline(summary(b), pathOf(here(b))).line, /보스 \d+종|스우\(또는 데미안\)/);
  assert.match(html, /data-action="pair" data-value="lotus.hard" aria-pressed="true">스우/);
  assert.match(html, /data-action="pair" data-value="damien.hard" aria-pressed="false">데미안/);
});

test("데미안을 고르면 같은 점수로 데미안을 잡는 루트가 되고 저장 상태는 그대로다", () => {
  const b = build();
  const before = plan(b);
  const after = plan(b, undefined, "damien.hard");
  assert.ok(ids(after).includes("damien.hard") && !ids(after).includes("lotus.hard"));
  assert.deepEqual(after.pair, { chosen: "damien.hard", other: "lotus.hard" });
  assert.equal(after.route.projected.total, before.route.projected.total);
  assert.equal(after.route.projected.boss.coins, before.route.projected.boss.coins);
  assert.match(view(b, "damien.hard"), /data-value="damien.hard" aria-pressed="true">데미안/);
  // 체크하면 데미안만 들어가고 제외 목록은 비어 있다.
  const applied = applyPlan(b, after);
  assert.ok(applied.bossClears.includes("damien.hard") && !applied.bossClears.includes("lotus.hard"));
  assert.deepEqual(applied.bossSkips, []);
  // 다시 스우를 고르면 처음과 같다.
  assert.deepEqual(ids(plan(b, undefined, "lotus.hard")), ids(before));
});

test("둘 다 잡아야 하거나 얻는 점수가 다르면 묶지 않는다", () => {
  const both = { ...newBuild(), goal: "gold", character: { level: 270, exp: "0" } };
  assert.ok(ids(plan(both)).includes("damien.hard"));
  assert.equal(plan(both).pair, null);
  assert.equal(plan(build({ bossClears: ["lotus.normal"] })).pair, null);
});

test("익스트림 스우가 같이 추천되면 스우로 바꾸게 하지 않는다", () => {
  const b = { ...newBuild(), goal: "ranking", lowerDifficulty: "highestOnly", character: { level: 290, exp: "0" } };
  const route = plan(b);
  assert.ok(ids(route).includes("lotus.extreme"));
  assert.equal(route.pair, null);
  // 고른다고 해도 추천이 바뀌지 않는다.
  assert.deepEqual(ids(plan(b, undefined, "lotus.hard")), ids(route));
});

test("사용자가 못 잡는다고 뺀 보스는 고르게 하지 않고 체크해도 제외가 남는다", () => {
  const b = build({ bossSkips: ["lotus.hard"] });
  const route = plan(b, undefined, "lotus.hard");
  assert.equal(route.pair, null);
  assert.ok(!ids(route).includes("lotus.hard"));
  assert.deepEqual(applyPlan(b, route).bossSkips, ["lotus.hard"]);
});

test("고른 뒤 목표를 바꿔도 남는 제외가 없어 달성이 막히지 않는다", () => {
  const b = build({ difficultyCap: "hilde.normal" });
  const picked = plan(b, undefined, "damien.hard");
  assert.equal(picked.pair?.chosen, "damien.hard");
  const sapphire = { ...b, goal: "sapphire" };
  assert.equal(plan(sapphire, undefined, "damien.hard").route.projected.total, plan(sapphire).route.projected.total);
  assert.equal(plan(sapphire).route.projected.total, 40000);
});

test("고른 보스가 표의 가장 어려운 보스와 추천 목록에도 맞게 바뀐다", () => {
  const b = { ...newBuild(), goal: "bronze", order: "fewest", difficultyCap: "damien.hard", character: { level: 261, exp: "0" } };
  const rows = burden(b);
  const before = plan(b, rows);
  assert.equal(before.row.hardestBossId, "lotus.hard");
  const after = plan(b, rows, "damien.hard");
  assert.equal(after.pair?.chosen, "damien.hard");
  assert.equal(after.row.hardestBossId, "damien.hard");
  assert.ok(after.row.recommendedBossIds.includes("damien.hard") && !after.row.recommendedBossIds.includes("lotus.hard"));
  const col = pathOf(here(b), "damien.hard").columns.find(row => row.selected);
  assert.ok(col.recommendedBossIds.includes("damien.hard"));
  const board = boardView(here(b), summary(b), pathOf(here(b), "damien.hard"));
  assert.match(board, /aria-label="데미안, \d번째로 하드"/);
  assert.doesNotMatch(board, /aria-label="스우, [^"]*번째로/);
  // 다른 칸은 그대로다.
  assert.equal(after.row.bossCount, before.row.bossCount);
  assert.equal(after.row.projectedTotal, before.row.projectedTotal);
});
