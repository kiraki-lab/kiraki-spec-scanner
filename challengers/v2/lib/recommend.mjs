import { tiers } from "./build-extra.mjs";
import { BOSS_MISSIONS } from "./challengers-s5-data.mjs";
import { currentWeek } from "./emblem.mjs";
import { recBuilds } from "./rec-builds-data.mjs";
import { summary } from "./view-model.mjs";

const missions = new Map(BOSS_MISSIONS.map(m => [m.id, m]));

export const groups = tiers.map(tier => ({
  ...tier, builds: recBuilds.filter(plan => plan.tier === tier.id)
    .sort((a, b) => Number(!a.weeks.length) - Number(!b.weeks.length) || a.name.localeCompare(b.name, "ko")),
})).filter(group => group.builds.length);

export function selection(goal, key) {
  const group = groups.find(g => g.builds.some(plan => plan.key === key))
    ?? groups.find(g => g.id === goal) ?? groups[0];
  return { group, plan: group.builds.find(plan => plan.key === key) ?? group.builds[0] };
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
