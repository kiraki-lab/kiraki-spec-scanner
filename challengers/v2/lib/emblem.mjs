import { BOSS_MISSIONS, WEEKLY } from "./challengers-s5-data.mjs";
import { weekOf } from "./challengers-calendar.mjs";

export const HUNT = Object.freeze({ monsters: 2000, unit: 100, max: 500, price: 1000 });
export const STAGES = [
  [225, "lotus.normal", 0, "주문서 강화 수치 증가, 추가옵션 등급 상승, 스타포스 18성, 잠재 유니크"],
  [250, "lucid.easy", 0, "주문서 강화 수치 증가, 추가옵션 등급 상승, 무기 에디 유니크, 방어구 에디 에픽"],
  [260, "mayrin.normal", 250, "무기 잠재 레전드리, 모자 잠재 레전드리( 주스탯 2줄 또는 재사용 대기시간 감소 2초 + 주스탯 1줄 선택)"],
  [265, "will.normal", 1000, "신발/망토/장갑 스타포스 19성"],
  [265, "darknell.normal", 1750, "모자/상의/하의/어깨장식 스타포스 19성"],
  [270, "damien.hard", 2500, "신발/망토/장갑 스타포스 20성"],
  [270, "verusHilla.normal", 3250, "모자/상의/하의/어깨장식 스타포스 20성"],
  [275, "slime.chaos", 4000, "신발/망토/장갑 스타포스 21성"],
  [275, "dusk.chaos", 5000, "모자/상의/하의/어깨장식 스타포스 21성"],
  [280, "hilde.normal", 6500, "방어구 스타포스 22성"],
].map(([level, id, required, growth], i) => ({ stage: i + 1, level, id, required, growth }));

export const TARGET = STAGES.at(-1).required;
export const FIRST_BOSSES = [
  ["lotus.normal", 50], ["damien.normal", 50], ["lucid.easy", 50], ["will.easy", 50],
  ["slime.normal", 50], ["mayrin.normal", 50], ["lucid.normal", 100], ["will.normal", 100],
  ["dusk.normal", 150], ["darknell.normal", 150], ["lotus.hard", 150], ["damien.hard", 150],
  ["verusHilla.normal", 175], ["lucid.hard", 175], ["will.hard", 175], ["slime.chaos", 175],
  ["dusk.chaos", 200], ["darknell.hard", 200], ["verusHilla.hard", 200], ["hilde.normal", 200],
].map(([id, amount]) => ({ id, amount }));

export const WEEKLY_BOSSES = ["seren.normal", "kalos.easy", "adversary.easy", "hilde.normal"]
  .map(id => ({ id, amount: 50 }));

export function newEmblem() {
  return { week: null, hunt: HUNT.max, weekly: [], first: [], topUp: false };
}

function missionWeek(now) {
  const date = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  return weekOf(date);
}

export function currentWeek(now) {
  return Math.max(1, Math.min(WEEKLY.maxWeeks, missionWeek(now)));
}

export function currentWeekText(now) {
  const week = missionWeek(now);
  if (week < 1) return "미션 시작 전";
  return week > WEEKLY.maxWeeks ? `미션 종료 · ${WEEKLY.maxWeeks}주차까지` : `지금 ${week}주차`;
}

const missions = new Map(BOSS_MISSIONS.map(row => [row.id, row]));

function completed(rows, ids) {
  const ranks = new Map();
  for (const id of ids) {
    const { boss, rank } = missions.get(id);
    ranks.set(boss, Math.max(rank, ranks.get(boss) ?? 0));
  }
  return rows.filter(({ id }) => {
    const { boss, rank } = missions.get(id);
    return ranks.get(boss) >= rank;
  });
}

// 목록 밖의 상위 난이도(익스트림 스우 등)는 체크할 수 있는 최고 난이도로 옮긴다.
export function importFirstBosses(ids) {
  const done = completed(FIRST_BOSSES, ids);
  const highest = new Map();
  for (const { id } of done) {
    const row = missions.get(id);
    if (!highest.has(row.boss) || highest.get(row.boss).rank < row.rank) highest.set(row.boss, row);
  }
  return done.map(row => row.id).filter(id => ids.includes(id) || highest.get(missions.get(id).boss).id === id);
}

const sum = rows => rows.reduce((total, row) => total + row.amount, 0);

export function emblemResult(input, level, now) {
  const autoWeek = currentWeek(now);
  const week = input.week ?? autoWeek;
  const firstDone = completed(FIRST_BOSSES, input.first);
  const firstIds = firstDone.map(row => row.id);
  const first = sum(firstDone);
  const perWeek = sum(completed(WEEKLY_BOSSES, input.weekly));
  const hunt = Math.min(HUNT.max, Math.max(0, input.hunt));

  const forecast = Array.from({ length: WEEKLY.maxWeeks }, (_, i) => {
    const week = i + 1;
    const weekly = perWeek * week;
    const earned = hunt * week;
    // N주차에는 지난주(1 ~ N-1주차)까지 못 얻은 사냥 문장만 살 수 있다.
    const room = Math.max(0, TARGET - first - weekly - earned);
    const bought = input.topUp ? Math.min((HUNT.max - hunt) * (week - 1), Math.floor(room / HUNT.unit) * HUNT.unit) : 0;
    const total = first + weekly + earned + bought;
    const stage = STAGES.filter(row => row.required <= total).length;
    return { week, hunt: earned + bought, bought, mp: bought / HUNT.unit * HUNT.price,
      weekly, first, total, stage };
  });
  const selected = forecast[week - 1];
  let possible = 0;
  let missingBoss = null;
  const stages = STAGES.map(row => {
    if (!firstIds.includes(row.id)) missingBoss ??= row.id;
    const missing = Math.max(0, row.required - selected.total);
    const levels = Math.max(0, row.level - level);
    const status = missing ? "문장 부족" : levels ? "레벨 부족" : missingBoss ? "보스 필요" : "가능";
    if (status === "가능") possible = row.stage;
    return { ...row, missing, levels, missingBoss, status };
  });
  return { autoWeek, selected, forecast, firstIds, stages, possible, next: stages[possible] ?? null,
    targetWeek: forecast.find(row => row.total >= TARGET)?.week ?? null };
}
