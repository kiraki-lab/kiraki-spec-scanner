import { BOSS_MISSIONS } from "./challengers-s5-data.mjs";
import { canEnter } from "./boss-entry.mjs";

// 쉬운 보스부터 어려운 보스 순서. 보스컷 배율 순서를 따르고, 그 표에 없는
// 옛 보스는 맨 앞, 메이린·힐데는 시즌 미션 점수와 도전자의 장비 단계로 끼운다.
export const BOSS_ORDER = Object.freeze([
  "zakum.chaos", "magnus.hard", "vellum.chaos", "papulatus.chaos",
  "damien.normal", "lotus.normal", "slime.normal", "lucid.easy", "will.easy",
  "mayrin.normal", "will.normal", "lucid.normal", "dusk.normal", "darknell.normal",
  "lotus.hard", "damien.hard", "verusHilla.normal", "lucid.hard", "will.hard",
  "slime.chaos", "dusk.chaos", "darknell.hard", "verusHilla.hard", "hilde.normal",
  "seren.normal", "blackMage.hard", "kalos.easy", "adversary.easy", "seren.hard",
  "kaling.easy", "hilde.hard", "bellona.easy", "kalos.normal", "adversary.normal",
  "hilde.extreme", "lotus.extreme", "brilliantOmen.normal",
]);

const order = new Map(BOSS_ORDER.map((id, i) => [id, i]));
const missions = new Map(BOSS_MISSIONS.map(row => [row.id, row]));

export const bossRank = id => order.get(id);

// 계산식은 점수 순서로 돌려준다. 화면의 번호는 쉬운 보스부터 붙인다.
export const byRank = picks => picks.toSorted((a, b) => bossRank(a.id) - bossRank(b.id));

// 보스 묶음을 가장 쉬운 난이도 기준으로 줄 세운다.
export const BOSS_GROUP_ORDER = Object.freeze([...new Set(BOSS_ORDER.map(id => missions.get(id).boss))]);

// 고른 난이도까지, 그보다 쉬운 보스를 모두 잡은 것으로 체크한다.
// 같은 보스는 가장 높은 난이도 하나만 넣으면 낮은 난이도는 자동 완료된다.
// locked 는 입장 레벨이 모자라 넣지 못한 보스다.
export function clearUpTo(build, id) {
  const limit = order.get(id);
  if (limit === undefined) throw new TypeError("모르는 보스예요.");
  const level = build.character.level;
  const highest = new Map();
  const shut = new Map();
  for (const row of BOSS_MISSIONS) {
    if (order.get(row.id) > limit) continue;
    if (!canEnter(row.id, level)) {
      if (!shut.has(row.boss)) shut.set(row.boss, row.id);
      continue;
    }
    if (!highest.has(row.boss) || highest.get(row.boss).rank < row.rank) highest.set(row.boss, row);
  }
  // 저장된 체크는 한 보스에 여러 난이도가 있을 수 있으니 가장 높은 것만 본다.
  const top = clears => {
    const best = new Map();
    for (const clear of clears) {
      const row = missions.get(clear);
      if (!best.has(row.boss) || best.get(row.boss).rank < row.rank) best.set(row.boss, row);
    }
    return best;
  };
  const done = top(build.bossClears);
  const added = [];
  for (const [boss, row] of highest) {
    if ((done.get(boss)?.rank ?? 0) >= row.rank) continue;
    added.push(row.id);
  }
  const bosses = new Set(added.map(clear => missions.get(clear).boss));
  const bossClears = [...build.bossClears.filter(clear => !bosses.has(missions.get(clear).boss)), ...added];
  const finalTop = top(bossClears);
  const covered = new Set(BOSS_MISSIONS.filter(row => (finalTop.get(row.boss)?.rank ?? 0) >= row.rank)
    .map(row => row.id));
  return { build: { ...build, bossClears, bossSkips: build.bossSkips.filter(skip => !covered.has(skip)) }, added,
    locked: [...shut.values()].sort((a, b) => order.get(a) - order.get(b)) };
}

// 같은 보스는 가장 높은 난이도만 남긴다.
const highestOf = clears => clears.filter(id => !clears.some(other =>
  missions.get(other).boss === missions.get(id).boss && missions.get(other).rank > missions.get(id).rank))
  .toSorted((a, b) => bossRank(a) - bossRank(b));
const setOf = clears => highestOf(clears).join();

// 지금 체크가 「어느 보스까지 모두」와 꼭 같으면 그 보스를, 하나라도 다르면 null 을 돌려준다.
export function clearedUpTo(build) {
  const now = setOf(build.bossClears);
  if (!now) return null;
  return BOSS_ORDER.findLast(id => canEnter(id, build.character.level) &&
    setOf(clearUpTo({ ...build, bossClears: [] }, id).build.bossClears) === now) ?? null;
}

// 목록에서 고른 보스까지 체크한다. 순서대로 체크해 둔 상태면 낮은 보스를 골랐을 때 그 위를 지우고,
// 따로 체크해 둔 더 어려운 보스가 있으면 지우지 않고 kept 로 알려 준다.
export function checkUpTo(build, id) {
  const exact = clearedUpTo(build) !== null;
  const result = clearUpTo(exact ? { ...build, bossClears: [] } : build, id);
  return { ...result, kept: exact ? [] : highestOf(result.build.bossClears).filter(clear => bossRank(clear) > bossRank(id)) };
}
