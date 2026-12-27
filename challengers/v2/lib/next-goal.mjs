import { TIERS } from "./challengers-s5-data.mjs";
import { scoreGoal } from "./challengers-score.mjs";

// 목표를 저절로 옮긴 빌드 → 옮기기 전에 사람이 고른 목표. 저장하지 않고 화면에서만 기억한다.
const picked = new WeakMap();
const reached = (build, goal) => scoreGoal({ ...build, goal }).status === "reached";

// from부터 아직 못 채운 첫 티어. 모두 채웠으면 마지막 티어.
function openGoal(build, from) {
  const rest = TIERS.slice(TIERS.findIndex(tier => tier.id === from));
  return (rest.find(tier => !reached(build, tier.id)) ?? rest.at(-1)).id;
}

// 점수가 올라 목표를 넘으면 다음 티어로 옮긴다. 다시 내려가면 사람이 고른 목표까지만 되돌린다.
export function followGoal(before, next) {
  if (next.goal !== before.goal) return next;
  const from = picked.get(before);
  const gain = scoreGoal(next).total - scoreGoal(before).total;
  const goal = gain > 0 || (gain < 0 && from) ? openGoal(next, from ?? next.goal) : next.goal;
  const result = goal === next.goal ? next : { ...next, goal, position: null };
  if (goal !== (from ?? next.goal)) picked.set(result, from ?? next.goal);
  return result;
}
