import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BOSS_MISSIONS, LEVEL_MISSIONS, SEASON_MISSIONS, TIERS } from "../lib/challengers-s5-data.mjs";
import { bossRoute, coinTotals, scoreGoal } from "../lib/challengers-score.mjs";
import { artifactCaps, bossLabel, tiers } from "../lib/build-extra.mjs";
import { applyPlan, burden, ladder, plan, seasonInfo, summary } from "../lib/view-model.mjs";
import { newBuild } from "../lib/state.mjs";
import { coinView, rewards } from "../lib/render.mjs";
import { pathOf } from "../lib/path.mjs";
import { boardView, columnsView, headline, tierBand } from "../lib/path-view.mjs";
import { drawCard } from "../lib/build-image.mjs";

// Pin order 02 even on a checkout without the sibling B worktree.
const fromB = process.env.CHALLENGERS_B_LIB ?? "C:/dev/worktrees/challengers-s5/lib";
const sha = path => createHash("sha256").update(readFileSync(path)).digest("hex");
for (const [file, hash] of Object.entries({
  "challengers-calendar.mjs": "6eb19e8eada92c80e074a9383f46df32309fceecc4c40574aa743fa3dee172d8",
  "challengers-s5-data.mjs": "04f43eada1b0232520e6511c15b51be004afb32ee8efafef4ad2a87e1a47a074",
  "challengers-score.mjs": "a883474d6d1dddd1237a033dffe5ee8ba9eeebabaa60e74cc809c050bdaf675a",
})) {
  test("주문 02 SHA-256 일치 · " + file, () => {
    const local = sha(new URL("../lib/" + file, import.meta.url));
    assert.equal(local, hash);
    if (process.env.CHALLENGERS_B_LIB || existsSync(fromB)) assert.equal(local, sha(join(fromB, file)));
  });
}

const sample = {
  ...newBuild(), character: { level: 280, exp: "35.2" }, goal: "diamond",
  bossClears: BOSS_MISSIONS.filter(row => row.points <= 500).map(row => row.id),
};

test("대표 사례 · 주문 02는 같은 보스의 하위 난이도를 묶어 7종으로 달성한다", () => {
  const info = summary(sample);
  const route = plan(sample);
  assert.equal(info.count, 9);
  assert.equal(info.score.total, 18900);
  assert.equal(info.score.remaining, 31100);
  assert.equal(info.coins.total, 14400);
  assert.equal(info.current.id, "gold");
  assert.equal(info.current.cap, 21);
  assert.equal(info.progress, 37.8);
  assert.equal(route.row.requiredBossPoints, 34300);
  assert.equal(route.row.remainingBossPoints, 31100);
  assert.equal(route.row.bossCount, 7);
  assert.deepEqual(route.row.recommendedBossIds, [
    "will.hard", "dusk.chaos", "verusHilla.hard", "darknell.hard",
    "hilde.normal", "blackMage.hard", "seren.normal",
  ]);
  assert.equal(bossLabel(route.picks.at(-1).id), "노멀 세렌");
  assert.equal(route.row.projectedTotal, 51900);
  assert.equal(route.picks.at(-1).reaches, true);
  const now = pathOf({ ...sample, position: route.row.index });
  assert.equal(headline(info, now).title.replace(/<[^>]+>/g, ""), "지금 레벨이면 보스 7종");
  assert.equal(headline(info, now).line, "하드 검은 마법사까지 보스 7종 잡으면 다이아몬드예요.");
  assert.match(tierBand(info, now), /다 하면 51,900점/);
});

