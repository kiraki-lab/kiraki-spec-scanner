import { BOSS_MISSIONS } from "./challengers-s5-data.mjs";
import { BOSS_ORDER, bossRank } from "./boss-order.mjs";
import { canEnter } from "./boss-entry.mjs";
import { burden, PAIR, plan } from "./view-model.mjs";
import { maxLevel, minLevel } from "./build-extra.mjs";

// 버닝이 끝나는 레벨. 처음 권하는 레벨은 여기를 넘지 않는다.
export const LAST_LEVEL = 285;
// 여기부터는 어렵다고 보는 보스.
const HARD_FROM = bossRank("lotus.hard");
export const MAX_COLUMNS = 7;

// 버닝은 260레벨부터 두 레벨씩 오르고, 282레벨 다음에는 285레벨을 본다.
// 홀수 레벨과 284레벨은 흔한 길이 아니라 따로 고르거나 적을 때만 쓴다.
export const usualLevel = level => level >= LAST_LEVEL || level % 2 === 0 && level !== LAST_LEVEL - 1;

export const usualLevels = Array.from({ length: maxLevel - minLevel + 1 }, (_, i) => minLevel + i).filter(usualLevel);

// − + 단추로 가는 다음 레벨.
export function nextLevel(level, by) {
  let next = level + by;
  while (next > minLevel && next < LAST_LEVEL && !usualLevel(next)) next += by;
  return next;
}

// 못 잡는다고 뺀 보스 때문에 권하지 않을 난이도의 경계. 이미 잡은 보스만큼은 그대로 권하고, 하드 스우와 하드 데미안은 같은 난이도로 본다.
function ableRank({ bossClears, bossSkips }) {
  return Math.max(-1, ...bossClears.map(bossRank),
    Math.min(Infinity, ...bossSkips.map(id => PAIR.includes(id) ? Math.max(...PAIR.map(bossRank)) : bossRank(id) - 1)));
}

// 뺀 보스보다 어려운 보스를 안 쓰는 길이 있는 레벨은 그 길로, 없는 레벨은 원래 길로 채운다.
function pathRows(build) {
  const base = burden(build);
  if (!build.bossSkips.length) return { rows: base, buildAt: () => build };
  const able = ableRank(build);
  const harder = BOSS_ORDER.filter(id => bossRank(id) > able);
  const careful = { ...build, bossSkips: [...new Set([...build.bossSkips, ...harder])] };
  const easier = burden(careful);
  return { rows: base.map((row, i) => easier[i].feasible ? easier[i] : row), buildAt: i => easier[i].feasible ? careful : build };
}

// 어려운 보스 없이 목표에 닿는 가장 낮은 레벨. 이미 잡은 보스만큼 어려운 보스는 어렵게 치지 않는다.
// 흔히 멈추는 레벨만 권한다.
export function suggestPosition(build, rows) {
  const now = rows.findIndex(row => row.now);
  const open = rows.slice(now).filter(row => row.feasible &&
    (row.now || row.level <= LAST_LEVEL && usualLevel(row.level)));
  const comfort = Math.max(HARD_FROM - 1, ...build.bossClears.map(bossRank));
  const within = limit => open.find(row => row.recommendedBossIds.every(id => bossRank(id) <= limit));
  const able = ableRank(build);
  return (within(Math.min(comfort, able)) ?? within(able) ?? within(comfort) ?? open[0] ?? rows[now]).index;
}

