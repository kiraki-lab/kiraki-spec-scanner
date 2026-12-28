import test from "node:test";
import assert from "node:assert/strict";
import { BOSS_MISSIONS, TIERS } from "../lib/challengers-s5-data.mjs";
import { canEnter, entryLevel } from "../lib/boss-entry.mjs";
import { bossRank } from "../lib/boss-order.mjs";
import { be, boardView, columnsView, headline, tierBand } from "../lib/path-view.mjs";
import { clearsAt, MAX_COLUMNS, nextLevel, pathOf, setBossClear, toggleSkip, usualLevel, usualLevels } from "../lib/path.mjs";
import { newBuild, validateBuild } from "../lib/state.mjs";
import { bossLabel } from "../lib/build-extra.mjs";
import { burden, summary } from "../lib/view-model.mjs";

const eight = ["zakum.chaos", "magnus.hard", "vellum.chaos", "papulatus.chaos",
  "lotus.normal", "damien.normal", "slime.normal", "mayrin.normal"];
const build = (extra = {}) => ({ ...newBuild(), goal: "platinum", character: { level: 270, exp: "0" }, bossClears: eight, ...extra });
const text = html => html.replace(/<[^>]+>/g, "");

// 전에는 277을 기대했다. 버닝은 두 레벨씩 올라 270에서 277에 서지 않고, 확정한 영상 대본도 278이라 두 칸씩 센다.
test("처음에는 어려운 보스 없이 목표에 닿는 가장 낮은 버닝 레벨을 보여 준다", () => {
  const b = build();
  const path = pathOf(b);
  assert.equal(path.row.level, 278);
  assert.ok(path.picks.every(item => bossRank(item.id) < bossRank("lotus.hard")));
  const lower = burden(b).filter(row => row.level >= 270 && row.level < 278 && row.level % 2 === 0);
  assert.equal(lower.length, 4);
  assert.ok(lower.every(row => row.recommendedBossIds.some(id => bossRank(id) >= bossRank("lotus.hard"))));
  assert.equal(text(headline(summary(b), path).title), "278까지 올리면 보스 3종");
  assert.equal(headline(summary(b), path).line, "노멀 루시드·윌·더스크 잡으면 플래티넘이에요.");
});

const seven = eight.slice(0, 7);
const basic = [...eight, "lucid.normal", "will.normal", "dusk.normal"];

// 전에는 하드 스우·데미안까지 잡은 에메랄드에 284를 기대했다. 284레벨은 흔한 길이 아니라 직접 적을 때만 고른다.
test("영상에서 말한 레벨과 처음 답이 같다", () => {
  for (const level of [260, 266, 270]) for (const [goal, bossClears, bossSkips, answer] of [
    ["gold", basic, [], 272], ["platinum", basic, [], 278], ["emerald", basic, [], 285],
    ["emerald", [...basic, "darknell.normal", "lotus.hard", "damien.hard"], [], 285],
    ["emerald", [...basic, "darknell.normal", "lotus.hard", "damien.hard", "verusHilla.normal"], [], 282],
    ["platinum", [...basic, "darknell.normal", "lotus.hard"], [], 276],
    // 막힌 보스는 뺀 보스로 넣는다. 더스크, 그다음 노멀 윌까지 막혀 이지로 잡은 경우.
    ["gold", basic.filter(id => id !== "dusk.normal"), ["dusk.normal", "darknell.normal"], 274],
    ["platinum", basic.filter(id => id !== "dusk.normal"), ["dusk.normal", "darknell.normal"], 280],
    ["gold", [...eight, "lucid.normal", "will.easy"], ["will.normal", "dusk.normal", "darknell.normal"], 276],
    ["platinum", [...eight, "lucid.easy", "will.easy"], ["lucid.normal", "will.normal", "dusk.normal", "darknell.normal"], 282],
  ]) {
    const path = pathOf(build({ goal, bossClears, bossSkips, character: { level, exp: "0" } }));
    assert.equal(path.row.level, answer, `${level} ${goal} ${bossClears.length}`);
    assert.equal(path.picks.length, 0);
  }
});