test("결과 네 칸은 점수·힐데·코인 계산과 일치한다", () => {
  for (const lowerDifficulty of ["include", "highestOnly"]) {
    const build = { ...newBuild(), character: { level: 295, exp: "0" }, goal: "ranking",
      bossClears: BOSS_MISSIONS.map(row => row.id), lowerDifficulty,
      seasonDone: SEASON_MISSIONS.map(row => row.id), weeks: { weeklyDone: 1, passUsed: 12 } };
    const info = summary(build);
    assert.deepEqual(info.score, scoreGoal(build));
    assert.deepEqual(info.coins, coinTotals({ ...build, ...build.weeks }));
    assert.equal(info.current.id, "ranking");
    assert.equal(info.current.cap, 36);
    assert.equal(info.progress, 100);
    assert.deepEqual([info.coins.total, info.coins.advCoins],
      lowerDifficulty === "include" ? [121900, 620] : [109100, 500]);
    const noHilde = { ...build, bossClears: build.bossClears.filter(id => !id.startsWith("hilde.")) };
    const pending = summary(noHilde);
    assert.equal(pending.current.id, "diamond");
    assert.equal(pending.score.status, "scoreOnly");
    const route = pathOf(noHilde);
    assert.match(headline(pending, route).line, /익스트림 힐데/);
    assert.doesNotMatch(headline(pending, route).title, /달성!/);
    assert.match(headline(info, pathOf(build)).title, /달성!/);
  }
});

test("부담 표는 경험치 경계를 버림 처리하고 선택과 지금을 구별한다", () => {
  for (const [level, exp, band] of [[280, "35.2", 0], [285, "49.99999999999999999", 0],
    [285, "50", 50], [290, "39.999", 20], [294, "99.9", 80], [295, "0", 0]]) {
    const build = { ...sample, character: { level, exp }, position: 1 };
    const rows = burden(build);
    assert.equal(rows.length, 61);
    assert.equal(rows.filter(row => row.now).length, 1);
    assert.equal(rows.find(row => row.now).index, LEVEL_MISSIONS.findIndex(row => row.level === level && row.exp === band));
    assert.equal(rows.find(row => row.now).levelPoints, scoreGoal(build).level.points);
    assert.equal(plan(build, rows).row.index, 1);
  }
});

// 넥슨 게임정보의 입장 레벨을 시험 쪽에 따로 적어 둔다. 계산식은 힐데만 막으므로 나머지는 뺀 보스로 넘긴 결과와 같아야 한다.
const ENTRY = { kalos: 265, adversary: 270, kaling: 275, bellona: 280, brilliantOmen: 280 };
const shutAt = level => BOSS_MISSIONS.filter(row => level < (ENTRY[row.boss] ?? 0)).map(row => row.id);

test("모든 구간의 추천 수와 달성 여부를 B로 다시 계산하고 적용 전 입력을 보존한다", () => {
  for (const order of ["easy", "fewest"]) {
    const data = { ...sample, order, goal: "grandmaster", difficultyCap: "hilde.hard", bossSkips: ["bellona.easy"] };
    const rows = burden(data);
    for (const row of rows) {
      const before = structuredClone(data);
      const route = bossRoute({ ...data, character: { level: row.level, exp: row.exp },
        bossSkips: [...data.bossSkips, ...shutAt(row.level)] });
      assert.equal(row.feasible, route.status === "reached");
      assert.equal(row.bossCount, route.rows.filter(item => !item.locked && !item.done).length);
      assert.equal(row.projectedTotal, route.projected.total);
      assert.ok(!row.recommendedBossIds.includes("bellona.easy"));
      const preview = { ...data, position: row.index };
      const next = applyPlan(preview, plan(preview, rows.map(r => ({ ...r, selected: r.index === row.index }))));
      assert.equal(scoreGoal(next).total, row.projectedTotal);
      assert.deepEqual(data, before);
    }
  }
});

test("입장·제외·상한·점수 부족은 완료로 보이지 않는다", () => {
  for (const [patch, reason] of [
    [{ character: { level: 269, exp: "0" } }, "needsLevel"],
    [{ bossSkips: ["hilde.normal", "hilde.hard", "hilde.extreme"] }, "requiredBossExcluded"],
    [{ difficultyCap: "lotus.hard" }, "difficultyCapBlocked"],
    [{ bossSkips: BOSS_MISSIONS.filter(row => row.boss !== "hilde").map(row => row.id) }, "shortBy"],
  ]) {
    const build = { ...newBuild(), goal: "master", character: { level: 285, exp: "0" }, ...patch };
    const route = plan(build);
    assert.equal(route.row.blockedReason, reason);
    assert.ok(route.row.reason);
    const shown = pathOf({ ...build, position: route.row.index });
    assert.match(headline(summary(build), shown).title, /아직 못 가요/);
    assert.doesNotMatch(columnsView(shown, false), /data-action="apply"/);
  }
});

