import test from "node:test";
import assert from "node:assert/strict";
import { BOSS_MISSIONS } from "../lib/challengers-s5-data.mjs";
import { BOSS_GROUP_ORDER, BOSS_ORDER, bossRank, clearUpTo } from "../lib/boss-order.mjs";
import { newBuild, validateBuild } from "../lib/state.mjs";
import { boardView } from "../lib/path-view.mjs";
import { pathOf } from "../lib/path.mjs";
import { summary } from "../lib/view-model.mjs";

const at = (level, bossClears = [], bossSkips = []) =>
  ({ ...newBuild(), character: { level, exp: "0" }, bossClears, bossSkips });

test("모든 보스 미션이 한 번씩 순서에 들어 있다", () => {
  assert.equal(BOSS_ORDER.length, BOSS_MISSIONS.length);
  assert.deepEqual(new Set(BOSS_ORDER), new Set(BOSS_MISSIONS.map(row => row.id)));
});

test("같은 보스는 낮은 난이도가 먼저 온다", () => {
  for (const row of BOSS_MISSIONS) {
    const lower = BOSS_MISSIONS.find(other => other.boss === row.boss && other.rank === row.rank - 1);
    if (lower) assert.ok(bossRank(lower.id) < bossRank(row.id), row.id);
  }
});

test("메이린은 이지 윌 다음, 노멀 윌 앞이고 묶음도 윌 뒤에 온다", () => {
  assert.equal(bossRank("mayrin.normal"), bossRank("will.easy") + 1);
  assert.equal(bossRank("will.normal"), bossRank("mayrin.normal") + 1);
  assert.equal(BOSS_GROUP_ORDER.indexOf("mayrin"), BOSS_GROUP_ORDER.indexOf("will") + 1);
  assert.equal(BOSS_GROUP_ORDER.length, new Set(BOSS_MISSIONS.map(row => row.boss)).size);
});

test("보스 체크 화면이 쉬운 보스 순서로 그려진다", () => {
  const build = at(260);
  const html = boardView(build, summary(build), pathOf(build));
  const names = [...html.matchAll(/data-action="open" data-value="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(names, [...BOSS_GROUP_ORDER]);
  assert.deepEqual(names.slice(8, 11), ["will", "mayrin", "dusk"]);
});

test("하드 루시드까지 고르면 그보다 쉬운 보스가 모두 체크된다", () => {
  const { build, added } = clearUpTo(at(260), "lucid.hard");
  validateBuild(build);
  const limit = bossRank("lucid.hard");
  for (const id of BOSS_ORDER) {
    const row = BOSS_MISSIONS.find(r => r.id === id);
    const top = build.bossClears.map(c => BOSS_MISSIONS.find(r => r.id === c)).find(c => c.boss === row.boss);
    assert.equal(Boolean(top && top.rank >= row.rank), bossRank(id) <= limit, id);
  }
  assert.ok(build.bossClears.includes("lotus.hard") && build.bossClears.includes("mayrin.normal"));
  assert.ok(!build.bossClears.includes("lotus.normal"), "같은 보스는 높은 난이도 하나만");
  assert.equal(added.length, build.bossClears.length);
});

test("이미 더 높은 난이도를 잡은 보스는 그대로 두고, 제외한 보스는 풀린다", () => {
  const start = at(270, ["lucid.hard"], ["will.easy", "seren.normal"]);
  const { build, added } = clearUpTo(start, "will.normal");
  assert.ok(build.bossClears.includes("lucid.hard"));
  assert.ok(!added.some(id => id.startsWith("lucid.")));
  assert.deepEqual(build.bossSkips, ["seren.normal"]);
  assert.ok(build.bossClears.includes("will.normal"));
  assert.equal(clearUpTo(build, "will.normal").added.length, 0);
});

test("입장 레벨이 모자란 힐데는 건너뛴다", () => {
  const { build } = clearUpTo(at(270), "hilde.extreme");
  validateBuild(build);
  assert.ok(build.bossClears.includes("hilde.normal"));
  assert.ok(!build.bossClears.some(id => id === "hilde.hard" || id === "hilde.extreme"));
  assert.throws(() => clearUpTo(at(270), "nope.normal"));
});

test("한 보스에 여러 난이도가 저장돼 있어도 가장 높은 기록을 지키고 제외도 푼다", () => {
  const kept = clearUpTo(at(260, ["lucid.hard", "lucid.easy"]), "lucid.normal").build;
  assert.ok(kept.bossClears.includes("lucid.hard"));
  assert.ok(!kept.bossClears.includes("lucid.normal"));
  const before = summary(at(260, ["lucid.hard", "lucid.easy"])).score.boss.completedIds;
  assert.ok(before.every(id => summary(kept).score.boss.completedIds.includes(id)));
  const { build } = clearUpTo(at(260, ["lucid.easy", "lucid.hard"], ["lucid.normal"]), "lucid.normal");
  assert.ok(!build.bossSkips.includes("lucid.normal"));
});