test("260레벨부터라도 285레벨까지 찾아 쉬운 보스로 되는 길을 첫 답과 기둥에 세운다", () => {
  for (const level of [260, 262, 264, 270]) for (const goal of ["gold", "platinum", "emerald"]) {
    for (const bossClears of [[], seven, eight, basic]) {
      const b = build({ goal, bossClears, character: { level, exp: "0" } });
      const path = pathOf(b);
      assert.ok(path.row.feasible && path.row.level <= 285);
      assert.ok(path.picks.every(item => bossRank(item.id) < bossRank("lotus.hard")), level + goal + bossClears.length);
      // 다른 레벨을 골라도 쉬운 길의 기둥은 남는다.
      const other = pathOf({ ...b, position: burden(b).findIndex(row => row.now) });
      assert.ok(other.row.now && other.columns.some(col => col.index === path.row.index));
    }
  }
});

test("285레벨을 넘는 답은 내지 않고, 처음 권하는 레벨은 짝수와 285레벨뿐이다", () => {
  for (const { id: goal } of TIERS) for (let level = 260; level <= 295; level++) for (const order of ["easy", "fewest"]) {
    for (const bossClears of [[], eight, [...basic, "lotus.hard", "verusHilla.hard"]]) {
      const b = build({ goal, order, bossClears, character: { level, exp: "0" } });
      const { row, columns, rows } = pathOf(b);
      assert.ok(row.now || row.level <= 285, goal + level);
      assert.ok(row.now || usualLevel(row.level), goal + level);
      if (level < 285 && rows.some(item => item.feasible && item.level >= level && item.level <= 285)) {
        assert.ok(columns.every(col => col.level <= 285), goal + level);
      }
    }
  }
});

test("레벨 목록에는 흔히 멈추는 레벨만 있고 다른 레벨은 직접 적는다", () => {
  assert.deepEqual(usualLevels, [260, 262, 264, 266, 268, 270, 272, 274, 276, 278, 280, 282, 285, 286, 287, 288, 289, 290, 291, 292, 293, 294, 295]);
  assert.deepEqual([260, 263, 282, 284, 285, 290].map(level => nextLevel(level, 1)), [262, 264, 285, 285, 286, 291]);
  assert.deepEqual([262, 263, 284, 285, 286, 261].map(level => nextLevel(level, -1)), [260, 262, 282, 282, 285, 260]);

  const b = build();
  const html = columnsView(pathOf(b), false);
  assert.match(html, /버닝은 2레벨씩 올라서/);
  const shown = text => [...text.matchAll(/<option value="\d+" (?:selected)?>(\d+)/g)].map(m => Number(m[1]));
  assert.deepEqual([...new Set(shown(html))], usualLevels.filter(level => level >= 270));
  assert.match(html, /<option value="type">직접 입력/);
  assert.match(columnsView(pathOf(b), false, true), /id="position-level"/);
  const index = burden(b).findIndex(row => row.level === 277);
  const picked = pathOf({ ...b, position: index });
  assert.equal(picked.row.level, 277);
  assert.doesNotMatch(columnsView(picked, false), /버닝은/);
  assert.ok(picked.columns.some(col => col.level === 278));
  assert.ok(shown(columnsView(picked, false)).includes(277), "직접 적은 레벨은 고른 동안 목록에도 보인다");
});

test("이미 더 어려운 보스를 잡았으면 그만큼은 어렵게 치지 않는다", () => {
  const path = pathOf(build({ goal: "emerald", bossClears: [...eight, "verusHilla.normal"] }));
  assert.equal(path.row.level, 282);
  assert.ok(path.picks.every(item => bossRank(item.id) <= bossRank("verusHilla.normal")));
  // 전에는 12레벨 안만 보고 에메랄드에서 지금 레벨을 기대했다. 실제로는 285레벨에 노멀 3종으로 닿는다.
  const emerald = pathOf(build({ goal: "emerald" }));
  assert.equal(emerald.row.level, 285);
  assert.deepEqual(emerald.row.recommendedBossIds.toSorted(), ["dusk.normal", "lucid.normal", "will.normal"]);
  // 285레벨까지도 어려운 보스가 꼭 필요하면 지금 레벨부터 보여 준다.
  assert.ok(pathOf(build({ goal: "sapphire" })).row.now);
});

