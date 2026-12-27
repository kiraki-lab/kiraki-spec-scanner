import test from "node:test";
import assert from "node:assert/strict";
import { canEnter } from "../lib/boss-entry.mjs";
import { BOSS_MISSIONS } from "../lib/challengers-s5-data.mjs";
import { BOSS_ORDER, checkUpTo, clearedUpTo, clearUpTo } from "../lib/boss-order.mjs";
import { newBuild } from "../lib/state.mjs";
import { summary } from "../lib/view-model.mjs";
import { pathOf, setBossClear } from "../lib/path.mjs";
import { faceArt } from "../lib/icons.mjs";
import { boardView } from "../lib/path-view.mjs";

const at = (level, bossClears = []) => ({ ...newBuild(), character: { level, exp: "0" }, bossClears, bossSkips: [] });
const board = (build, view) => boardView(build, summary(build), pathOf(build), view);

test("한 번에 체크하는 목록은 늘 보이고 입장 레벨이 모자란 보스는 못 고른다", () => {
  const html = board(at(268));
  const options = [...html.matchAll(/<option value="([^"]+)"([^>]*)>([^<]+)/g)];
  assert.deepEqual(options.map(m => m[1]), BOSS_ORDER);
  for (const [, id, flags, name] of options) assert.equal(/ disabled/.test(flags), !canEnter(id, 268), name);
  assert.match(html, /노멀 힐데 \(270레벨부터\)/);
  assert.match(html, /어디까지 잡았나요\?/);
  assert.match(html, /data-action="clear" disabled/);
  assert.match(board(at(268, ["zakum.chaos"])), /data-action="clear">모두 지우기/);
});

test("노멀 세렌까지 체크하면 노멀 힐데도 들어가고, 레벨이 모자라 빠지면 알려 준다", () => {
  const ready = checkUpTo(at(270), "seren.normal");
  assert.ok(ready.build.bossClears.includes("hilde.normal"));
  assert.deepEqual(ready.locked, []);
  const early = checkUpTo(at(268), "seren.normal");
  assert.ok(!early.build.bossClears.includes("hilde.normal"));
  assert.deepEqual(early.locked, ["hilde.normal"]);
  assert.deepEqual(checkUpTo(at(260), "seren.hard").locked, ["hilde.normal", "kalos.easy", "adversary.easy"]);
});

test("한 번에 체크한 뒤 하나씩 켜고 끌 수 있고, 목록은 지금 체크와 꼭 맞을 때만 그 보스를 보여 준다", () => {
  let { build } = checkUpTo(at(270), "seren.normal");
  assert.equal(clearedUpTo(build), "seren.normal");
  assert.match(board(build), /<option value="seren.normal" selected>/);
  build = setBossClear(build, "hilde.normal");
  assert.ok(!build.bossClears.includes("hilde.normal") && build.bossClears.includes("seren.normal"));
  assert.equal(clearedUpTo(build), null);
  assert.equal(clearedUpTo(at(270)), null);
  assert.equal(clearedUpTo(setBossClear(build, "hilde.normal")), "seren.normal");
  // 저장된 기록에 한 보스의 난이도가 여럿이어도 가장 높은 것만 본다.
  const lucid = checkUpTo(at(270), "lucid.normal").build;
  assert.equal(clearedUpTo({ ...lucid, bossClears: [...lucid.bossClears, "lucid.easy"] }), "lucid.normal");
});

test("순서대로 체크해 둔 상태에서 낮은 보스를 고르면 내려가고, 따로 체크한 어려운 보스는 남긴다", () => {
  const seren = checkUpTo(at(270), "seren.normal").build;
  const lower = checkUpTo(seren, "dusk.normal");
  assert.equal(clearedUpTo(lower.build), "dusk.normal");
  assert.deepEqual(lower.kept, []);
  const own = setBossClear(checkUpTo(at(270), "lucid.normal").build, "damien.hard");
  const more = checkUpTo(own, "darknell.normal");
  assert.deepEqual(more.kept, ["damien.hard"]);
  assert.deepEqual(checkUpTo(at(270, ["lotus.normal", "lotus.hard", "lotus.extreme"]), "zakum.chaos").kept, ["lotus.extreme"]);
  assert.ok(more.build.bossClears.includes("damien.hard") && more.build.bossClears.includes("darknell.normal"));
});

test("목표 기둥에서 그란디스 보스는 이지·노멀도 난이도를 붙인다", () => {
  for (const { id, boss } of BOSS_MISSIONS) {
    const labeled = /class="mark"/.test(faceArt(id));
    if (["hilde", "seren", "kalos", "adversary", "kaling", "bellona", "brilliantOmen"].includes(boss)) assert.ok(labeled, id);
  }
});

test("고른 보스까지 체크하면 판에서도 앞쪽 보스가 모두 잡은 것으로 보인다", () => {
  for (const id of ["lucid.normal", "verusHilla.normal", "hilde.normal"]) {
    const { build } = clearUpTo(at(270), id);
    const done = summary(build).score.boss.completedIds;
    const before = BOSS_ORDER.slice(0, BOSS_ORDER.indexOf(id) + 1).filter(row => canEnter(row, 270));
    assert.ok(before.every(row => done.includes(row)), id);
    const marked = board(build).match(/까지 잡음/g).length;
    assert.equal(marked, new Set(done.map(row => row.split(".")[0])).size);
  }
});

test("되돌리기는 요청할 때만 보인다", () => {
  assert.doesNotMatch(board(at(260)), /data-action="undo"/);
  assert.match(board(at(260), { undoText: "보스 3종을 더 체크했어요." }), /보스 3종을 더 체크했어요\.<\/span><button data-action="undo"/);
});

test("난이도가 하나뿐인 보스도 펼쳐서 체크할 수 있다", () => {
  for (const boss of new Set(BOSS_MISSIONS.map(row => row.boss))) {
    assert.match(board(at(295), { open: boss }), new RegExp(`data-action="boss" data-value="${boss}\\.`));
  }
});
