// 「어느 보스까지 잡으면 몇 레벨에 그 티어」 갈래. 보스 묶음은 내 길의 「여기까지 다 잡음」과 같은 함수로 만든다.
import { bossLabel } from "./build-extra.mjs";
import { bossRank, clearUpTo } from "./boss-order.mjs";
import { bossScore, levelScore } from "./challengers-score.mjs";
import { newBuild } from "./state.mjs";

const rows = [
  ["bronze", 260, "slime.normal"],
  ["silver", 270, "mayrin.normal"], ["silver", 264, "lucid.normal"],
  ["gold", 276, "mayrin.normal"], ["gold", 272, "dusk.normal"], ["gold", 268, "lotus.hard"],
  ["platinum", 278, "darknell.normal"], ["platinum", 274, "damien.hard"],
  ["emerald", 282, "verusHilla.normal"], ["emerald", 278, "will.hard"],
];

export const bossRoutes = rows.map(([tier, level, last]) => {
  const { build } = clearUpTo({ ...newBuild(), character: { level, exp: "0" } }, last);
  return {
    key: `to-${tier}-${level}`, name: `${bossLabel(last)}까지 ${level}레벨`, tier, last,
    points: levelScore(level).points + bossScore(build.bossClears, { level }).points,
    tags: [], weeks: [], goal: { level, bosses: build.bossClears.toSorted((a, b) => bossRank(a) - bossRank(b)) },
  };
});
