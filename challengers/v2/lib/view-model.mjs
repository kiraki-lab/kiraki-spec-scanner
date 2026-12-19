import { LEAPS, LEVEL_MISSIONS, MISSION_END } from "./challengers-s5-data.mjs";
import { dayNumber, weekOf, weekRange } from "./challengers-calendar.mjs";
import { bossBurdenTable, bossRoute, canEnterBoss, coinTotals, expUnits, scoreGoal } from "./challengers-score.mjs";
import { buffs, tiers } from "./build-extra.mjs";

export const number = n => n.toLocaleString("ko-KR");
const shortDate = date => date.split("-").slice(1).map(Number).join("/");

export function seasonInfo(now) {
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const week = weekOf(today);
  const range = weekRange(week);
  const days = dayNumber(MISSION_END) - dayNumber(today);
  const index = LEAPS.findIndex(row => row.end >= today);
  const leap = LEAPS[index];
  const label = index === LEAPS.length - 1 ? "종료 리프" : (index + 1) + "차 리프";
  return [
    range ? week + "주차 · " + shortDate(range.start) + " ~ " + shortDate(range.end)
      : week === 0 ? "미션 시작 전" : "미션 종료",
    "미션 마감 " + shortDate(MISSION_END) + (days < 0 ? "" : days ? " · D-" + days : " · D-Day"),
    leap ? label + (today < leap.start ? " " + shortDate(leap.start) : " 진행 중 · " + shortDate(leap.end) + "까지")
      : "리프 종료",
  ];
}

export function summary(build) {
  const score = scoreGoal(build);
  const coins = coinTotals({ ...build, ...build.weeks });
  const current = tiers.findLast(tier => score.total >= tier.points &&
    (!tier.hilde || score.boss.completedIds.includes("hilde." + tier.hilde)));
  const goal = tiers.find(tier => tier.id === build.goal);
  const count = new Set(score.boss.completedIds.map(id => id.split(".")[0])).size;
  return { score, coins, current, count, goal, progress: Math.min(100, score.total / goal.points * 100) };
}

export function ladder({ current, goal }) {
  return tiers.slice(1).map(tier => ({
    ...tier, now: current.id === tier.id, target: goal.id === tier.id,
    delta: Object.fromEntries(Object.entries(buffs[tier.id]).map(([key, value]) =>
      [key, value - buffs[current.id][key]])),
  }));
}

export function burden(build) {
  const { level, exp } = build.character;
  const units = expUnits(exp);
  const index = LEVEL_MISSIONS.findLastIndex(row =>
    row.level < level || (row.level === level && row.exp * 1000 <= units));
  const positions = LEVEL_MISSIONS.slice();
  // The current band keeps the user's exact percentage for sharing and applying.
  positions[index] = build.character;
  return bossBurdenTable({ ...build, positions }).map((row, i) => ({
    ...row, index: i, now: i === index, selected: i === (build.position ?? index),
    reason: blocked(row),
  }));
}

function blocked(row) {
  switch (row.blockedReason) {
    case "needsLevel": return "힐데 " + row.needsLevel + "레벨부터";
    case "difficultyCapBlocked": return "보스 제한을 높여야 해요";
    case "requiredBossExcluded": return "필수 힐데 제외 중";
    case "shortBy": return number(row.shortBy) + "점 부족";
    default: return "";
  }
}

export function plan(build, rows = burden(build)) {
  const row = rows.find(item => item.selected);
  const character = { level: row.level, exp: String(row.exp) };
  const route = bossRoute({ ...build, character });
  const picks = route.rows.filter(item => !item.done && !item.locked);
  return { row, character, route, picks };
}

export function applyPlan(build, { character, picks }) {
  const previous = build.bossClears.filter(id => canEnterBoss(id, character.level));
  return { ...build, character, position: null,
    bossClears: [...new Set([...previous, ...picks.map(row => row.id)])] };
}

export function levelText({ level, exp }) {
  return "Lv." + level + (expUnits(exp) ? " " + exp + "%" : "");
}