test("열한 아티팩트 상한과 골드 대비 다이아몬드 버프", () => {
  assert.deepEqual(tiers.map(row => artifactCaps[row.id]), [12, 15, 18, 21, 24, 26, 28, 30, 33, 36, 36]);
  const rows = ladder(summary(sample));
  assert.equal(rows.length, 10);
  assert.equal(rows.find(row => row.now).id, "gold");
  const goal = rows.find(row => row.target);
  assert.equal(goal.id, "diamond");
  assert.deepEqual(goal.delta, { attack: 20, normal: 0, boss: 20, ignore: 20, crit: 30,
    damage: 10, duration: 30, stat: 30, hp: 1500, meso: 20, drop: 20 });
  assert.equal(rows.find(row => row.id === "emerald").delta.drop, 0);
  assert.equal(rows.find(row => row.id === "sapphire").delta.drop, 20);
});

test("한국 날짜 기준 목요일 0시, 마감, 리프 전환", () => {
  const at = iso => seasonInfo(new Date(iso + "Z"));
  assert.equal(at("2026-12-16T14:59:59")[0], "미션 시작 전");
  assert.deepEqual(at("2026-12-19T00:00:00"), ["1주차 · 12/17 ~ 12/23", "미션 마감 3/17 · D-88", "1차 리프 1/21"]);
  assert.match(at("2026-12-23T14:59:59")[0], /^1주차/);
  assert.match(at("2026-12-23T15:00:00")[0], /^2주차/);
  assert.match(at("2027-02-17T15:00:00")[2], /2차 리프 진행 중/);
  assert.match(at("2027-03-17T14:59:59")[1], /D-Day/);
  assert.equal(at("2027-03-17T15:00:00")[0], "미션 종료");
  assert.equal(at("2027-04-01T00:00:00")[2], "리프 종료");
});

test("화면에 보스 21종과 난이도 37개, 시즌 미션 33개, 목표 10개와 지금 레벨을 표시한다", () => {
  const build = { ...sample, bossClears: ["lotus.extreme"] };
  const info = summary(build);
  const path = pathOf(build);
  const bosses = [...new Set(BOSS_MISSIONS.map(row => row.boss))];
  const list = bosses.map(open => boardView(build, info, path, { open })).join("");
  assert.equal(list.match(/data-action="open"/g).length, 21 * 21);
  // 난이도 단추는 판에 늘 있고, 펼친 보스에는 한 번 더 있다.
  assert.equal(boardView(build, info, path).match(/data-action="boss"/g).length, 37);
  assert.equal(list.match(/data-action="boss"/g).length, 37 * 21 + 37);
  // 스우는 익스트림만 체크해도 낮은 난이도까지 체크로 보인다.
  assert.equal(boardView(build, info, path).match(/aria-pressed="true"/g).length, 3);
  assert.equal(coinView(build, info).match(/data-mission=/g).length, 33);
  assert.equal(tierBand(info, path).match(/data-action="goal"/g).length, TIERS.length);
  assert.equal(rewards(info).match(/<article/g).length, 10);
  assert.equal(columnsView(path, false).match(/<small>지금 /g).length, 1);
  assert.doesNotMatch(list, /undefined/);
});

test("요약 카드의 크기와 앞 여덟 보스 텍스트를 검사한다", () => {
  const build = { ...newBuild(), goal: "ranking", character: { level: 285, exp: "50" } };
  const texts = [];
  const canvas = { getContext: () => ({ fillText: text => texts.push(text),
    beginPath() {}, roundRect() {}, fill() {}, fillRect() {} }) };
  const route = plan(build);
  drawCard(canvas, build, summary(build), route);
  assert.deepEqual([canvas.width, canvas.height], [1080, 1350]);
  assert.ok(route.picks.length > 8);
  // 스데미 중 하나만 필요하면 둘 중 하나라고 적는다.
  const label = id => route.pair?.chosen === id ? "하드 스우·데미안 중 하나" : bossLabel(id);
  route.picks.forEach((row, i) => assert.equal(texts.includes(label(row.id)), i < 8));
});