test("직접 고른 레벨은 그대로 쓰고, 지금보다 낮은 레벨이 저장돼 있으면 새로 고른다", () => {
  const index = burden(build()).findIndex(row => row.level === 280);
  assert.equal(pathOf(build({ position: index })).row.level, 280);
  assert.equal(pathOf(build({ position: 0 })).row.level, 278);
});

test("기둥은 지금부터 시작하고 보스 수가 줄어드는 순서이며 일곱 개를 넘지 않는다", () => {
  for (const { id: goal } of TIERS) for (const level of [260, 263, 270, 279, 285, 291]) for (const order of ["easy", "fewest"]) {
    const b = build({ goal, order, bossClears: [], character: { level, exp: "0" } });
    const { columns, row, rows } = pathOf(b);
    assert.ok(columns.length >= 1 && columns.length <= MAX_COLUMNS, goal + level);
    assert.ok(columns[0].now && columns.includes(row));
    assert.deepEqual(columns.map(col => col.index), columns.map(col => col.index).toSorted((x, y) => x - y));
    const auto = columns.filter(col => !col.now && !col.selected && col.index !== pathOf(b).suggested && col.feasible);
    for (let i = 1; i < auto.length; i++) assert.ok(auto[i].bossCount < auto[i - 1].bossCount);
    // 285레벨까지 갈 수 있는 레벨이 있으면 처음부터 막힌 레벨을 보여 주지 않는다.
    assert.ok(row.feasible || rows.slice(columns[0].index).every(item => !item.feasible || item.level > 285));
    for (const html of [columnsView({ ...pathOf(b) }, false), tierBand(summary(b), pathOf(b)), boardView(b, summary(b), pathOf(b)),
      headline(summary(b), pathOf(b)).title, headline(summary(b), pathOf(b)).line]) assert.doesNotMatch(html, /undefined|NaN|null/);
  }
});

test("난이도를 누르면 거기까지, 같은 곳을 다시 누르면 한 단계 내려간다", () => {
  const tops = b => b.bossClears.filter(id => id.startsWith("lucid."));
  let b = setBossClear(build({ bossSkips: ["lucid.easy", "lucid.hard"] }), "lucid.normal");
  assert.deepEqual(tops(b), ["lucid.normal"]);
  assert.deepEqual(b.bossSkips, ["lucid.hard"], "잡은 난이도만 다시 넣는다");
  b = setBossClear(b, "lucid.normal");
  assert.deepEqual(tops(b), ["lucid.easy"]);
  b = setBossClear(b, "lucid.easy");
  assert.deepEqual(tops(b), []);
  b = setBossClear({ ...b, bossClears: [...eight, "lucid.easy", "lucid.hard"], bossSkips: [] }, "lucid.easy");
  assert.deepEqual(tops(b), ["lucid.easy"], "높은 기록에서 낮은 난이도를 누르면 거기까지로 내려간다");
  for (const { id } of BOSS_MISSIONS) validateBuild(setBossClear(build({ character: { level: 295, exp: "0" } }), id));
  assert.throws(() => setBossClear(build(), "hilde.hard"));
});

