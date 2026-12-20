import test from "node:test";
import assert from "node:assert/strict";
import { canEnterBoss } from "../lib/challengers-score.mjs";
import { BOSS_ORDER, clearUpTo } from "../lib/boss-order.mjs";
import { newBuild } from "../lib/state.mjs";
import { clearUpToLadder } from "../lib/render.mjs";

const at = (level, bossClears = []) => ({ ...newBuild(), character: { level, exp: "0" }, bossClears, bossSkips: [] });
const buttons = html => [...html.matchAll(/data-value="([^"]+)"(?: class="edge")?\s+aria-pressed="(true|false)"/g)]
  .map(m => ({ id: m[1], pressed: m[2] === "true" }));
const edge = html => html.match(/data-value="([^"]+)" class="edge"/)?.[1] ?? null;

test("들어갈 수 있는 보스만 쉬운 순서로 버튼이 된다", () => {
  for (const level of [260, 270, 290]) {
    const ids = buttons(clearUpToLadder(at(level))).map(item => item.id);
    assert.deepEqual(ids, BOSS_ORDER.filter(id => canEnterBoss(id, level)), String(level));
  }
});

test("아무것도 안 잡았으면 눌린 버튼도 경계도 없다", () => {
  const html = clearUpToLadder(at(260));
  assert.ok(buttons(html).every(item => !item.pressed));
  assert.equal(edge(html), null);
  assert.doesNotMatch(html, /지금 .*까지 다 잡았어요/);
  assert.doesNotMatch(html, /data-action="undo"/);
});

test("고른 보스까지 체크하면 그 보스가 경계가 되고 앞쪽은 모두 눌린다", () => {
  for (const id of ["lucid.normal", "verusHilla.normal", "hilde.normal"]) {
    const html = clearUpToLadder(clearUpTo(at(270), id).build);
    const list = buttons(html);
    const i = list.findIndex(item => item.id === id);
    assert.ok(list.slice(0, i + 1).every(item => item.pressed), id);
    assert.equal(edge(html), id);
    // 지금 상태와 누르는 법은 따로 한 문장씩 보인다.
    assert.match(html, /<p class="up-to-now">지금 [^.<]+까지 다 잡았어요\.<\/p>/);
    assert.match(html, /<p class="hint">보스를 누르면 [^.<]+\.<\/p>/);
  }
});

test("높은 난이도만 체크해도 낮은 난이도는 눌린 것으로 본다", () => {
  const list = buttons(clearUpToLadder(at(260, ["lucid.hard"])));
  for (const id of ["lucid.easy", "lucid.normal", "lucid.hard"]) assert.ok(list.find(item => item.id === id).pressed, id);
  assert.ok(!list.find(item => item.id === "will.easy").pressed);
});

test("중간이 비면 경계는 빈 곳 바로 앞에서 멈춘다", () => {
  const build = clearUpTo(at(270), "verusHilla.normal").build;
  const gap = { ...build, bossClears: build.bossClears.filter(id => id !== "slime.normal") };
  const html = clearUpToLadder(gap);
  assert.equal(edge(html), "lotus.normal");
  assert.ok(buttons(html).find(item => item.id === "verusHilla.normal").pressed);
});

test("모두 잡으면 마지막 보스가 경계이고, 되돌리기는 요청할 때만 보인다", () => {
  const ids = BOSS_ORDER.filter(id => canEnterBoss(id, 290));
  const all = clearUpTo(at(290), ids.at(-1)).build;
  assert.equal(edge(clearUpToLadder(all)), ids.at(-1));
  assert.match(clearUpToLadder(all, true), /data-action="undo"/);
});
