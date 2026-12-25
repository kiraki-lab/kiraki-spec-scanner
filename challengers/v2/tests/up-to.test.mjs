import test from "node:test";
import assert from "node:assert/strict";
import { canEnter } from "../lib/boss-entry.mjs";
import { BOSS_MISSIONS } from "../lib/challengers-s5-data.mjs";
import { BOSS_ORDER, clearUpTo } from "../lib/boss-order.mjs";
import { newBuild } from "../lib/state.mjs";
import { summary } from "../lib/view-model.mjs";
import { pathOf } from "../lib/path.mjs";
import { boardView } from "../lib/path-view.mjs";

const at = (level, bossClears = []) => ({ ...newBuild(), character: { level, exp: "0" }, bossClears, bossSkips: [] });
const board = (build, view) => boardView(build, summary(build), pathOf(build), view);

test("한 번에 체크하는 동안 난이도를 누르면 그 보스까지 체크하는 단추가 된다", () => {
  const html = board(at(270), { open: "hilde", upTo: true });
  assert.deepEqual([...html.matchAll(/data-action="up-to" data-value="(hilde[^"]+)"/g)].map(m => m[1]),
    ["hilde.normal", "hilde.hard", "hilde.extreme"]);
  assert.equal(html.match(/ disabled/g).length, 2, "입장 레벨이 모자란 힐데는 못 누른다");
  assert.doesNotMatch(html, /data-action="boss"/);
  assert.match(html, /그만하기/);
  assert.match(board(at(270)), /여기까지 다 잡음/);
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
  assert.match(board(at(260), { undoText: "보스 3종을 더 체크했어요." }), /보스 3종을 더 체크했어요\.<button data-action="undo"/);
});

test("난이도가 하나뿐인 보스도 펼쳐서 체크할 수 있다", () => {
  for (const boss of new Set(BOSS_MISSIONS.map(row => row.boss))) {
    assert.match(board(at(295), { open: boss }), new RegExp(`data-action="boss" data-value="${boss}\\.`));
  }
});