test("보스 판의 번호는 잡을 순서와 같고 못 잡는 보스는 빼거나 다시 넣을 수 있다", () => {
  const b = build();
  const path = pathOf(b);
  const html = boardView(b, summary(b), path, { open: "lucid" });
  assert.deepEqual([...html.matchAll(/<u>(\d+)<\/u>/g)].map(m => Number(m[1])).toSorted((x, y) => x - y), [1, 2, 3]);
  assert.match(html, /data-action="skip" data-value="lucid.normal">노멀 루시드 못 잡아요/);
  // 파티로 잡은 보스를 체크하면 점수가 틀리므로 언제나 알린다.
  assert.match(text(boardView(b, summary(b), path)), /혼자 잡은 보스만 체크하세요/);
  const skipped = build({ bossSkips: ["seren.normal"] });
  assert.match(boardView(skipped, summary(skipped), pathOf(skipped), { open: "seren" }), /노멀 세렌 다시 넣기/);
});

test("보스 판의 번호는 쉬운 보스부터 붙는다", () => {
  const numbered = b => [...boardView(b, summary(b), pathOf(b)).matchAll(/aria-label="([^",]+)[^"]*?(\d+)번째로 ([^",]+)"/g)]
    .map(([, name, step, mode]) => ({ step: Number(step), name: mode + " " + name })).sort((x, y) => x.step - y.step).map(row => row.name);
  const first = numbered(build({ bossClears: [], character: { level: 260, exp: "0" } }));
  assert.ok(first.indexOf("노멀 메이린") < first.indexOf("노멀 윌") && first.at(-1) === "노멀 듄켈", first.join());
  const hard = numbered(build({ goal: "diamond", bossClears: basic, character: { level: 280, exp: "0" } }));
  assert.ok(hard.indexOf("하드 듄켈") < hard.indexOf("하드 진 힐라") && hard.indexOf("하드 듄켈") >= 0, hard.join());
  for (const { id: goal } of TIERS) for (const level of [260, 270, 280, 285]) for (const order of ["easy", "fewest"]) {
    const b = build({ goal, order, bossClears: [], character: { level, exp: "0" } });
    const path = pathOf(b);
    if (!path.row.feasible || summary(b).score.status === "reached") continue;
    const names = numbered(b);
    assert.equal(names.length, path.picks.length);
    const ranks = path.picks.map(item => bossRank(item.id)).toSorted((x, y) => x - y);
    const labels = ranks.map(rank => path.picks.find(item => bossRank(item.id) === rank).id).map(bossLabel);
    assert.deepEqual(names.map(name => name.replace("가디언 엔젤 슬라임", "가엔슬")), labels.map(name => name.replace("가디언 엔젤 슬라임", "가엔슬")), goal + level);
  }
});