// 레벨을 올려 남은 보스가 줄어드는 곳과, 처음 권한 레벨을 기둥으로 세운다.
// 홀수 레벨과 284레벨은 「다른 레벨」에서 따로 꺼냈을 때만 고른다.
export function columnRows(rows, suggested) {
  const now = rows.findIndex(row => row.now);
  const list = [rows[now]];
  // 285레벨까지 되는 길이 있으면 그 위는 「다른 레벨」에서만 고른다.
  const last = rows[now].level < LAST_LEVEL && rows.slice(now).some(row => row.feasible && row.level <= LAST_LEVEL)
    ? LAST_LEVEL : Infinity;
  let least = rows[now].feasible ? rows[now].bossCount : Infinity;
  for (const row of rows.slice(now + 1)) {
    if (!row.feasible || row.level > last || row.bossCount >= least || !usualLevel(row.level)) continue;
    list.push(row);
    least = row.bossCount;
  }
  const keep = row => row.selected || row.index === suggested;
  for (const row of rows) if (keep(row) && !list.includes(row)) list.push(row);
  list.sort((a, b) => a.index - b.index);
  while (list.length > MAX_COLUMNS) {
    // 지금·고른 레벨·권한 레벨·마지막은 두고, 앞뒤와 가장 비슷한 기둥부터 뺀다.
    const gap = i => keep(list[i]) ? Infinity
      : Math.abs(list[i - 1].bossCount - list[i + 1].bossCount) + (list[i + 1].index - list[i - 1].index) / 100;
    let drop = 1;
    for (let i = 2; i < list.length - 1; i++) if (gap(i) < gap(drop)) drop = i;
    list.splice(drop, 1);
  }
  return list;
}

export function pathOf(build, pick = null) {
  const { rows: base, buildAt } = pathRows(build);
  const now = base.findIndex(row => row.now);
  const suggested = suggestPosition(build, base);
  const position = build.position === null || build.position < now ? suggested : build.position;
  const rows = base.map(row => ({ ...row, selected: row.index === position }));
  const route = plan(buildAt(position), rows, pick);
  // 스데미 중 고른 보스가 기둥에도 보이게 한다.
  const shown = rows.map(row => row.selected ? route.row : row);
  return { ...route, rows: shown, columns: columnRows(shown, suggested), suggested };
}

// 못 잡아요를 켜고 끈다. 골라 둔 레벨에 뺀 보스보다 쉬운 길이 없으면 처음 권하는 레벨로 돌아간다.
export function toggleSkip(build, id) {
  const on = !build.bossSkips.includes(id);
  const next = { ...build, bossSkips: on ? [...build.bossSkips, id] : build.bossSkips.filter(other => other !== id) };
  if (!on || build.position === null) return next;
  const able = ableRank(next);
  return pathOf(next).picks.some(item => bossRank(item.id) > able) ? { ...next, position: null } : next;
}

const missionsOf = boss => BOSS_MISSIONS.filter(row => row.boss === boss);

// 레벨을 내려 못 들어가게 된 난이도는 풀고, 그 아래 들어갈 수 있는 난이도는 남긴다. 남긴 난이도는 뺀 보스에서도 지운다.
export function clearsAt(build, level) {
  const kept = build.bossClears.filter(id => canEnter(id, level));
  for (const id of build.bossClears) {
    if (kept.includes(id)) continue;
    const { boss, rank } = BOSS_MISSIONS.find(row => row.id === id);
    const lower = missionsOf(boss).filter(row => row.rank < rank && canEnter(row.id, level)).at(-1);
    if (lower && !kept.includes(lower.id)) kept.push(lower.id);
  }
  return { bossClears: kept, bossSkips: build.bossSkips.filter(id => !kept.includes(id)) };
}

// 난이도를 누르면 거기까지 잡은 것으로, 이미 거기까지면 한 단계 내린다.
export function setBossClear(build, id) {
  const mission = BOSS_MISSIONS.find(row => row.id === id);
  if (!mission || !canEnter(id, build.character.level)) throw new TypeError("체크할 수 없는 보스예요.");
  const { boss, rank } = mission;
  const missions = missionsOf(boss);
  const top = Math.max(0, ...missions.filter(row => build.bossClears.includes(row.id)).map(row => row.rank));
  const next = top === rank ? rank - 1 : rank;
  const covered = missions.filter(row => row.rank <= next).map(row => row.id);
  const others = build.bossClears.filter(clear => !clear.startsWith(boss + "."));
  return { ...build, bossClears: next ? [...others, missions.find(row => row.rank === next).id] : others,
    bossSkips: build.bossSkips.filter(skip => !covered.includes(skip)) };
}
