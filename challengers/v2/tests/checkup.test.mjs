import test from "node:test";
import assert from "node:assert/strict";
import { applyQuestion, coinView, emblemView } from "../lib/render.mjs";
import { headline, tierBand } from "../lib/path-view.mjs";
import { pathOf } from "../lib/path.mjs";
import { newBuild } from "../lib/state.mjs";
import { WEEKLY_BOSSES } from "../lib/emblem.mjs";
import { applyPlan, plan, summary } from "../lib/view-model.mjs";
import { drawCard } from "../lib/build-image.mjs";

test("필요한 보스 총점은 이미 받은 점수를 포함하고 요약에는 남은 점수만 나온다", () => {
  const build = { ...newBuild(), goal: "grandmaster", bossClears: ["zakum.chaos", "lotus.hard", "damien.hard"] };
  const { row } = plan(build);
  assert.equal(row.requiredBossPoints, summary(build).score.remaining + row.clearedBossPoints);
  assert.equal(row.requiredBossPoints, 107000);
  assert.equal(summary(build).score.remaining, 103100);
});

test("코인에서 직접 완료한 주와 어빌리티 선택지를 나눠 표시한다", () => {
  const build = newBuild();
  const html = coinView(build, summary(build));
  assert.match(html, /직접 완료한 주 \(총 13주\)<select id="weeklyDone">/);
  assert.match(html, /하나 획득<br>· 보스 몬스터 공격 시 데미지 증가<br>· n%/);
  assert.match(html, /<br>· 공격력<br>· 마력<\/span><b>\+500<\/b>/);
});

test("문장 줄은 주간과 최초의 +50을 구별하고 체크 뒤에도 같은 단추로 포커스를 돌릴 수 있다", () => {
  const build = newBuild();
  const now = new Date("2026-12-20T00:00:00Z");
  const buttons = () => [...emblemView(build, now).matchAll(/<button class="row-all" id="([^"]+)"[^>]*>([^<]+)/g)];
  const before = buttons().map(([, id]) => id);
  assert.equal(before.length, 6);
  assert.equal(new Set(before).size, before.length);
  assert.ok(before.includes("emblem-first-all-50"));
  build.emblem.weekly = WEEKLY_BOSSES.map(row => row.id);
  assert.deepEqual(buttons().map(([, id]) => id), before);
  assert.equal(buttons().find(([, id]) => id === "emblem-weekly-all-50")[2], "모두 해제");
});

test("레벨만 바꾸는 빌드는 적용 전에 달성 예상으로 보이고 보스 0종을 묻지 않는다", () => {
  const build = { ...newBuild(), position: 7 };
  const preview = plan(build);
  assert.equal(preview.picks.length, 0);
  assert.equal(headline(summary(build), pathOf(build)).line, "레벨만 올려도 브론즈예요.");
  assert.match(tierBand(summary(build), pathOf(build)), /다 하면 5,100점/);
  assert.equal(applyQuestion(preview, false), "Lv.267에 맞출까요?");
  const applied = applyPlan(build, preview);
  assert.match(headline(summary(applied), pathOf(applied)).title, /브론즈<\/span> 달성!/);
  assert.match(tierBand(summary(applied), pathOf(applied)), /지금 5,100점/);
  assert.match(applyQuestion(plan(newBuild()), false), /보스 5종을 더 체크할까요/);
  const same = newBuild();
  assert.equal(applyQuestion(plan(same), false, same.character), "보스 5종을 더 체크할까요?");
});

test("레벨을 내려 힐데 체크가 풀릴 때는 확인창에서 미리 알린다", () => {
  const build = { ...newBuild(), character: { level: 280, exp: "0" }, bossClears: ["hilde.hard"], position: 7 };
  const preview = plan(build);
  assert.deepEqual(applyPlan(build, preview).bossClears, []);
  assert.match(applyQuestion(preview, true), /보스 체크를 풀고 Lv\.267에 맞출까요/);
});

function cardText(build) {
  const texts = [];
  const canvas = { getContext: () => ({ fillText: text => texts.push(text),
    beginPath() {}, roundRect() {}, fill() {}, fillRect() {} }) };
  drawCard(canvas, build, summary(build), plan(build));
  return texts;
}

test("저장 이미지는 이미 달성한 목표와 다른 레벨의 예상 결과를 구분한다", () => {
  const build = { ...newBuild(), character: { level: 285, exp: "50" } };
  const current = cardText(build);
  assert.ok(current.includes("브론즈 달성"));
  assert.ok(current.includes("브론즈 달성 · 24,700점"));
  assert.doesNotMatch(current.join(" "), /달성 예상|까지 0점/);
  assert.ok(cardText({ ...build, position: 7 }).includes("브론즈 달성 예상 · 5,100점"));
});

test("추천 보스가 남아 있든 없든 이미지에 막힌 이유를 한 번만 표시한다", () => {
  for (const bossSkips of [[], ["zakum.chaos"]]) {
    const build = { ...newBuild(), goal: "grandmaster", difficultyCap: "zakum.chaos", bossSkips };
    const reason = plan(build).row.reason;
    assert.ok(reason);
    assert.equal(cardText(build).filter(text => text === reason).length, 1);
  }
});