test("못 잡는다고 뺀 보스보다 어려운 보스는 다른 길이 있으면 권하지 않는다", () => {
  const skip = (id, extra = {}) => pathOf(build({ bossClears: basic.filter(clear => clear !== id), bossSkips: [id], ...extra }));
  // 전에는 더스크를 빼면 272레벨에서 노멀 듄켈을 권했다.
  assert.deepEqual([skip("dusk.normal", { goal: "gold" })].map(path => [path.row.level, path.picks.length]), [[274, 0]]);
  assert.deepEqual([skip("dusk.normal")].map(path => [path.row.level, path.picks.length]), [[280, 0]]);
  for (const goal of ["silver", "gold", "platinum", "emerald"]) for (const level of [260, 266, 272]) for (const clears of [[], seven, basic]) {
    for (const id of ["slime.normal", "lucid.normal", "will.normal", "dusk.normal", "darknell.normal"]) {
      const bossClears = clears.filter(clear => clear !== id);
      const b = build({ goal, bossClears, bossSkips: [id], character: { level, exp: "0" } });
      const able = Math.max(-1, ...bossClears.map(bossRank), bossRank(id) - 1);
      const over = BOSS_MISSIONS.map(row => row.id).filter(other => bossRank(other) > able || other === id);
      const easier = burden({ ...b, bossSkips: over }).filter(row => row.feasible && row.level >= level && row.level <= 285 &&
        (row.level === level || usualLevel(row.level)));
      const path = pathOf(b);
      assert.ok(path.picks.every(item => item.id !== id));
      if (easier.length) {
        assert.ok(path.picks.every(item => bossRank(item.id) <= able), [goal, level, id].join());
        assert.equal(path.row.level, easier.find(row => row.recommendedBossIds.every(other => bossRank(other) < bossRank("lotus.hard")))?.level
          ?? path.row.level, [goal, level, id].join());
      }
    }
  }
  // 하드 스우보다 쉬운 길이 없어도 뺀 노멀 힐데보다는 쉬운 길을 먼저 권한다. 전에는 270레벨에서 하드 검은 마법사까지 권했다.
  const hilde = pathOf(build({ goal: "sapphire", bossClears: [], bossSkips: ["hilde.normal"] }));
  assert.equal(hilde.row.level, 278);
  assert.ok(hilde.picks.length && hilde.picks.every(item => bossRank(item.id) < bossRank("hilde.normal")));
  // 이미 더 어려운 보스를 잡았으면 그 난이도까지는 권한다.
  assert.ok(pathOf(build({ goal: "gold", bossClears: ["lotus.hard"], bossSkips: ["dusk.normal"] })).picks.every(item => bossRank(item.id) <= bossRank("lotus.hard")));
  // 레벨을 골라 둔 뒤 빼도, 그 레벨에 쉬운 길이 없으면 처음 답으로 돌아간다. 쉬운 길이 있으면 고른 레벨을 지킨다.
  const pin = (b, level) => ({ ...b, position: burden(b).findIndex(row => row.level === level) });
  const chosen = toggleSkip(pin(build({ goal: "gold", bossClears: seven.concat("mayrin.normal", "lucid.normal", "will.normal") }), 272), "dusk.normal");
  assert.equal(chosen.position, null);
  assert.deepEqual([pathOf(chosen).row.level, pathOf(chosen).picks.length], [274, 0]);
  const kept = toggleSkip(pin(build({ goal: "platinum", bossClears: basic }), 280), "darknell.normal");
  assert.equal(pathOf(kept).row.level, 280);
  assert.deepEqual(toggleSkip(toggleSkip(build(), "dusk.normal"), "dusk.normal").bossSkips, []);
  // 하드 스우와 하드 데미안은 같은 난이도라 하나를 빼도 다른 하나는 권한다.
  const b = build({ goal: "emerald", bossClears: [...basic, "darknell.normal"], bossSkips: ["lotus.hard"], order: "easy" });
  const at = level => pathOf({ ...b, position: burden(b).findIndex(row => row.level === level) }).picks.map(item => item.id);
  assert.deepEqual(at(284), ["damien.hard"]);
});

test("기둥은 흔히 멈추는 레벨만 세운다", () => {
  for (const { id: goal } of TIERS) for (let level = 260; level < 285; level++) for (const bossClears of [[], eight, basic]) {
    const { columns } = pathOf(build({ goal, bossClears, character: { level, exp: "0" } }));
    assert.ok(columns.every(col => col.now || usualLevel(col.level)), goal + level + " " + columns.map(col => col.level));
  }
  const levels = extra => pathOf(build({ bossClears: basic, ...extra })).columns.map(col => col.level);
  assert.deepEqual(levels({ goal: "platinum" }).filter(level => level % 2), []);
  assert.equal(levels({ goal: "emerald" }).at(-1), 285);
});

test("목표에 닿으면 기둥을 감추고 다음 티어를 알려 준다", () => {
  const b = build({ character: { level: 285, exp: "0" } });
  assert.match(headline(summary(b), pathOf(b)).title, /달성!/);
  assert.match(headline(summary(b), pathOf(b)).line, /에메랄드예요/);
  assert.equal(columnsView(pathOf(b), true), "");
});

