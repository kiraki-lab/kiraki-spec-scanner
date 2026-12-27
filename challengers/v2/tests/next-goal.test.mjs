import test from "node:test";
import assert from "node:assert/strict";
import { TIERS } from "../lib/challengers-s5-data.mjs";
import { BOSS_ORDER, checkUpTo } from "../lib/boss-order.mjs";
import { followGoal } from "../lib/next-goal.mjs";
import { setBossClear } from "../lib/path.mjs";
import { newBuild } from "../lib/state.mjs";
import { summary } from "../lib/view-model.mjs";

const at = (level, patch = {}) => ({ ...newBuild(), character: { level, exp: "0" }, ...patch });
const upTo = (build, id) => followGoal(build, checkUpTo(build, id).build);

test("260에서 노멀 세렌까지 체크하면 목표가 브론즈에서 사파이어로 넘어간다", () => {
  const start = at(260);
  const next = upTo(start, "seren.normal");
  assert.equal(summary(next).score.total, 37700);
  assert.equal(summary(next).current.id, "emerald");
  assert.equal(next.goal, "sapphire");
  assert.equal(next.position, null);
  assert.equal(start.goal, "bronze");
});

test("직접 고른 목표에 아직 못 미치면 그대로 둔다", () => {
  for (const goal of ["sapphire", "diamond", "ranking"]) {
    const build = at(260, { goal });
    const next = upTo(build, "seren.normal");
    assert.equal(next.goal, goal);
    assert.deepEqual(next, checkUpTo(build, "seren.normal").build);
  }
});

test("이미 넘은 티어를 직접 고르면 점수가 오를 때까지 그대로 둔다", () => {
  const next = upTo(at(260), "seren.normal");
  const chosen = followGoal(next, { ...next, goal: "bronze" });
  assert.equal(chosen.goal, "bronze");
  assert.equal(followGoal(chosen, { ...chosen, order: "fewest" }).goal, "bronze");
  assert.equal(followGoal(chosen, setBossClear(chosen, "seren.normal")).goal, "bronze");
});

test("체크를 풀면 저절로 옮긴 목표만 사람이 고른 목표까지 돌아온다", () => {
  const next = upTo(at(260, { goal: "silver" }), "seren.normal");
  assert.equal(next.goal, "sapphire");
  const other = followGoal(next, { ...next, order: "fewest" });
  assert.equal(followGoal(other, { ...other, bossClears: [] }).goal, "silver");
  const chosen = followGoal(next, { ...next, goal: "master" });
  assert.equal(followGoal(chosen, { ...chosen, bossClears: [] }).goal, "master");
});

test("레벨만 올려 목표를 넘어도 옮긴다", () => {
  const start = upTo(at(260), "seren.normal");
  const next = followGoal(start, { ...start, character: { level: 285, exp: "0" } });
  assert.notEqual(summary(next).score.status, "reached");
  assert.ok(TIERS.findIndex(tier => tier.id === next.goal) > TIERS.findIndex(tier => tier.id === "sapphire"));
});

test("힐데가 필요한 티어는 점수만 넘어서는 지나치지 않는다", () => {
  const build = at(285);
  const all = checkUpTo(build, BOSS_ORDER.at(-1)).build;
  const next = followGoal(build, { ...all, bossClears: all.bossClears.filter(id => !id.startsWith("hilde.")) });
  assert.equal(summary(next).score.status, "scoreOnly");
});

test("챌린저까지 채우면 챌린저 달성에 머문다", () => {
  const build = at(295);
  const next = upTo(build, BOSS_ORDER.at(-1));
  assert.equal(summary(next).current.id, "ranking");
  assert.equal(next.goal, "ranking");
  assert.equal(summary(next).score.status, "reached");
});
