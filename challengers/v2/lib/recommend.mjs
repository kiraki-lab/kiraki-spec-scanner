import { tiers } from "./build-extra.mjs";
import { BOSS_MISSIONS } from "./challengers-s5-data.mjs";
import { entryLevel } from "./boss-entry.mjs";
import { currentWeek } from "./emblem.mjs";
import { bossRoutes } from "./boss-routes.mjs";
import { recBuilds } from "./rec-builds-data.mjs";
import { expUnits, scoreGoal } from "./challengers-score.mjs";
import { summary } from "./view-model.mjs";

const missions = new Map(BOSS_MISSIONS.map(m => [m.id, m]));

export const groups = tiers.map(tier => ({
  ...tier, builds: [...bossRoutes.filter(plan => plan.tier === tier.id),
    ...recBuilds.filter(plan => plan.tier === tier.id)
      .sort((a, b) => Number(!a.weeks.length) - Number(!b.weeks.length) || a.name.localeCompare(b.name, "ko"))],
})).filter(group => group.builds.length);

// 고른 빌드가 없고 목표 티어의 빌드도 없으면 다른 티어를 대신 보여 주지 않고 null 을 준다.
export function selection(goal, key) {
  const group = groups.find(g => g.builds.some(plan => plan.key === key)) ?? groups.find(g => g.id === goal);
  return group ? { group, plan: group.builds.find(plan => plan.key === key) ?? group.builds[0] } : null;
}

// 내 기록에 빌드의 레벨과 보스를 모두 더하면 그 티어에 닿는지 계산한다.
// 빌드의 레벨이 비어 있거나 낮으면 내 레벨과 빌드 보스의 입장 레벨 중 높은 쪽으로 본다.
export function planOutcome(build, plan) {
  const steps = plan.goal ? [...plan.weeks, plan.goal] : plan.weeks;
  const bosses = [...new Set(steps.flatMap(step => step.bosses))];
  const spots = [build.character, ...steps.filter(step => step.level !== null)
    .map(({ level, expPct }) => ({ level, exp: String(expPct ?? 0) })),
  ...bosses.map(id => ({ level: entryLevel(id), exp: "0" }))];
  const character = spots.reduce((a, b) => b.level > a.level || b.level === a.level && expUnits(b.exp) > expUnits(a.exp) ? b : a);
  const { total, remaining, hildeMet, status } = scoreGoal({ ...build, character, goal: plan.tier,
    bossClears: [...new Set([...build.bossClears, ...bosses])] });
  return { level: character.level, total, remaining, hildeMet, reached: status === "reached" };
}

export function compareBuild(build, plan, now, info = summary(build)) {
  const week = currentWeek(now);
  const completed = new Set(info.score.boss.completedIds);
  const mark = target => ({
    ...target, bosses: target.bosses.map(id => ({ id, done: completed.has(id) })),
  });
  const rows = plan.weeks.filter(w => w.level != null || w.expPct != null || w.bosses.length).map(mark);
  // 묶음은 앞으로 잡을 주차까지 포함해 같은 미션만 뺀다.
  const scheduled = new Set(plan.weeks.flatMap(w => w.bosses));
  const extras = plan.goal?.bosses.filter(id => !scheduled.has(id));
  const goal = extras?.length ? mark({ ...plan.goal, bosses: extras }) : null;
  // 주차표가 있으면 최종 묶음은 표에만 보이고 이번 주 목표에 합산하지 않는다.
  const due = !rows.length && goal ? [goal] : rows.filter(w => w.week <= week);
  const latest = due.findLast(w => w.level != null);
  const targets = new Map();
  for (const row of due) {
    for (const { id } of row.bosses) {
      const mission = missions.get(id);
      const previous = targets.get(mission.boss);
      if (!previous || previous.rank < mission.rank) targets.set(mission.boss, mission);
    }
  }
  const remaining = [...targets.values()].map(m => m.id).filter(id => !completed.has(id));
  return {
    week, rows, goal, level: latest?.level ?? null, levelWeek: latest?.week ?? null,
    delta: latest ? build.character.level - latest.level : null,
    bossCount: targets.size, remaining,
  };
}

export function matchGoal(build, plan) {
  return { ...build, goal: plan.tier };
}