test("레벨을 내리면 못 들어가는 난이도만 풀리고 아래 난이도는 남는다", () => {
  const b = setBossClear(build({ character: { level: 280, exp: "0" }, bossClears: ["hilde.normal"] }), "hilde.hard");
  const at = (data, level) => clearsAt(data, level).bossClears;
  assert.deepEqual(at(b, 280), ["hilde.hard"]);
  assert.deepEqual(at(b, 279), ["hilde.normal"]);
  assert.deepEqual(at(b, 265), []);
  assert.deepEqual(at(build(), 260), eight);
  // 노멀을 빼 둔 채 하드를 잡았어도 레벨을 내린 뒤 저장할 수 있어야 한다.
  const skipped = { ...b, bossSkips: ["hilde.normal", "seren.hard"] };
  for (const level of [260, 270, 279, 280]) validateBuild({ ...skipped, ...clearsAt(skipped, level), character: { level, exp: "0" } });
  assert.deepEqual(clearsAt(skipped, 279).bossSkips, ["seren.hard"]);
});

test("목표보다 높이 왔으면 지금 티어의 다음을 알려 준다", () => {
  const b = build({ goal: "bronze", bossClears: [], character: { level: 295, exp: "0" } });
  assert.match(headline(summary(b), pathOf(b)).line, /^지금 다이아몬드까지 왔어요\. 다음은 마스터예요/);
});

test("막힌 까닭에는 필요한 힐데 난이도를 적고, 뺀 보스가 있을 수 있으니 지금 조건이라고 말한다", () => {
  let b = build({ goal: "grandmaster", bossClears: ["hilde.normal"] });
  b = { ...b, position: burden(b).findIndex(row => row.now) };
  assert.equal(headline(summary(b), pathOf(b)).line, "하드 힐데는 280레벨부터 잡을 수 있어요.");
  b = build({ goal: "ranking", bossClears: [], lowerDifficulty: "highestOnly", character: { level: 295, exp: "0" },
    bossSkips: ["lotus.extreme", "brilliantOmen.normal"] });
  assert.match(headline(summary(b), pathOf(b)).line, /^지금 조건으로는 보스를 다 잡아도 10,700점/);
});

test("기둥의 경험치는 반올림하지 않는다", () => {
  const b = build({ goal: "emerald", bossClears: [], character: { level: 285, exp: "49.99999999999999999" } });
  assert.match(columnsView(pathOf(b), false), /<b>285<\/b><small class="exp">49%/);
});

test("긴 경험치도 견줄 레벨 목록에서 보스 수가 보이고 점수 경계를 넘겨 반올림하지 않는다", () => {
  const exp = "49." + "9".repeat(29);
  const b = build({ goal: "master", bossClears: [], character: { level: 285, exp } });
  const options = columnsView(pathOf(b), false).match(/<option[^>]* selected>[^<]+/g);
  assert.equal(options.length, 1);
  assert.match(options[0], />285 49\.999% · 보스 \d+종$/);
  assert.equal(b.character.exp, exp);
});

test("난이도 칸은 난이도마다 잠금·보상·잡은 표시를 읽어 준다", () => {
  for (const level of [260, 270, 280, 290]) {
    const b = build({ character: { level, exp: "0" } });
    const info = summary(b);
    for (const boss of new Set(BOSS_MISSIONS.map(row => row.boss))) {
      const html = boardView(b, info, pathOf(b), { open: boss });
      for (const row of BOSS_MISSIONS.filter(item => item.boss === boss)) {
        const buttons = html.match(new RegExp(`<button data-action="boss" data-value="${row.id}"[^>]*>`, "g"));
        const locked = !canEnter(row.id, level);
        assert.equal(buttons.length, 2, "판과 펼친 칸에 하나씩");
        for (const button of buttons) {
          if (locked) assert.ok(button.includes(entryLevel(row.id) + "레벨부터"));
          assert.equal(/ disabled/.test(button), locked, row.id + level);
          assert.equal(/레벨부터/.test(button), locked);
          assert.equal(/, 잡음"/.test(button), info.score.boss.completedIds.includes(row.id));
        }
      }
    }
  }
});

test("티어 이름 받침에 맞춰 말끝을 붙인다", () => {
  assert.deepEqual(["플래티넘", "실버", "챌린저", "사파이어", "골드"].map(be),
    ["플래티넘이에요", "실버예요", "챌린저예요", "사파이어예요", "골드예요"]);
});
